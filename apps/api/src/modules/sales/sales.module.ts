import { Module } from '@nestjs/common';
import { PartiesModule } from '../parties/parties.module';
import { SettingsModule } from '../settings/settings.module';
import { InvoicePdfService } from './invoice-pdf.service';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  imports: [SettingsModule, PartiesModule],
  controllers: [SalesController],
  providers: [SalesService, InvoicePdfService],
  exports: [SalesService],
})
export class SalesModule {}
