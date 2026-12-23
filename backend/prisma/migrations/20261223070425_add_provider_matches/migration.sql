-- CreateTable
CREATE TABLE "provider_matches" (
    "id" TEXT NOT NULL,
    "provider_match_id" TEXT NOT NULL,
    "match_date" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "match_type" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "venue" TEXT,
    "date" TEXT,
    "date_time_gmt" TEXT,
    "team_a" TEXT,
    "team_b" TEXT,
    "toss_winner" TEXT,
    "toss_choice" TEXT,
    "match_winner" TEXT,
    "match_started" BOOLEAN NOT NULL DEFAULT false,
    "match_ended" BOOLEAN NOT NULL DEFAULT false,
    "series_id" INTEGER,
    "last_seen_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provider_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_match_snapshots" (
    "id" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_match_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "provider_matches_status_last_seen_at_idx" ON "provider_matches"("status", "last_seen_at");

-- CreateIndex
CREATE UNIQUE INDEX "provider_matches_provider_match_id_match_date_key" ON "provider_matches"("provider_match_id", "match_date");

-- CreateIndex
CREATE INDEX "provider_match_snapshots_match_id_fetched_at_idx" ON "provider_match_snapshots"("match_id", "fetched_at");

-- AddForeignKey
ALTER TABLE "provider_match_snapshots" ADD CONSTRAINT "provider_match_snapshots_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "provider_matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
