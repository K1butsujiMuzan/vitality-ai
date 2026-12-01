-- CreateEnum
CREATE TYPE "AnalysisTaskStatus" AS ENUM ('CREATED', 'SENT', 'PROCESSING', 'FAILED', 'SUCCESS');

-- CreateEnum
CREATE TYPE "AnalysisTaskTrack" AS ENUM ('HOUSING', 'SURVEILLANCE', 'DOCUMENTS');

-- CreateEnum
CREATE TYPE "AnalysisTaskType" AS ENUM ('IMAGE', 'TEXT', 'DOCUMENT');

-- CreateTable
CREATE TABLE "AnalysisTask" (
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

    CONSTRAINT "AnalysisTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AnalysisTask_status_createdAt_idx" ON "AnalysisTask"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AnalysisTask_status_leaseExpiresAt_idx" ON "AnalysisTask"("status", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "AnalysisTask_track_createdAt_idx" ON "AnalysisTask"("track", "createdAt");

-- CreateIndex
CREATE INDEX "AnalysisTask_createdById_idx" ON "AnalysisTask"("createdById");

-- AddForeignKey
ALTER TABLE "AnalysisTask" ADD CONSTRAINT "AnalysisTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
