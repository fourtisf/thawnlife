-- AlterTable
ALTER TABLE "City" ADD COLUMN     "power" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "slot" INTEGER,
ADD COLUMN     "stateId" INTEGER,
ADD COLUMN     "world" JSONB;

-- AlterTable
ALTER TABLE "Mail" ADD COLUMN     "data" JSONB;

-- CreateTable
CREATE TABLE "State" (
    "id" INTEGER NOT NULL,
    "seed" INTEGER NOT NULL,
    "sectorsX" INTEGER NOT NULL,
    "sectorsY" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "open" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "State_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorldObject" (
    "stateId" INTEGER NOT NULL,
    "id" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "left" INTEGER,
    "readyAt" TIMESTAMP(3),
    "occ" TEXT,
    "hp" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorldObject_pkey" PRIMARY KEY ("stateId","id")
);

-- CreateIndex
CREATE INDEX "WorldObject_stateId_sector_idx" ON "WorldObject"("stateId", "sector");

-- CreateIndex
CREATE UNIQUE INDEX "City_stateId_slot_key" ON "City"("stateId", "slot");

