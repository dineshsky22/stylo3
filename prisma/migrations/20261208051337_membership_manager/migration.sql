-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'MANAGER';

-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN     "membershipMonths" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "membershipPrice" DECIMAL(12,2) NOT NULL DEFAULT 5000,
ADD COLUMN     "membershipValue" DECIMAL(12,2) NOT NULL DEFAULT 6500;

-- CreateTable
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "cardNo" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "soldById" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "used" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "validUntil" TIMESTAMP(3),
    "payments" JSONB NOT NULL,
    "change" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelledBy" TEXT NOT NULL DEFAULT '',
    "cancelReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipTxn" (
    "id" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "billId" TEXT,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "balanceAfter" DECIMAL(12,2) NOT NULL,
    "by" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipOtp" (
    "id" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipOtp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Membership_cardNo_key" ON "Membership"("cardNo");

-- CreateIndex
CREATE INDEX "Membership_customerId_idx" ON "Membership"("customerId");

-- CreateIndex
CREATE INDEX "Membership_createdAt_idx" ON "Membership"("createdAt");

-- CreateIndex
CREATE INDEX "MembershipTxn_membershipId_createdAt_idx" ON "MembershipTxn"("membershipId", "createdAt");

-- CreateIndex
CREATE INDEX "MembershipTxn_billId_idx" ON "MembershipTxn"("billId");

-- CreateIndex
CREATE INDEX "MembershipOtp_membershipId_createdAt_idx" ON "MembershipOtp"("membershipId", "createdAt");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_soldById_fkey" FOREIGN KEY ("soldById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipTxn" ADD CONSTRAINT "MembershipTxn_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipTxn" ADD CONSTRAINT "MembershipTxn_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipOtp" ADD CONSTRAINT "MembershipOtp_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
