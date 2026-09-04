import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

// Standard Next.js dev-mode singleton: hot reload re-executes this module
// on every edit, and without caching on globalThis each reload would open
// a fresh pool of Postgres connections until the dev server exhausts them.
// Same DATABASE_URL / PrismaPg driver adapter pattern as etl/load.ts and
// etl/compute-mpr.ts — one connection story across the whole stack.

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
