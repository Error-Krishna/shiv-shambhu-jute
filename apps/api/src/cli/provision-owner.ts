import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../modules/audit/audit.service';
import { AuthService } from '../modules/auth/auth.service';
import { LoggingPasswordResetNotifier } from '../modules/auth/password-reset.notifier';
import { PasswordService } from '../modules/auth/password.service';

function parseArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index !== -1 && index + 1 < process.argv.length) {
    return process.argv[index + 1];
  }
  return undefined;
}

async function run(): Promise<void> {
  const email = parseArg('--email') ?? process.env.PROVISION_OWNER_EMAIL;
  const fullName = parseArg('--name') ?? process.env.PROVISION_OWNER_NAME;
  const businessName = parseArg('--business') ?? process.env.PROVISION_OWNER_BUSINESS;
  let password = process.env.PROVISION_OWNER_PASSWORD;

  if (!email || !fullName) {
    console.error(
      'Usage: pnpm --filter @jute/api owner:provision --email <email> --name "<Full Name>" [--business "<Business Name>"]',
    );
    process.exit(1);
  }

  if (!password) {
    const rl = createInterface({ input: stdin, output: stdout });
    password = await rl.question('Enter initial owner password (>= 12 chars, mixed complexity): ');
    rl.close();
  }

  const prisma = new PrismaService();
  await prisma.$connect();

  try {
    const auditService = new AuditService(prisma);
    const passwordService = new PasswordService();
    const notifier = new LoggingPasswordResetNotifier();
    const authService = new AuthService(prisma, passwordService, auditService, notifier);

    const profile = await authService.provisionOwnerInternal(
      { email, fullName, businessName, password },
      { requestId: 'cli-provision' },
    );

    console.log(`Owner provisioned successfully: ${profile.email} (${profile.id})`);
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Provisioning failed';
  console.error(`Error: ${message}`);
  process.exit(1);
});
