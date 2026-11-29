import { Injectable } from '@nestjs/common';
import type { BankTxDirection } from '@jute/contracts';
import { randomUUID } from 'node:crypto';
import { getTodayIstDateString } from '../../common/finance/payment-status';

export interface ProviderFetchedTransaction {
  providerTxId: string;
  transactionDate: string;
  description: string;
  referenceNo: string | null;
  direction: BankTxDirection;
  amount: string;
}

export interface BankConnectivityProvider {
  readonly providerCode: string;
  isLiveConfigured(): boolean;
  createConsentHandle(bankAccountId: string): {
    consentHandle: string;
    liveMode: boolean;
  };
  fetchTransactions(input: {
    consentHandle: string;
    bankName: string;
    maskedAccountNumber: string;
  }): Promise<{
    liveMode: boolean;
    transactions: ProviderFetchedTransaction[];
  }>;
}

@Injectable()
export class AccountAggregatorSandboxProvider implements BankConnectivityProvider {
  readonly providerCode = 'AA_SANDBOX';

  isLiveConfigured(): boolean {
    return Boolean(
      process.env.AA_LIVE_CLIENT_ID?.trim() && process.env.AA_LIVE_API_BASE_URL?.trim(),
    );
  }

  createConsentHandle(bankAccountId: string): {
    consentHandle: string;
    liveMode: boolean;
  } {
    const suffix = bankAccountId.slice(0, 8);
    return {
      consentHandle: `aa-sandbox-${suffix}-${randomUUID().slice(0, 8)}`,
      liveMode: false,
    };
  }

  fetchTransactions(input: {
    consentHandle: string;
    bankName: string;
    maskedAccountNumber: string;
  }): Promise<{
    liveMode: boolean;
    transactions: ProviderFetchedTransaction[];
  }> {
    const today = getTodayIstDateString();
    const baseKey = input.consentHandle.slice(0, 20);
    return Promise.resolve({
      liveMode: false,
      transactions: [
        {
          providerTxId: `${baseKey}-TX-001`,
          transactionDate: today,
          description: `AA SANDBOX NEFT RECEIPT (${input.bankName} ${input.maskedAccountNumber})`,
          referenceNo: 'AA-SANDBOX-NEFT-01',
          direction: 'CREDIT',
          amount: '12500.00',
        },
        {
          providerTxId: `${baseKey}-TX-002`,
          transactionDate: today,
          description: `AA SANDBOX BANK SERVICE CHARGE (${input.maskedAccountNumber})`,
          referenceNo: 'AA-SANDBOX-CHG-02',
          direction: 'DEBIT',
          amount: '118.00',
        },
      ],
    });
  }
}
