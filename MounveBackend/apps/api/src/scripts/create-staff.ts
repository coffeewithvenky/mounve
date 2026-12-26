import crypto from 'node:crypto';
import { hash } from 'bcryptjs';
import { prisma } from '@mounve/db';
import { emailSchema } from '@mounve/shared';

// Usage: npm run staff:create -- person@example.com "Their Name"
const [emailArg = '', nameArg = ''] = process.argv.slice(2);
const name = nameArg.trim();
const parsed = emailSchema.safeParse(emailArg.trim().toLowerCase());
if (!parsed.success || !name) {
  console.error('Usage: npm run staff:create -- person@example.com "Their Name"');
  process.exit(1);
}
const email = parsed.data;

async function main() {
  if (await prisma.user.findUnique({ where: { email } })) {
    console.error(`${email} already has an account.`);
    process.exitCode = 1;
  } else {
    // Generated, so a password never ends up in shell history.
    const password = `${crypto.randomBytes(12).toString('base64url')}-aA1`;
    await prisma.user.create({
      data: { email, name, role: 'ADMIN', passwordHash: await hash(password, 12) },
    });
    console.log(`Admin created for ${email}\nPassword (shown once): ${password}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
