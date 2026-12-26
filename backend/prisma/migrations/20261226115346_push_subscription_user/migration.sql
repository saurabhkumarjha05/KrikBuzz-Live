-- AlterTable
ALTER TABLE "push_subscriptions" ADD COLUMN     "user_id" TEXT;

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");
