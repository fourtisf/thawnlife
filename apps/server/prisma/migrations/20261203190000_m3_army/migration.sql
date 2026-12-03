-- CreateTable
CREATE TABLE "Army" (
    "playerId" UUID NOT NULL,
    "troops" JSONB NOT NULL,
    "wounded" JSONB NOT NULL,
    "trainQ" JSONB,
    "healQ" JSONB,
    "gear" JSONB NOT NULL,
    "pets" JSONB NOT NULL,
    "skins" JSONB NOT NULL,
    "skin" TEXT NOT NULL DEFAULT 'frost',
    "xpBase" JSONB,
    "counts" JSONB NOT NULL,
    "stage" INTEGER NOT NULL DEFAULT 1,
    "energy" INTEGER NOT NULL DEFAULT 10,
    "energyAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "afkAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warcry" BOOLEAN NOT NULL DEFAULT false,
    "firstRecruit" BOOLEAN NOT NULL DEFAULT false,
    "ultCdUntil" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Army_pkey" PRIMARY KEY ("playerId")
);

-- AddForeignKey
ALTER TABLE "Army" ADD CONSTRAINT "Army_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

