#include "Glicko2.hpp"

#include <cmath>

namespace glicko2 {

namespace {

constexpr double kScale = 173.7178;  // Glicko <-> Glicko-2 internal scale factor
constexpr double kEpsilon = 0.000001;  // convergence tolerance for volatility solve

double toMu(double rating) { return (rating - 1500.0) / kScale; }
double toPhi(double rd) { return rd / kScale; }
double fromMu(double mu) { return mu * kScale + 1500.0; }
double fromPhi(double phi) { return phi * kScale; }

double g(double phi) { return 1.0 / std::sqrt(1.0 + 3.0 * phi * phi / (M_PI * M_PI)); }

double expectation(double mu, double oppMu, double oppPhi) {
    return 1.0 / (1.0 + std::exp(-g(oppPhi) * (mu - oppMu)));
}

// Illinois algorithm (regula falsi variant) to solve for the new
// volatility, following Glickman's "Example of the Glicko-2 system"
// reference implementation.
double solveVolatility(double phi, double delta, double v, double sigma, double tau) {
    const double a = std::log(sigma * sigma);
    auto f = [&](double x) {
        const double ex = std::exp(x);
        const double num = ex * (delta * delta - phi * phi - v - ex);
        const double den = 2.0 * (phi * phi + v + ex) * (phi * phi + v + ex);
        return num / den - (x - a) / (tau * tau);
    };

    double A = a;
    double B;
    if (delta * delta > phi * phi + v) {
        B = std::log(delta * delta - phi * phi - v);
    } else {
        double k = 1.0;
        while (f(a - k * tau) < 0.0) k += 1.0;
        B = a - k * tau;
    }

    double fA = f(A);
    double fB = f(B);
    while (std::abs(B - A) > kEpsilon) {
        const double C = A + (A - B) * fA / (fB - fA);
        const double fC = f(C);
        if (fC * fB < 0.0) {
            A = B;
            fA = fB;
        } else {
            fA = fA / 2.0;
        }
        B = C;
        fB = fC;
    }
    return std::exp(A / 2.0);
}

}  // namespace

PlayerState updatePeriod(const PlayerState& pre, const std::vector<GameResult>& games, double tau) {
    const double mu = toMu(pre.rating);
    const double phi = toPhi(pre.rd);
    const double sigma = pre.volatility;

    if (games.empty()) {
        // Step 8 (no games this period): rating and volatility hold,
        // uncertainty grows — this is the "inactive period" behavior the
        // engine relies on.
        const double phiStar = std::sqrt(phi * phi + sigma * sigma);
        return PlayerState{pre.rating, fromPhi(phiStar), sigma};
    }

    // Step 2/3: variance of the performance estimate given this period's games.
    double vInvSum = 0.0;
    double deltaSum = 0.0;
    for (const auto& game : games) {
        const double oppMu = toMu(game.opponentRating);
        const double oppPhi = toPhi(game.opponentRd);
        const double gPhi = g(oppPhi);
        const double e = expectation(mu, oppMu, oppPhi);
        vInvSum += gPhi * gPhi * e * (1.0 - e);
        deltaSum += gPhi * (game.score - e);
    }
    const double v = 1.0 / vInvSum;
    const double delta = v * deltaSum;

    // Step 5: new volatility.
    const double sigmaPrime = solveVolatility(phi, delta, v, sigma, tau);

    // Step 6/7: new RD and rating.
    const double phiStar = std::sqrt(phi * phi + sigmaPrime * sigmaPrime);
    const double phiPrime = 1.0 / std::sqrt(1.0 / (phiStar * phiStar) + 1.0 / v);
    const double muPrime = mu + phiPrime * phiPrime * deltaSum;

    return PlayerState{fromMu(muPrime), fromPhi(phiPrime), sigmaPrime};
}

}  // namespace glicko2
