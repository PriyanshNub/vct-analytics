#pragma once

#include <vector>

namespace glicko2 {

// Public ("Glicko") scale — the familiar ~1500-centered numbers.
struct PlayerState {
    double rating = 1500.0;
    double rd = 350.0;
    double volatility = 0.06;
};

// One game result from the rated player's perspective: the opponent's
// state as of the *start* of the rating period, and a score in [0, 1]
// (need not be exactly 0/0.5/1 — this engine feeds in MPR-blended scores;
// Glicko-2's math only requires s in [0,1], see Glickman's paper).
struct GameResult {
    double opponentRating;
    double opponentRd;
    double score;
};

// Runs one full Glicko-2 rating period update for a single player, given
// their state entering the period and every game they played in it.
// Pass an empty `games` vector for a period where the player didn't play —
// this still applies Step 8 (RD grows to reflect increased uncertainty
// from inactivity; rating and volatility are unchanged). `tau` is the
// system constant controlling how much volatility can change per period
// (0.5 is the value used in Glickman's own worked example).
PlayerState updatePeriod(const PlayerState& pre, const std::vector<GameResult>& games, double tau = 0.5);

}  // namespace glicko2
