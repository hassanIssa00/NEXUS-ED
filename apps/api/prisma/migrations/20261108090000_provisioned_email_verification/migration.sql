CREATE TABLE IF NOT EXISTS "ProvisionedEmailVerificationToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProvisionedEmailVerificationToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProvisionedEmailVerificationToken_tokenHash_key"
    ON "ProvisionedEmailVerificationToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "ProvisionedEmailVerificationToken_userId_consumedAt_idx"
    ON "ProvisionedEmailVerificationToken"("userId", "consumedAt");
CREATE INDEX IF NOT EXISTS "ProvisionedEmailVerificationToken_expiresAt_idx"
    ON "ProvisionedEmailVerificationToken"("expiresAt");

DO $$ BEGIN
    ALTER TABLE "ProvisionedEmailVerificationToken"
        ADD CONSTRAINT "ProvisionedEmailVerificationToken_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
