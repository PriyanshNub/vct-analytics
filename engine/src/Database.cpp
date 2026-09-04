#include "Database.hpp"

#include <pqxx/pqxx>
#include <algorithm>
#include <sstream>

Database::Database(const std::string& connString) : connString_(connString) {}

std::vector<Period> Database::loadPeriods() {
    pqxx::connection conn(connString_);
    pqxx::work tx(conn);
    auto r = tx.exec(
        R"(SELECT "eventId" AS event_id, MIN("utcTimestamp") AS min_ts, MAX("utcTimestamp") AS max_ts
           FROM matches
           WHERE "eventId" IS NOT NULL AND "utcTimestamp" IS NOT NULL
           GROUP BY "eventId"
           ORDER BY min_ts)");
    tx.commit();

    std::vector<Period> periods;
    periods.reserve(r.size());
    periodEndByEvent_.clear();
    periodEndByEvent_.reserve(r.size());
    for (const auto& row : r) {
        Period p;
        p.eventId = row["event_id"].as<int>();
        p.minTimestampIso = row["min_ts"].as<std::string>();
        p.endTimestampIso = row["max_ts"].as<std::string>();
        periods.push_back(p);
        periodEndByEvent_.emplace_back(p.eventId, p.endTimestampIso);
    }
    return periods;
}

std::vector<GameRow> Database::loadGames() {
    pqxx::connection conn(connString_);
    pqxx::work tx(conn);
    auto r = tx.exec(
        R"(SELECT
             m."eventId" AS event_id,
             pm."playerId" AS player_id,
             opp."playerId" AS opponent_id,
             (CASE WHEN pm."teamIdx" = 0 THEN mp."score0" > mp."score1"
                   ELSE mp."score1" > mp."score0" END) AS won,
             pm."mprAll" AS mpr_all,
             pm."matchId" AS match_id,
             pm."gameId" AS game_id
           FROM player_map pm
           JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
           JOIN matches m ON pm."matchId" = m.id
           JOIN player_map opp ON opp."matchId" = pm."matchId" AND opp."gameId" = pm."gameId"
                                AND opp."teamIdx" <> pm."teamIdx"
           WHERE m."eventId" IS NOT NULL AND m."utcTimestamp" IS NOT NULL
             AND mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL
             AND mp."score0" <> mp."score1")");
    tx.commit();

    std::vector<GameRow> games;
    games.reserve(r.size());
    for (const auto& row : r) {
        GameRow g;
        g.eventId = row["event_id"].as<int>();
        g.playerId = row["player_id"].as<int>();
        g.opponentId = row["opponent_id"].as<int>();
        g.won = row["won"].as<bool>();
        g.mprAll = row["mpr_all"].is_null() ? std::nullopt
                                             : std::optional<double>(row["mpr_all"].as<double>());
        g.matchId = row["match_id"].as<std::string>();
        g.gameId = row["game_id"].as<std::string>();
        games.push_back(g);
    }
    return games;
}

void Database::resetRatingHistory() {
    pqxx::connection conn(connString_);
    pqxx::work tx(conn);
    tx.exec("TRUNCATE TABLE glicko_rating_history RESTART IDENTITY");
    tx.exec(
        R"(UPDATE players SET "currentGlickoRating" = NULL, "currentGlickoRD" = NULL,
           "currentGlickoVolatility" = NULL, "glickoUpdatedAt" = NULL)");
    tx.commit();
}

namespace {
std::string endTimestampFor(const std::vector<std::pair<int, std::string>>& index, int eventId) {
    for (const auto& [id, ts] : index) {
        if (id == eventId) return ts;
    }
    return "";
}
}  // namespace

void Database::writeRatingHistory(const std::vector<RatingResult>& rows) {
    if (rows.empty()) return;
    pqxx::connection conn(connString_);
    pqxx::work tx(conn);

    constexpr size_t kBatchSize = 1000;
    for (size_t start = 0; start < rows.size(); start += kBatchSize) {
        const size_t end = std::min(start + kBatchSize, rows.size());
        std::ostringstream sql;
        sql << R"(INSERT INTO glicko_rating_history
                  ("playerId","ratingPeriodEnd","rating","ratingDeviation","volatility","mapsInPeriod","usedMprWeighting")
                  VALUES )";
        for (size_t i = start; i < end; ++i) {
            const auto& r = rows[i];
            const std::string endTs = endTimestampFor(periodEndByEvent_, r.eventId);
            if (i > start) sql << ",";
            sql << "(" << r.playerId << "," << tx.quote(endTs) << "," << r.rating << "," << r.rd
                << "," << r.volatility << "," << r.mapsInPeriod << ","
                << (r.usedMprWeighting ? "true" : "false") << ")";
        }
        tx.exec(sql.str());
    }
    tx.commit();
}

void Database::writeCurrentGlicko(const std::vector<RatingResult>& latestPerPlayer) {
    if (latestPerPlayer.empty()) return;
    pqxx::connection conn(connString_);
    pqxx::work tx(conn);

    constexpr size_t kBatchSize = 1000;
    for (size_t start = 0; start < latestPerPlayer.size(); start += kBatchSize) {
        const size_t end = std::min(start + kBatchSize, latestPerPlayer.size());
        std::ostringstream sql;
        sql << R"(UPDATE players AS p SET
                    "currentGlickoRating" = v.rating,
                    "currentGlickoRD" = v.rd,
                    "currentGlickoVolatility" = v.volatility,
                    "glickoUpdatedAt" = now()
                  FROM (VALUES )";
        for (size_t i = start; i < end; ++i) {
            const auto& r = latestPerPlayer[i];
            if (i > start) sql << ",";
            sql << "(" << r.playerId << "," << r.rating << "," << r.rd << "," << r.volatility
                << ")";
        }
        sql << R"() AS v(id, rating, rd, volatility) WHERE p.id = v.id)";
        tx.exec(sql.str());
    }
    tx.commit();
}

std::vector<RatingHistoryRow> Database::loadRatingHistoryForHandle(const std::string& handle) {
    pqxx::connection conn(connString_);
    pqxx::work tx(conn);
    auto r = tx.exec(
        R"(SELECT h."ratingPeriodEnd" AS rating_period_end, h.rating,
                  h."ratingDeviation" AS rating_deviation, h.volatility,
                  h."mapsInPeriod" AS maps_in_period, h."usedMprWeighting" AS used_mpr_weighting
           FROM glicko_rating_history h
           JOIN players p ON h."playerId" = p.id
           WHERE p.handle = $1
           ORDER BY h."ratingPeriodEnd")",
        pqxx::params{handle});
    tx.commit();

    std::vector<RatingHistoryRow> out;
    out.reserve(r.size());
    for (const auto& row : r) {
        out.push_back(RatingHistoryRow{
            row["rating_period_end"].as<std::string>(),
            row["rating"].as<double>(),
            row["rating_deviation"].as<double>(),
            row["volatility"].as<double>(),
            row["maps_in_period"].as<int>(),
            row["used_mpr_weighting"].as<bool>(),
        });
    }
    return out;
}
