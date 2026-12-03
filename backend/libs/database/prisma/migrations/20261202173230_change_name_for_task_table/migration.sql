/*
  Warnings:

  - You are about to drop the `AnalysisTask` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "AnalysisTask" DROP CONSTRAINT "AnalysisTask_createdById_fkey";

-- DropTable
DROP TABLE "AnalysisTask";

-- CreateTable
CREATE TABLE "analysisTask" (
    "id" TEXT NOT NULL,
    "track" "AnalysisTaskTrack" NOT NULL,
    "type" "AnalysisTaskType" NOT NULL,
    "status" "AnalysisTaskStatus" NOT NULL DEFAULT 'CREATED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "input" JSONB,
    "result" JSONB,
    "error" TEXT,
    "createdById" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "recoveryScheduledAt" TIMESTAMP(3),
    "fencingToken" INTEGER NOT NULL DEFAULT 0,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "analysisTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analysisTask_status_createdAt_idx" ON "analysisTask"("status", "createdAt");

-- CreateIndex
CREATE INDEX "analysisTask_status_leaseExpiresAt_idx" ON "analysisTask"("status", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "analysisTask_track_createdAt_idx" ON "analysisTask"("track", "createdAt");

-- CreateIndex
CREATE INDEX "analysisTask_createdById_idx" ON "analysisTask"("createdById");

-- AddForeignKey
ALTER TABLE "analysisTask" ADD CONSTRAINT "analysisTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
