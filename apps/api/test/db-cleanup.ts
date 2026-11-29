import type { PrismaService } from '../src/database/prisma.service';

export async function resetTestDatabase(prisma: PrismaService): Promise<void> {
  await prisma.bankMatch.deleteMany({});
  await prisma.bankTransaction.deleteMany({});
  await prisma.bankStatementImport.deleteMany({});
  await prisma.bankSyncRun.deleteMany({});
  await prisma.bankConnection.deleteMany({});
  await prisma.bankAccount.deleteMany({});
  await prisma.expensePayment.deleteMany({});
  await prisma.expense.deleteMany({});
  await prisma.expenseCategory.deleteMany({});
  await prisma.paymentAllocation.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.purchaseLine.deleteMany({});
  await prisma.purchase.deleteMany({});
  await prisma.saleLine.deleteMany({});
  await prisma.sale.deleteMany({});
  await prisma.idempotencyRecord.deleteMany({});
  await prisma.invoiceSequence.deleteMany({});
  await prisma.taxRate.deleteMany({});
  await prisma.businessSettings.deleteMany({});
  await prisma.catalogItem.deleteMany({});
  await prisma.unit.deleteMany({});
  await prisma.party.deleteMany({});
  await prisma.auditEvent.deleteMany({});
  await prisma.passwordResetToken.deleteMany({});
  await prisma.authSession.deleteMany({});
  await prisma.ownerAccount.deleteMany({});
}
