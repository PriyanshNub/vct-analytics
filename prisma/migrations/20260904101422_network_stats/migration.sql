-- CreateTable
CREATE TABLE "network_stats" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "era" TEXT NOT NULL,
    "avgHops" DOUBLE PRECISION NOT NULL,
    "maxHops" INTEGER NOT NULL,
    "weightedAvgHops" DOUBLE PRECISION NOT NULL,
    "seriesCount" INTEGER NOT NULL,
    "teamCount" INTEGER NOT NULL,
    "componentSize" INTEGER NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "network_stats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "network_stats_era_avgHops_idx" ON "network_stats"("era", "avgHops");

-- CreateIndex
CREATE UNIQUE INDEX "network_stats_playerId_era_key" ON "network_stats"("playerId", "era");

-- AddForeignKey
ALTER TABLE "network_stats" ADD CONSTRAINT "network_stats_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
