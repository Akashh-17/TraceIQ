-- AlterTable
ALTER TABLE "investigations" ADD COLUMN     "evidenceEventIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "toolCalls" JSONB;
