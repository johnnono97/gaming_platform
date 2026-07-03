package httpapi

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"gaming_platform/internal/auth"
	db "gaming_platform/internal/db/gen"
)

func (s *Server) handleGetMatch(w http.ResponseWriter, r *http.Request) {
	matchID, err := strconv.ParseInt(chi.URLParam(r, "matchID"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid match id")
		return
	}

	q := db.New(s.pool)
	m, err := q.GetMatch(r.Context(), matchID)
	if err != nil {
		writeError(w, http.StatusNotFound, "match not found")
		return
	}

	writeJSON(w, http.StatusOK, toMatchResponse(m))
}

func (s *Server) handleResign(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserID(r.Context())

	matchID, err := strconv.ParseInt(chi.URLParam(r, "matchID"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid match id")
		return
	}

	if err := s.matchSvc.HandleResign(r.Context(), matchID, userID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
