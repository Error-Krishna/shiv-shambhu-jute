import { Module } from '@nestjs/common';
import { AccountAggregatorSandboxProvider } from './bank-connectivity.provider';
import { BankReconciliationController } from './bank-reconciliation.controller';
import { BankReconciliationService } from './bank-reconciliation.service';

@Module({
  controllers: [BankReconciliationController],
  providers: [BankReconciliationService, AccountAggregatorSandboxProvider],
  exports: [BankReconciliationService],
})
export class BankReconciliationModule {}
