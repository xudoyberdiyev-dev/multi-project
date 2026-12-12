import { PrismaClient } from '@prisma/client';
import { seedPermissions } from '../prisma/seed';

/** Har test faylidan oldin: barcha jadvallar tozalanadi, ruxsatlar qayta yoziladi. */
beforeAll(async () => {
  const prisma = new PrismaClient();
  try {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length) {
      const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
    }
    await seedPermissions(prisma);
  } finally {
    await prisma.$disconnect();
  }
});
