-- CreateEnum
CREATE TYPE "ItemGender" AS ENUM ('MEN', 'WOMEN', 'UNISEX');

-- DropIndex
DROP INDEX "Item_type_name_key";

-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "gender" "ItemGender" NOT NULL DEFAULT 'UNISEX',
ADD COLUMN     "priceMax" DECIMAL(12,2);

-- CreateIndex
CREATE INDEX "Item_type_gender_category_idx" ON "Item"("type", "gender", "category");
