// Package matchmaking pairs waiting matchmaking_queue entries into 4-player
// tournaments.
package matchmaking

import (
	"context"
	"log"
	"sort"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	db "gaming_platform/internal/db/gen"
	"gaming_platform/internal/dbutil"
	"gaming_platform/internal/domain/tournament"
)

const (
	platformFeeRate = 0.10
	// searchWindow caps how many oldest waiting entries in a bucket are
	// considered when looking for a mutually elo-compatible group of 4.
	searchWindow = 12
)

type Matcher struct {
	pool *pgxpool.Pool
}

func New(pool *pgxpool.Pool) *Matcher {
	return &Matcher{pool: pool}
}

// Run polls for matchable groups every interval until ctx is cancelled.
func (m *Matcher) Run(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := m.tick(ctx); err != nil {
				log.Printf("matchmaking: tick error: %v", err)
			}
		}
	}
}

func (m *Matcher) tick(ctx context.Context) error {
	q := db.New(m.pool)
	buckets, err := q.ListDistinctWaitingBuckets(ctx)
	if err != nil {
		return err
	}
	for _, b := range buckets {
		if err := m.matchBucket(ctx, b.GameType, b.EntryFee); err != nil {
			log.Printf("matchmaking: bucket %s error: %v", b.GameType, err)
		}
	}
	return nil
}

type candidate struct {
	Queue db.MatchmakingQueue
	Elo   int
}

// matchBucket looks for one mutually-compatible group of 4 within a single
// (game_type, entry_fee) bucket and, if found, creates the tournament and
// its bracket. It only ever forms at most one tournament per tick per
// bucket; the next tick will pick up any remaining waiting players.
func (m *Matcher) matchBucket(ctx context.Context, gameType string, entryFee pgtype.Numeric) error {
	tx, err := m.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	q := db.New(m.pool).WithTx(tx)

	entries, err := q.ListWaitingQueueEntries(ctx, db.ListWaitingQueueEntriesParams{
		GameType: gameType,
		EntryFee: entryFee,
	})
	if err != nil {
		return err
	}
	if len(entries) < 4 {
		return nil
	}

	candidates := make([]candidate, 0, len(entries))
	for _, e := range entries {
		user, err := q.GetUserByID(ctx, e.UserID)
		if err != nil {
			return err
		}
		candidates = append(candidates, candidate{Queue: e, Elo: dbutil.PGInt4ToInt(user.CurrentElo)})
	}

	group, ok := findGroup(candidates)
	if !ok {
		return nil
	}

	// Seed 1 = highest elo, seed 4 = lowest.
	sort.Slice(group[:], func(i, j int) bool { return group[i].Elo > group[j].Elo })

	entryFeeFloat := dbutil.NumericToFloat64(entryFee)
	totalPool := entryFeeFloat * 4
	platformFee := totalPool * platformFeeRate
	grandPrize := totalPool - platformFee

	t, err := q.CreateTournament(ctx, db.CreateTournamentParams{
		GameType:    gameType,
		Status:      "waiting",
		EntryFee:    dbutil.Float64ToNumeric(entryFeeFloat),
		TotalPool:   dbutil.Float64ToNumeric(totalPool),
		PlatformFee: dbutil.Float64ToNumeric(platformFee),
		GrandPrize:  dbutil.Float64ToNumeric(grandPrize),
	})
	if err != nil {
		return err
	}

	seeded := make([]tournament.SeededPlayer, 4)
	for i, c := range group {
		seed := i + 1
		if _, err := q.CreateTournamentPlayer(ctx, db.CreateTournamentPlayerParams{
			TournamentID: t.TournamentID,
			UserID:       c.Queue.UserID,
			SeedNumber:   dbutil.IntToPGInt4(seed),
		}); err != nil {
			return err
		}
		seeded[i] = tournament.SeededPlayer{UserID: c.Queue.UserID, Seed: seed}

		if err := q.MarkQueueEntryMatched(ctx, c.Queue.QueueID); err != nil {
			return err
		}
	}

	pairings, err := tournament.Semifinals(seeded)
	if err != nil {
		return err
	}
	for _, p := range pairings {
		if _, err := q.CreateMatch(ctx, db.CreateMatchParams{
			TournamentID: t.TournamentID,
			Round:        p.Round,
			MatchNumber:  dbutil.IntToPGInt4(p.MatchNumber),
			Player1ID:    p.Player1ID,
			Player2ID:    p.Player2ID,
		}); err != nil {
			return err
		}
	}

	if _, err := q.StartTournament(ctx, t.TournamentID); err != nil {
		return err
	}

	return tx.Commit(ctx)
}

func withinRange(c candidate, otherElo int) bool {
	if c.Queue.MinElo.Valid && otherElo < int(c.Queue.MinElo.Int32) {
		return false
	}
	if c.Queue.MaxElo.Valid && otherElo > int(c.Queue.MaxElo.Int32) {
		return false
	}
	return true
}

func mutuallyCompatible(group []candidate) bool {
	for _, a := range group {
		for _, b := range group {
			if a.Queue.QueueID == b.Queue.QueueID {
				continue
			}
			if !withinRange(a, b.Elo) {
				return false
			}
		}
	}
	return true
}

// findGroup searches combinations of 4 (oldest-first, capped at
// searchWindow candidates) for a mutually elo-compatible group.
func findGroup(candidates []candidate) ([4]candidate, bool) {
	var result [4]candidate

	n := len(candidates)
	if n > searchWindow {
		n = searchWindow
	}
	pool := candidates[:n]

	var combo [4]int
	found := false

	var choose func(start, depth int)
	choose = func(start, depth int) {
		if found {
			return
		}
		if depth == 4 {
			group := [4]candidate{pool[combo[0]], pool[combo[1]], pool[combo[2]], pool[combo[3]]}
			if mutuallyCompatible(group[:]) {
				result = group
				found = true
			}
			return
		}
		for i := start; i < len(pool); i++ {
			combo[depth] = i
			choose(i+1, depth+1)
			if found {
				return
			}
		}
	}
	choose(0, 0)

	return result, found
}
