-- AlterTable
ALTER TABLE "provider_matches" ADD COLUMN     "last_fetch_at" TIMESTAMP(3),
ADD COLUMN     "last_fetch_error" TEXT;
