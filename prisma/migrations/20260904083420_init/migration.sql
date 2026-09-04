-- CreateTable
CREATE TABLE "players" (
    "id" INTEGER NOT NULL,
    "handle" TEXT NOT NULL,
    "country" TEXT,
    "sourceUrl" TEXT,
    "currentGlickoRating" DOUBLE PRECISION,
    "currentGlickoRD" DOUBLE PRECISION,
    "currentGlickoVolatility" DOUBLE PRECISION,
    "glickoUpdatedAt" TIMESTAMP(3),

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT,
    "sourceUrl" TEXT,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "event" TEXT,
    "eventId" INTEGER,
    "eventSlug" TEXT,
    "seriesText" TEXT,
    "seriesStage" TEXT,
    "seriesRound" TEXT,
    "dateText" TEXT,
    "tsEt" TEXT,
    "utcTimestamp" TIMESTAMP(3),
    "patch" TEXT,
    "team0Id" INTEGER,
    "team1Id" INTEGER,
    "score0" INTEGER,
    "score1" INTEGER,
    "status" TEXT,
    "listingStatus" TEXT,
    "format" TEXT,
    "veto" TEXT[],
    "fetchedOverview" BOOLEAN,
    "fetchedPerformance" BOOLEAN,
    "fetchedEconomy" BOOLEAN,
    "isInternational" BOOLEAN,
    "region" TEXT,
    "isShowmatch" BOOLEAN,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maps" (
    "matchId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "mapName" TEXT,
    "pickedByTeam" INTEGER,
    "duration" TEXT,
    "score0" INTEGER,
    "score1" INTEGER,
    "performanceAvailable" BOOLEAN NOT NULL,
    "economyAvailable" BOOLEAN NOT NULL,

    CONSTRAINT "maps_pkey" PRIMARY KEY ("matchId","gameId")
);

-- CreateTable
CREATE TABLE "rounds" (
    "matchId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "roundNum" INTEGER NOT NULL,
    "winnerTeam" INTEGER,
    "side" TEXT,
    "outcome" TEXT,
    "loadoutT0" INTEGER,
    "loadoutT1" INTEGER,
    "bankT0" INTEGER,
    "bankT1" INTEGER,

    CONSTRAINT "rounds_pkey" PRIMARY KEY ("matchId","gameId","roundNum")
);

-- CreateTable
CREATE TABLE "player_map" (
    "playerId" INTEGER NOT NULL,
    "matchId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "teamIdx" INTEGER NOT NULL,
    "teamId" INTEGER,
    "agents" TEXT[],
    "ratingAll" DOUBLE PRECISION,
    "ratingAtk" DOUBLE PRECISION,
    "ratingDef" DOUBLE PRECISION,
    "acsAll" INTEGER,
    "acsAtk" INTEGER,
    "acsDef" INTEGER,
    "adrAll" INTEGER,
    "adrAtk" INTEGER,
    "adrDef" INTEGER,
    "killsAll" INTEGER,
    "killsAtk" INTEGER,
    "killsDef" INTEGER,
    "deathsAll" INTEGER,
    "deathsAtk" INTEGER,
    "deathsDef" INTEGER,
    "assistsAll" INTEGER,
    "assistsAtk" INTEGER,
    "assistsDef" INTEGER,
    "fkAll" INTEGER,
    "fkAtk" INTEGER,
    "fkDef" INTEGER,
    "fdAll" INTEGER,
    "fdAtk" INTEGER,
    "fdDef" INTEGER,
    "kastAll" INTEGER,
    "kastAtk" INTEGER,
    "kastDef" INTEGER,
    "hsPctAll" INTEGER,
    "hsPctAtk" INTEGER,
    "hsPctDef" INTEGER,
    "twoK" INTEGER,
    "threeK" INTEGER,
    "fourK" INTEGER,
    "fiveK" INTEGER,
    "clutch1v1" INTEGER,
    "clutch1v2" INTEGER,
    "clutch1v3" INTEGER,
    "clutch1v4" INTEGER,
    "clutch1v5" INTEGER,
    "econ" INTEGER,
    "plants" INTEGER,
    "defuses" INTEGER,
    "mprAll" DOUBLE PRECISION,
    "mprAtk" DOUBLE PRECISION,
    "mprDef" DOUBLE PRECISION,
    "mprComputedAt" TIMESTAMP(3),

    CONSTRAINT "player_map_pkey" PRIMARY KEY ("playerId","matchId","gameId")
);

-- CreateTable
CREATE TABLE "kill_matrix" (
    "matchId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "rowPlayerId" INTEGER NOT NULL,
    "colPlayerId" INTEGER NOT NULL,
    "kills" INTEGER,
    "deaths" INTEGER,
    "opKills" INTEGER,
    "opDeaths" INTEGER,
    "fkKills" INTEGER,
    "fkDeaths" INTEGER,

    CONSTRAINT "kill_matrix_pkey" PRIMARY KEY ("matchId","gameId","rowPlayerId","colPlayerId")
);

