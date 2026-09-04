/*
  Warnings:

  - You are about to drop the column `teamCount` on the `network_stats` table. All the data in the column will be lost.
  - Added the required column `teammateCount` to the `network_stats` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "network_stats" DROP COLUMN "teamCount",
ADD COLUMN     "teammateCount" INTEGER NOT NULL;
