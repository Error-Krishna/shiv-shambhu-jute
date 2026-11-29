import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoggingPasswordResetNotifier, PASSWORD_RESET_NOTIFIER } from './password-reset.notifier';
import { PasswordService } from './password.service';

@Module({
  controllers: [AuthController],
  providers: [
    PasswordService,
    AuthService,
    {
      provide: PASSWORD_RESET_NOTIFIER,
      useClass: LoggingPasswordResetNotifier,
    },
  ],
  exports: [AuthService, PasswordService],
})
export class AuthModule {}
