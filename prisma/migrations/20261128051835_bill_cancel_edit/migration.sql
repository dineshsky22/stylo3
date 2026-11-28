-- AlterTable
ALTER TABLE "Bill" ADD COLUMN     "cancelReason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledBy" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "editedBy" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "history" JSONB NOT NULL DEFAULT '[]';
