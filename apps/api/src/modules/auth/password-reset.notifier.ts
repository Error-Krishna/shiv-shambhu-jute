import { Injectable, Logger } from '@nestjs/common';

export interface PasswordResetPayload {
  accountId: string;
  email: string;
  rawToken: string;
  expiresAt: Date;
}

export interface PasswordResetNotifier {
  sendPasswordResetToken(payload: PasswordResetPayload): Promise<void>;
}

export const PASSWORD_RESET_NOTIFIER = Symbol('PASSWORD_RESET_NOTIFIER');

@Injectable()
export class LoggingPasswordResetNotifier implements PasswordResetNotifier {
  private readonly logger = new Logger(LoggingPasswordResetNotifier.name);

  sendPasswordResetToken(payload: PasswordResetPayload): Promise<void> {
    // Security invariant: NEVER log rawToken or sensitive credentials.
    // Production email delivery adapter plugs into this interface once SMTP/cloud mail is configured.
    this.logger.log({
      event: 'password_reset_token_issued',
      accountId: payload.accountId,
      expiresAt: payload.expiresAt.toISOString(),
    });
    return Promise.resolve();
  }
}
