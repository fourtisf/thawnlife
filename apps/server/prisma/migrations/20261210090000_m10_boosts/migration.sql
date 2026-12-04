-- AlterTable
ALTER TABLE "Army" ADD COLUMN     "boosts" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "items" JSONB NOT NULL DEFAULT '{}';
