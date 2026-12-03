-- CreateEnum
CREATE TYPE "InvestigationStatus" AS ENUM ('RUNNING', 'COMPLETE', 'FAILED');

-- AlterTable
ALTER TABLE "investigations" ADD COLUMN     "claims" JSONB,
ADD COLUMN     "durationMs" INTEGER,
ADD COLUMN     "error" TEXT,
ADD COLUMN     "incidentId" UUID,
ADD COLUMN     "plan" JSONB,
ADD COLUMN     "requestedById" UUID,
ADD COLUMN     "status" "InvestigationStatus" NOT NULL DEFAULT 'COMPLETE',
ADD COLUMN     "steps" JSONB,
ADD COLUMN     "threadId" UUID,
ADD COLUMN     "verification" JSONB;

-- CreateIndex
CREATE INDEX "investigations_tenantId_incidentId_createdAt_idx" ON "investigations"("tenantId", "incidentId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "investigations_tenantId_threadId_createdAt_idx" ON "investigations"("tenantId", "threadId", "createdAt");

-- AddForeignKey
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
