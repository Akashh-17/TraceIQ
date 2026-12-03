-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "IncidentResolution" AS ENUM ('CONFIRMED', 'FALSE_POSITIVE');

-- CreateEnum
CREATE TYPE "IncidentActivityType" AS ENUM ('OPENED', 'ALERT_ADDED', 'STATUS_CHANGED', 'ASSIGNED', 'NOTE');

-- AlterTable
ALTER TABLE "detections" ADD COLUMN     "incidentId" UUID;

-- CreateTable
CREATE TABLE "incidents" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "actor" TEXT NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" "IncidentResolution",
    "severity" "DetectionSeverity" NOT NULL,
    "assigneeId" UUID,
    "firstAlertAt" TIMESTAMP(3) NOT NULL,
    "lastAlertAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_activity" (
    "id" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "type" "IncidentActivityType" NOT NULL,
    "userId" UUID,
    "userEmail" TEXT,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_activity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "incidents_tenantId_status_lastAlertAt_idx" ON "incidents"("tenantId", "status", "lastAlertAt" DESC);

-- CreateIndex
CREATE INDEX "incidents_tenantId_actor_status_idx" ON "incidents"("tenantId", "actor", "status");

-- CreateIndex
CREATE UNIQUE INDEX "incidents_tenantId_number_key" ON "incidents"("tenantId", "number");

-- CreateIndex
CREATE INDEX "incident_activity_incidentId_createdAt_idx" ON "incident_activity"("incidentId", "createdAt");

-- CreateIndex
CREATE INDEX "detections_incidentId_idx" ON "detections"("incidentId");

-- AddForeignKey
ALTER TABLE "detections" ADD CONSTRAINT "detections_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_activity" ADD CONSTRAINT "incident_activity_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
