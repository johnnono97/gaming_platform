-- name: CreateUser :one
INSERT INTO users (
    username,
    email,
    password,
    current_elo,
    total_wins,
    total_losses,
    num_games,
    account_status,
    coin_balance,
    selected_avatar
)
VALUES (
    $1,
    $2,
    $3,
    1200,
    0,
    0,
    0,
    'active',
    1000,
    'rook'
)
RETURNING *;
-- name: GetUserByID :one
SELECT * FROM users WHERE user_id = $1;

-- name: GetUserByUsername :one
SELECT * FROM users WHERE username = $1;

-- name: GetUserByEmail :one
SELECT * FROM users WHERE email = $1;

-- name: UpdateUserEloAndStats :one
UPDATE users
SET current_elo = $2,
    total_wins = $3,
    total_losses = $4,
    num_games = $5
WHERE user_id = $1
RETURNING *;
