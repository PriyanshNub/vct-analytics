// vct-analytics Glicko-2 engine — Layer 2 of the two-layer rating system.
//
// Processes every rating period (one event, chronologically) in lockstep
// across all players: each period's games are scored against opponents'
// ratings as of the *start* of that period, then every active player's
// update is committed together before moving to the next period. Players
// with zero games in a period still get the standard Glicko-2 "no games"
// step applied (RD grows), which is how inactivity is handled — see
// engine/README.md for the full algorithm writeup.

#include <algorithm>
#include <cstdlib>
#include <iostream>
#include <set>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

#include "Database.hpp"
#include "Glicko2.hpp"

namespace {

constexpr double kTau = 0.5;
constexpr double kMprWinWeight = 0.7;
constexpr double kMprPerfWeight = 0.3;

double clamp01(double x) { return std::max(0.0, std::min(1.0, x)); }

// The MPR-weighted outcome score for one game (Prompt 8's core ask: weight
// by performance, not plain win/loss). Falls back to plain win/loss when
// mprAll isn't available for that player-map.
double scoreFor(bool won, const std::optional<double>& mprAll) {
    const double result = won ? 1.0 : 0.0;
    if (!mprAll.has_value()) return result;
    return clamp01(kMprWinWeight * result + kMprPerfWeight * (0.5 + (*mprAll - 1.0)));
}

}  // namespace

namespace {
// Prisma's DATABASE_URL carries a `?schema=public` query parameter that
// Prisma itself understands but plain libpq does not (it's not a real
// libpq connection parameter) — strip it so the same env var works for
// both without needing a second, engine-specific connection string.
std::string stripPrismaSchemaParam(std::string url) {
    const auto pos = url.find("?schema=");
    if (pos != std::string::npos) url.erase(pos);
    return url;
}
}  // namespace

int main() {
    const char* dbUrlEnv = std::getenv("DATABASE_URL");
    if (!dbUrlEnv) {
        std::cerr << "DATABASE_URL is not set.\n";
        return 1;
    }
    const std::string dbUrl = stripPrismaSchemaParam(dbUrlEnv);

    Database db(dbUrl);

    std::cout << "Resetting glicko_rating_history and players.currentGlicko* ...\n";
    db.resetRatingHistory();

    std::cout << "Loading rating periods (events) ...\n";
    const std::vector<Period> periods = db.loadPeriods();
    std::unordered_map<int, size_t> periodIndexByEvent;
    for (size_t i = 0; i < periods.size(); ++i) periodIndexByEvent[periods[i].eventId] = i;
    std::cout << "  " << periods.size() << " periods.\n";

    std::cout << "Loading games ...\n";
    const std::vector<GameRow> games = db.loadGames();
    std::cout << "  " << games.size() << " player-vs-opponent game rows.\n";

    // Bucket games by period, then by player, preserving map identity
    // (matchId/gameId) so we can count distinct maps per player per period
    // rather than raw game rows (5 opponent-rows per map).
    std::vector<std::unordered_map<int, std::vector<const GameRow*>>> gamesByPeriodThenPlayer(
        periods.size());
    for (const auto& g : games) {
        const auto it = periodIndexByEvent.find(g.eventId);
        if (it == periodIndexByEvent.end()) continue;  // shouldn't happen given the query's own filter
        gamesByPeriodThenPlayer[it->second][g.playerId].push_back(&g);
    }

    std::unordered_map<int, glicko2::PlayerState> currentState;
    std::vector<RatingResult> allResults;
    std::unordered_map<int, RatingResult> latestByPlayer;
    size_t playerPeriodRows = 0;

    for (size_t periodIdx = 0; periodIdx < periods.size(); ++periodIdx) {
        const auto& period = periods[periodIdx];
        const auto& activePlayers = gamesByPeriodThenPlayer[periodIdx];

        // Freeze everyone's state as of the start of this period — both
        // active players' own pre-state and every opponent lookup must
        // use this snapshot, never a value already updated this period.
        const std::unordered_map<int, glicko2::PlayerState> snapshot = currentState;

        for (const auto& [playerId, playerGames] : activePlayers) {
            const glicko2::PlayerState pre =
                snapshot.count(playerId) ? snapshot.at(playerId) : glicko2::PlayerState{};

            std::vector<glicko2::GameResult> glickoGames;
            glickoGames.reserve(playerGames.size());
            bool allMpr = true;
            std::set<std::pair<std::string, std::string>> distinctMaps;
            for (const auto* g : playerGames) {
                const glicko2::PlayerState oppPre = snapshot.count(g->opponentId)
                                                         ? snapshot.at(g->opponentId)
                                                         : glicko2::PlayerState{};
                const double score = scoreFor(g->won, g->mprAll);
                if (!g->mprAll.has_value()) allMpr = false;
                glickoGames.push_back({oppPre.rating, oppPre.rd, score});
                distinctMaps.emplace(g->matchId, g->gameId);
            }

            const glicko2::PlayerState post = glicko2::updatePeriod(pre, glickoGames, kTau);
            currentState[playerId] = post;

            RatingResult result{playerId,       period.eventId, post.rating, post.rd,
                                 post.volatility, static_cast<int>(distinctMaps.size()), allMpr};
            allResults.push_back(result);
            latestByPlayer[playerId] = result;
            ++playerPeriodRows;
        }

        // Inactivity growth for everyone previously rated but not active
        // this period (Prompt 8's explicit requirement).
        for (const auto& [playerId, state] : snapshot) {
            if (activePlayers.find(playerId) != activePlayers.end()) continue;
            currentState[playerId] = glicko2::updatePeriod(state, {}, kTau);
        }
    }

    std::cout << "Writing " << allResults.size() << " glicko_rating_history rows ...\n";
    db.writeRatingHistory(allResults);

    std::vector<RatingResult> latestVec;
    latestVec.reserve(latestByPlayer.size());
    for (const auto& [id, r] : latestByPlayer) latestVec.push_back(r);
    std::cout << "Updating players.currentGlicko* for " << latestVec.size() << " players ...\n";
    db.writeCurrentGlicko(latestVec);

    std::cout << "\n=== Summary ===\n";
    std::cout << "Periods processed:      " << periods.size() << "\n";
    std::cout << "Players ever rated:     " << latestByPlayer.size() << "\n";
    std::cout << "Player-period rows:     " << playerPeriodRows << "\n";
    std::cout << "Total games processed:  " << games.size() << "\n";

    std::cout << "\n=== Rating history sample: TenZ ===\n";
    const auto history = db.loadRatingHistoryForHandle("TenZ");
    if (history.empty()) {
        std::cout << "(no rows found for handle 'TenZ')\n";
    } else {
        for (const auto& row : history) {
            std::cout << row.ratingPeriodEnd.substr(0, 10) << "  rating=" << row.rating
                      << "  rd=" << row.rd << "  vol=" << row.volatility
                      << "  maps=" << row.mapsInPeriod
                      << "  usedMpr=" << (row.usedMprWeighting ? "true" : "false") << "\n";
        }
    }

    return 0;
}
