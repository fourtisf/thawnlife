-- Reference prices move from IDR to US cents (the shop sells in dollars, cheapest $2.99).
-- Rows bought before this keep their value, converted at IDR 16,000 a dollar.
ALTER TABLE "Purchase" RENAME COLUMN "idr" TO "cents";
UPDATE "Purchase" SET "cents" = ROUND("cents" / 160.0);