-- CreateTable
CREATE TABLE "notables" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "matchId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "playerTeamIdx" INTEGER,
    "statType" TEXT NOT NULL,
    "roundNum" INTEGER,
    "opponents" JSONB NOT NULL,

    CONSTRAINT "notables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_team_stints" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "mapsPlayed" INTEGER NOT NULL,

    CONSTRAINT "player_team_stints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "glicko_rating_history" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "ratingPeriodEnd" TIMESTAMP(3) NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "ratingDeviation" DOUBLE PRECISION NOT NULL,
    "volatility" DOUBLE PRECISION NOT NULL,
    "mapsInPeriod" INTEGER NOT NULL,
    "usedMprWeighting" BOOLEAN NOT NULL,

    CONSTRAINT "glicko_rating_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "players_handle_idx" ON "players"("handle");

-- CreateIndex
CREATE INDEX "teams_name_idx" ON "teams"("name");

-- CreateIndex
CREATE INDEX "matches_eventId_idx" ON "matches"("eventId");

-- CreateIndex
CREATE INDEX "matches_utcTimestamp_idx" ON "matches"("utcTimestamp");

-- CreateIndex
CREATE INDEX "matches_region_idx" ON "matches"("region");

-- CreateIndex
CREATE INDEX "matches_team0Id_idx" ON "matches"("team0Id");

-- CreateIndex
CREATE INDEX "matches_team1Id_idx" ON "matches"("team1Id");

-- CreateIndex
CREATE INDEX "maps_performanceAvailable_idx" ON "maps"("performanceAvailable");

-- CreateIndex
CREATE INDEX "maps_economyAvailable_idx" ON "maps"("economyAvailable");

-- CreateIndex
CREATE INDEX "player_map_matchId_gameId_teamIdx_idx" ON "player_map"("matchId", "gameId", "teamIdx");

-- CreateIndex
CREATE INDEX "player_map_teamId_idx" ON "player_map"("teamId");

-- CreateIndex
CREATE INDEX "player_map_playerId_teamId_idx" ON "player_map"("playerId", "teamId");

-- CreateIndex
CREATE INDEX "player_map_ratingAll_idx" ON "player_map"("ratingAll");

-- CreateIndex
CREATE INDEX "player_map_acsAll_idx" ON "player_map"("acsAll");

-- CreateIndex
CREATE INDEX "kill_matrix_rowPlayerId_idx" ON "kill_matrix"("rowPlayerId");

-- CreateIndex
CREATE INDEX "kill_matrix_colPlayerId_idx" ON "kill_matrix"("colPlayerId");

-- CreateIndex
CREATE INDEX "notables_playerId_statType_idx" ON "notables"("playerId", "statType");

-- CreateIndex
CREATE INDEX "notables_matchId_gameId_idx" ON "notables"("matchId", "gameId");

-- CreateIndex
CREATE INDEX "player_team_stints_playerId_idx" ON "player_team_stints"("playerId");

-- CreateIndex
CREATE INDEX "player_team_stints_teamId_idx" ON "player_team_stints"("teamId");

-- CreateIndex
CREATE INDEX "glicko_rating_history_playerId_ratingPeriodEnd_idx" ON "glicko_rating_history"("playerId", "ratingPeriodEnd");

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_team0Id_fkey" FOREIGN KEY ("team0Id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_team1Id_fkey" FOREIGN KEY ("team1Id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maps" ADD CONSTRAINT "maps_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_matchId_gameId_fkey" FOREIGN KEY ("matchId", "gameId") REFERENCES "maps"("matchId", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_map" ADD CONSTRAINT "player_map_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_map" ADD CONSTRAINT "player_map_matchId_gameId_fkey" FOREIGN KEY ("matchId", "gameId") REFERENCES "maps"("matchId", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_map" ADD CONSTRAINT "player_map_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_matrix" ADD CONSTRAINT "kill_matrix_matchId_gameId_fkey" FOREIGN KEY ("matchId", "gameId") REFERENCES "maps"("matchId", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_matrix" ADD CONSTRAINT "kill_matrix_rowPlayerId_fkey" FOREIGN KEY ("rowPlayerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_matrix" ADD CONSTRAINT "kill_matrix_colPlayerId_fkey" FOREIGN KEY ("colPlayerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notables" ADD CONSTRAINT "notables_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notables" ADD CONSTRAINT "notables_matchId_gameId_fkey" FOREIGN KEY ("matchId", "gameId") REFERENCES "maps"("matchId", "gameId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_team_stints" ADD CONSTRAINT "player_team_stints_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_team_stints" ADD CONSTRAINT "player_team_stints_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glicko_rating_history" ADD CONSTRAINT "glicko_rating_history_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
