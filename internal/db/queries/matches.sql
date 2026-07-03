-- name: CreateMatch :one
INSERT INTO matches (tournament_id, round, match_number, player_1_id, player_2_id, current_turn_user_id, status)
VALUES ($1, $2, $3, $4, $5, NULL, 'waiting')
RETURNING *;

-- name: GetMatch :one
SELECT * FROM matches WHERE match_id = $1;

-- name: ListMatchesByTournament :many
SELECT * FROM matches WHERE tournament_id = $1 ORDER BY match_number;

-- name: ActivateMatch :one
UPDATE matches
SET status = 'active', started_at = now(), current_turn_user_id = $2
WHERE match_id = $1
RETURNING *;

-- name: SetMatchTurn :exec
UPDATE matches SET current_turn_user_id = $2 WHERE match_id = $1;

-- name: CompleteMatch :one
UPDATE matches
SET status = 'completed', winner_user_id = $2, completed_at = now(), current_turn_user_id = NULL
WHERE match_id = $1
RETURNING *;
