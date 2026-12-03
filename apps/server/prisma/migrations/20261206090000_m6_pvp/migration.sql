-- AlterTable
ALTER TABLE "City" ADD COLUMN     "pvp" JSONB;

-- CreateTable
CREATE TABLE "Raid" (
    "id" UUID NOT NULL,
    "stateId" INTEGER NOT NULL,
    "attackerId" UUID NOT NULL,
    "defenderId" UUID NOT NULL,
    "marchId" TEXT NOT NULL,
    "troops" JSONB NOT NULL,
    "hero" TEXT,
    "bonus" JSONB NOT NULL,
    "attacker" JSONB NOT NULL,
    "fromX" INTEGER NOT NULL,
    "fromY" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "arriveAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'march',
    "seed" INTEGER NOT NULL,
    "result" JSONB,

    CONSTRAINT "Raid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArenaPlayer" (
    "playerId" UUID NOT NULL,
    "stateId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "losses" INTEGER NOT NULL DEFAULT 0,
    "pow" INTEGER NOT NULL DEFAULT 0,
    "defense" JSONB NOT NULL,
    "tickets" INTEGER NOT NULL,
    "ticketsAt" TIMESTAMP(3) NOT NULL,
    "opps" JSONB NOT NULL,
    "refreshAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArenaPlayer_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "LeaderboardSnapshot" (
    "id" UUID NOT NULL,
    "stateId" INTEGER NOT NULL,
    "board" TEXT NOT NULL,
    "period" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaderboardSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Raid_defenderId_status_idx" ON "Raid"("defenderId", "status");

-- CreateIndex
CREATE INDEX "Raid_attackerId_status_idx" ON "Raid"("attackerId", "status");

-- CreateIndex
CREATE INDEX "ArenaPlayer_pow_idx" ON "ArenaPlayer"("pow");

-- CreateIndex
CREATE INDEX "ArenaPlayer_season_points_idx" ON "ArenaPlayer"("season", "points");

-- CreateIndex
CREATE UNIQUE INDEX "LeaderboardSnapshot_stateId_board_period_key" ON "LeaderboardSnapshot"("stateId", "board", "period");

-- AddForeignKey
ALTER TABLE "ArenaPlayer" ADD CONSTRAINT "ArenaPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

