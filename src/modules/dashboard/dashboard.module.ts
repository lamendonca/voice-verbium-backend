import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [BillingModule, WhatsappModule],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
