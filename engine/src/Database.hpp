#pragma once

#include <optional>
#include <string>
#include <vector>

// Thin libpqxx wrapper — all SQL for the engine lives here, kept separate
// from the Glicko-2 math (Glicko2.hpp/.cpp) so the algorithm stays
// unit-testable without a database.

struct Period {
    int eventId;
    std::string minTimestampIso;  // used only to sort periods chronologically
    std::string endTimestampIso;  // written as glicko_rating_history.ratingPeriodEnd
};

// One player-vs-opponent game, already expanded from a team map (5 rows
// per player-map, one per opposing-team player) and joined to its event.
struct GameRow {
    int eventId;
    int playerId;
    int opponentId;
    bool won;
    std::optional<double> mprAll;
    std::string matchId;
    std::string gameId;  // together with matchId, identifies the map — needed
                          // to count distinct maps (mapsInPeriod), since each
                          // map expands into 5 opponent rows here
};

struct RatingHistoryRow {
    std::string ratingPeriodEnd;
    double rating;
    double rd;
    double volatility;
    int mapsInPeriod;
    bool usedMprWeighting;
};

struct RatingResult {
    int playerId;
    int eventId;
    double rating;
    double rd;
    double volatility;
    int mapsInPeriod;
    bool usedMprWeighting;
};

class Database {
   public:
    explicit Database(const std::string& connString);

    // Distinct eventIds with matches that have a non-null eventId and
    // utcTimestamp, ordered chronologically by earliest match.
    std::vector<Period> loadPeriods();

    // All player-vs-opponent games, one row per (player, opposing player,
    // map). Excludes maps with a null/tied score (no determinable winner)
    // and matches with null eventId/utcTimestamp.
    std::vector<GameRow> loadGames();

    // Wipes glicko_rating_history and clears players.currentGlicko* —
    // makes the engine safe to re-run from scratch (same idempotency
    // posture as the ETL and MPR scripts).
    void resetRatingHistory();

    // Batched INSERT into glicko_rating_history.
    void writeRatingHistory(const std::vector<RatingResult>& rows);

    // Batched UPDATE of players.currentGlicko{Rating,RD,Volatility} +
    // glickoUpdatedAt, from each player's single latest RatingResult.
    void writeCurrentGlicko(const std::vector<RatingResult>& latestPerPlayer);

    // Rating history for one player by handle (case-sensitive exact
    // match), chronological — used for the sanity-check printout.
    std::vector<RatingHistoryRow> loadRatingHistoryForHandle(const std::string& handle);

   private:
    std::string connString_;
    // eventId -> ratingPeriodEnd timestamp, populated by loadPeriods() and
    // reused by writeRatingHistory() so RatingResult only needs to carry
    // an eventId, not a duplicated timestamp string.
    std::vector<std::pair<int, std::string>> periodEndByEvent_;
};
