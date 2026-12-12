/**
 * Idempotent seed:
 *  1) 31 ta ruxsatni upsert qiladi (docs/sprint-1.md);
 *  2) SEED_COMPANY_NAME, SEED_OWNER_PHONE, SEED_OWNER_PASSWORD berilgan bo'lsa — kompaniya,
 *     "Egasi" tizim roli (hamma ruxsat) va egasi foydalanuvchini yaratadi.
 * Telefon yoki parol kodga yozilmaydi — faqat muhit o'zgaruvchilaridan.
 */
import { existsSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { OWNER_ROLE_NAME, PERMISSIONS } from '../src/auth/permissions';
import { maskPhone } from '../src/auth/sms-sender';
import { PASSWORD_MIN, PHONE_PATTERN } from '../src/common/validation/validation';

type Db = Pick<PrismaClient, '$transaction' | 'permission'>;

export async function seedPermissions(prisma: Db): Promise<void> {
  await prisma.$transaction(
    PERMISSIONS.map((p) =>
      prisma.permission.upsert({
        where: { code: p.code },
        update: { groupName: p.groupName, description: p.description },
        create: { code: p.code, groupName: p.groupName, description: p.description },
      }),
    ),
  );
}

async function seedOwner(prisma: PrismaClient): Promise<void> {
  const companyName = process.env.SEED_COMPANY_NAME?.trim();
  const phone = process.env.SEED_OWNER_PHONE?.trim();
  const password = process.env.SEED_OWNER_PASSWORD;
  if (!companyName || !phone || !password) {
    console.log(
      'SEED_COMPANY_NAME / SEED_OWNER_PHONE / SEED_OWNER_PASSWORD not set — owner skipped',
    );
    return;
  }
  if (!PHONE_PATTERN.test(phone)) throw new Error('SEED_OWNER_PHONE must look like +998901234567');
  if (password.length < PASSWORD_MIN) {
    throw new Error(`SEED_OWNER_PASSWORD must be at least ${PASSWORD_MIN} characters`);
  }
  const fullName = process.env.SEED_OWNER_NAME?.trim() || 'Egasi';
  const rounds = Number(process.env.BCRYPT_ROUNDS ?? 12);

  await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { phone } });
    const companyId =
      existing?.companyId ?? (await tx.company.create({ data: { name: companyName } })).id;

    const role = await tx.role.upsert({
      where: { companyId_name: { companyId, name: OWNER_ROLE_NAME } },
      update: { isSystem: true },
      create: { companyId, name: OWNER_ROLE_NAME, isSystem: true },
    });
    await tx.rolePermission.createMany({
      data: PERMISSIONS.map((p) => ({ roleId: role.id, companyId, permissionCode: p.code })),
      skipDuplicates: true,
    });

    // Mavjud foydalanuvchining paroli qayta yozilmaydi.
    const user =
      existing ??
      (await tx.user.create({
        data: { companyId, phone, fullName, passwordHash: await bcrypt.hash(password, rounds) },
      }));
    await tx.userRole.createMany({
      data: [{ userId: user.id, companyId, roleId: role.id }],
      skipDuplicates: true,
    });
    console.log(
      existing
        ? `Owner ${maskPhone(phone)} already exists — role "${OWNER_ROLE_NAME}" ensured`
        : `Created company, role "${OWNER_ROLE_NAME}" and owner ${maskPhone(phone)}`,
    );
  });
}

async function main(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const prisma = new PrismaClient();
  try {
    await seedPermissions(prisma);
    console.log(`Permissions upserted: ${PERMISSIONS.length}`);
    await seedOwner(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
