func (s *Server) handleJoinQueue(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserID(r.Context())

	var req joinQueueRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if req.GameType == "" {
		writeError(w, http.StatusBadRequest, "game_type is required")
		return
	}

	if req.GameMode != "one_vs_one" && req.GameMode != "tournament" {
		writeError(
			w,
			http.StatusBadRequest,
			"game_mode must be one_vs_one or tournament",
		)
		return
	}

	if req.CoinWager <= 0 {
		writeError(
			w,
			http.StatusBadRequest,
			"coin_wager must be greater than zero",
		)
		return
	}

	q := db.New(s.pool)

	user, err := q.GetUserByID(r.Context(), userID)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	if user.CoinBalance < req.CoinWager {
		writeError(
			w,
			http.StatusBadRequest,
			"insufficient coin balance",
		)
		return
	}

	if _, err := q.GetWaitingQueueEntryForUser(
		r.Context(),
		userID,
	); err == nil {
		writeError(
			w,
			http.StatusConflict,
			"already waiting in a matchmaking queue",
		)
		return
	} else if err != pgx.ErrNoRows {
		writeError(
			w,
			http.StatusInternalServerError,
			"failed to check existing queue entry",
		)
		return
	}

	var minElo pgtype.Int4
	var maxElo pgtype.Int4

	if req.MinElo != nil {
		minElo = dbutil.IntToPGInt4(*req.MinElo)
	}

	if req.MaxElo != nil {
		maxElo = dbutil.IntToPGInt4(*req.MaxElo)
	}

	entry, err := q.CreateQueueEntry(
		r.Context(),
		db.CreateQueueEntryParams{
			UserID:   userID,
			GameType: req.GameType,
			GameMode: req.GameMode,
			CoinWager: req.CoinWager,
			MinElo:   minElo,
			MaxElo:   maxElo,
		},
	)
	if err != nil {
		writeError(
			w,
			http.StatusInternalServerError,
			"failed to join matchmaking queue",
		)
		return
	}

	writeJSON(
		w,
		http.StatusCreated,
		toQueueResponse(entry),
	)
}
