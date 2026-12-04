-- Email + password sign-in
ALTER TABLE "Player" ADD COLUMN "email" TEXT,
ADD COLUMN "passwordHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Player_email_key" ON "Player"("email");
