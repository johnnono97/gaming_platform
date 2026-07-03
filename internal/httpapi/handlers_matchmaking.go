package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"gaming_platform/internal/auth"
	db "gaming_platform/internal/db/gen"
	"gaming_platform/internal/dbutil"
)

func (s *Server) handleJoinQueue(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserID(r.Context())

	var req joinQueueRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.GameType == "" || req.EntryFee <= 0 {
		writeError(w, http.StatusBadRequest, "game_type and a positive entry_fee are required")
		return
	}

	q := db.New(s.pool)

	if _, err := q.GetWaitingQueueEntryForUser(r.Context(), userID); err == nil {
		writeError(w, http.StatusConflict, "already waiting in a matchmaking queue")
		return
	} else if err != pgx.ErrNoRows {
		writeError(w, http.StatusInternalServerError, "failed to check existing queue entry")
		return
	}

	var minElo, maxElo pgtype.Int4
	if req.MinElo != nil {
		minElo = dbutil.IntToPGInt4(*req.MinElo)
	}
	if req.MaxElo != nil {
		maxElo = dbutil.IntToPGInt4(*req.MaxElo)
	}

	entry, err := q.CreateQueueEntry(r.Context(), db.CreateQueueEntryParams{
		UserID:   userID,
		GameType: req.GameType,
		EntryFee: dbutil.Float64ToNumeric(req.EntryFee),
		MinElo:   minElo,
		MaxElo:   maxElo,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to join matchmaking queue")
		return
	}

	writeJSON(w, http.StatusCreated, toQueueResponse(entry))
}

func (s *Server) handleCancelQueue(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserID(r.Context())

	queueID, err := strconv.ParseInt(chi.URLParam(r, "queueID"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid queue id")
		return
	}

	q := db.New(s.pool)
	if err := q.CancelQueueEntry(r.Context(), db.CancelQueueEntryParams{QueueID: queueID, UserID: userID}); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to cancel queue entry")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
