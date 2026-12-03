-- CreateTable
CREATE TABLE "Player" (
    "id" UUID NOT NULL,
    "deviceId" TEXT,
    "appleSub" TEXT,
    "googleSub" TEXT,
    "name" TEXT NOT NULL DEFAULT '',
    "stateId" INTEGER NOT NULL DEFAULT 1,
    "vipPts" INTEGER NOT NULL DEFAULT 0,
    "gems" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "banned" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "family" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "City" (
    "playerId" UUID NOT NULL,
    "seed" INTEGER NOT NULL,
    "profile" TEXT NOT NULL DEFAULT 'production',
    "x" INTEGER NOT NULL DEFAULT 0,
    "y" INTEGER NOT NULL DEFAULT 0,
    "furnaceLvl" INTEGER NOT NULL DEFAULT 1,
    "furnaceHp" DOUBLE PRECISION NOT NULL DEFAULT 400,
    "fuel" DOUBLE PRECISION NOT NULL,
    "hope" DOUBLE PRECISION NOT NULL,
    "wood" DOUBLE PRECISION NOT NULL,
    "coal" DOUBLE PRECISION NOT NULL,
    "meat" DOUBLE PRECISION NOT NULL,
    "alloy" INTEGER NOT NULL DEFAULT 0,
    "petFood" INTEGER NOT NULL DEFAULT 0,
    "tokens" INTEGER NOT NULL DEFAULT 0,
    "allianceCoins" INTEGER NOT NULL DEFAULT 0,
    "bait" INTEGER NOT NULL DEFAULT 8,
    "warmBits" BYTEA NOT NULL,
    "warmSig" TEXT NOT NULL DEFAULT '',
    "spots" JSONB NOT NULL,
    "stats" JSONB NOT NULL,
    "acc" JSONB NOT NULL,
    "bliz" JSONB NOT NULL,
    "packWood" INTEGER NOT NULL DEFAULT 0,
    "packCoal" INTEGER NOT NULL DEFAULT 0,
    "harvestSeq" INTEGER NOT NULL DEFAULT 0,
    "lastHarvestAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lawCdUntil" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastTickAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shieldUntil" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "City_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "Building" (
    "id" UUID NOT NULL,
    "cityId" UUID NOT NULL,
    "slot" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "lvl" INTEGER NOT NULL DEFAULT 0,
    "built" BOOLEAN NOT NULL DEFAULT false,
    "buildEndsAt" TIMESTAMP(3),
    "buildToLvl" INTEGER,
    "buildTotalMs" INTEGER,
    "buildFirst" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Building_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Survivor" (
    "id" UUID NOT NULL,
    "cityId" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "trait" TEXT NOT NULL,
    "job" TEXT NOT NULL DEFAULT 'wood',
    "sickUntil" TIMESTAMP(3),

    CONSTRAINT "Survivor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Law" (
    "cityId" UUID NOT NULL,
    "lawId" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Law_pkey" PRIMARY KEY ("cityId","lawId")
);

-- CreateTable
CREATE TABLE "ResearchLevel" (
    "cityId" UUID NOT NULL,
    "techId" TEXT NOT NULL,
    "lvl" INTEGER NOT NULL,

    CONSTRAINT "ResearchLevel_pkey" PRIMARY KEY ("cityId","techId")
);

-- CreateTable
CREATE TABLE "ResearchQueue" (
    "cityId" UUID NOT NULL,
    "techId" TEXT NOT NULL,
    "toLvl" INTEGER NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "totalMs" INTEGER NOT NULL,

    CONSTRAINT "ResearchQueue_pkey" PRIMARY KEY ("cityId")
);

-- CreateTable
CREATE TABLE "QuestProgress" (
    "cityId" UUID NOT NULL,
    "idx" INTEGER NOT NULL DEFAULT 0,
    "base" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "QuestProgress_pkey" PRIMARY KEY ("cityId")
);

-- CreateTable
CREATE TABLE "PlayerMeta" (
    "playerId" UUID NOT NULL,
    "leaderHeroId" TEXT,
    "team" JSONB NOT NULL DEFAULT '[]',
    "pity" INTEGER NOT NULL DEFAULT 0,
    "tomes" INTEGER NOT NULL DEFAULT 0,
    "sp5" INTEGER NOT NULL DEFAULT 0,
    "sp60" INTEGER NOT NULL DEFAULT 0,
    "builder2" BOOLEAN NOT NULL DEFAULT false,
    "monthlyUntil" TIMESTAMP(3),
    "starter" BOOLEAN NOT NULL DEFAULT false,
    "passPrem" BOOLEAN NOT NULL DEFAULT false,
    "signinDay" INTEGER NOT NULL DEFAULT 0,
    "signinLast" TEXT NOT NULL DEFAULT '',
    "chiefXp" INTEGER NOT NULL DEFAULT 0,
    "chiefLv" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "PlayerMeta_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "Hero" (
    "id" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "heroId" TEXT NOT NULL,
    "lvl" INTEGER NOT NULL DEFAULT 1,
    "stars" INTEGER NOT NULL DEFAULT 1,
    "shards" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Hero_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mail" (
    "id" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "cat" TEXT NOT NULL DEFAULT 'system',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "attachments" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "dedupeKey" TEXT,

    CONSTRAINT "Mail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyTasks" (
    "playerId" UUID NOT NULL,
    "day" TEXT NOT NULL,
    "base" JSONB NOT NULL,
    "done" JSONB NOT NULL DEFAULT '{}',
    "points" INTEGER NOT NULL DEFAULT 0,
    "chests" JSONB NOT NULL DEFAULT '[]',
    "week" TEXT NOT NULL,
    "weekPoints" INTEGER NOT NULL DEFAULT 0,
    "weekChests" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "DailyTasks_pkey" PRIMARY KEY ("playerId","day")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "playerId" UUID NOT NULL,
    "achId" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("playerId","achId")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "playerId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "ref" TEXT,
    "delta" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "playerId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "response" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("playerId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Player_deviceId_key" ON "Player"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Player_appleSub_key" ON "Player"("appleSub");

-- CreateIndex
CREATE UNIQUE INDEX "Player_googleSub_key" ON "Player"("googleSub");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_playerId_idx" ON "RefreshToken"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "Building_cityId_slot_key" ON "Building"("cityId", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "Survivor_cityId_idx_key" ON "Survivor"("cityId", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "Hero_playerId_heroId_key" ON "Hero"("playerId", "heroId");

-- CreateIndex
CREATE INDEX "Mail_playerId_createdAt_idx" ON "Mail"("playerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Mail_playerId_dedupeKey_key" ON "Mail"("playerId", "dedupeKey");

-- CreateIndex
CREATE INDEX "AuditLog_playerId_createdAt_idx" ON "AuditLog"("playerId", "createdAt");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "City" ADD CONSTRAINT "City_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Building" ADD CONSTRAINT "Building_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("playerId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Survivor" ADD CONSTRAINT "Survivor_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("playerId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Law" ADD CONSTRAINT "Law_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("playerId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchLevel" ADD CONSTRAINT "ResearchLevel_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("playerId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchQueue" ADD CONSTRAINT "ResearchQueue_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("playerId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestProgress" ADD CONSTRAINT "QuestProgress_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("playerId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerMeta" ADD CONSTRAINT "PlayerMeta_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hero" ADD CONSTRAINT "Hero_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mail" ADD CONSTRAINT "Mail_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyTasks" ADD CONSTRAINT "DailyTasks_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Achievement" ADD CONSTRAINT "Achievement_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
