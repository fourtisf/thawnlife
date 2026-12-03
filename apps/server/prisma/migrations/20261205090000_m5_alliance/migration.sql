-- AlterTable
ALTER TABLE "City" ADD COLUMN     "social" JSONB;

-- AlterTable
ALTER TABLE "WorldObject" ADD COLUMN     "lv" INTEGER;

-- CreateTable
CREATE TABLE "Alliance" (
    "id" UUID NOT NULL,
    "stateId" INTEGER NOT NULL,
    "tag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "desc" TEXT NOT NULL DEFAULT '',
    "lang" TEXT NOT NULL DEFAULT 'en',
    "leaderId" UUID NOT NULL,
    "members" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alliance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllianceMember" (
    "playerId" UUID NOT NULL,
    "allianceId" UUID NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 1,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllianceMember_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "AllianceTech" (
    "allianceId" UUID NOT NULL,
    "techId" TEXT NOT NULL,
    "lvl" INTEGER NOT NULL DEFAULT 0,
    "prog" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AllianceTech_pkey" PRIMARY KEY ("allianceId","techId")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" BIGSERIAL NOT NULL,
    "allianceId" UUID NOT NULL,
    "playerId" UUID,
    "text" TEXT,
    "key" TEXT,
    "params" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HelpRequest" (
    "id" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "allianceId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "lvl" INTEGER NOT NULL,
    "totalMs" INTEGER NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "helps" INTEGER NOT NULL DEFAULT 0,
    "applied" INTEGER NOT NULL DEFAULT 0,
    "max" INTEGER NOT NULL,
    "helpers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HelpRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllianceGift" (
    "id" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "fromName" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3),

    CONSTRAINT "AllianceGift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rally" (
    "id" UUID NOT NULL,
    "allianceId" UUID NOT NULL,
    "stateId" INTEGER NOT NULL,
    "leaderId" UUID NOT NULL,
    "tid" TEXT NOT NULL,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "titanLv" INTEGER NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gatherEndsAt" TIMESTAMP(3) NOT NULL,
    "arriveAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'gather',
    "bonus" JSONB NOT NULL,
    "members" JSONB NOT NULL,
    "result" JSONB,

    CONSTRAINT "Rally_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Alliance_stateId_idx" ON "Alliance"("stateId");

-- CreateIndex
CREATE UNIQUE INDEX "Alliance_stateId_tag_key" ON "Alliance"("stateId", "tag");

-- CreateIndex
CREATE UNIQUE INDEX "Alliance_stateId_nameKey_key" ON "Alliance"("stateId", "nameKey");

-- CreateIndex
CREATE INDEX "AllianceMember_allianceId_idx" ON "AllianceMember"("allianceId");

-- CreateIndex
CREATE INDEX "ChatMessage_allianceId_id_idx" ON "ChatMessage"("allianceId", "id");

-- CreateIndex
CREATE INDEX "ChatMessage_playerId_createdAt_idx" ON "ChatMessage"("playerId", "createdAt");

-- CreateIndex
CREATE INDEX "HelpRequest_allianceId_idx" ON "HelpRequest"("allianceId");

-- CreateIndex
CREATE UNIQUE INDEX "HelpRequest_playerId_kind_ref_lvl_key" ON "HelpRequest"("playerId", "kind", "ref", "lvl");

-- CreateIndex
CREATE INDEX "AllianceGift_playerId_claimedAt_idx" ON "AllianceGift"("playerId", "claimedAt");

-- CreateIndex
CREATE INDEX "Rally_allianceId_status_idx" ON "Rally"("allianceId", "status");

-- CreateIndex
CREATE INDEX "Rally_stateId_tid_idx" ON "Rally"("stateId", "tid");

-- AddForeignKey
ALTER TABLE "AllianceMember" ADD CONSTRAINT "AllianceMember_allianceId_fkey" FOREIGN KEY ("allianceId") REFERENCES "Alliance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllianceMember" ADD CONSTRAINT "AllianceMember_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllianceTech" ADD CONSTRAINT "AllianceTech_allianceId_fkey" FOREIGN KEY ("allianceId") REFERENCES "Alliance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

