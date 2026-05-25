import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { AsaasClient } from './asaas.client';

@Module({
  providers: [AsaasClient, BillingService],
  controllers: [BillingController],
  exports: [BillingService],
})
export class BillingModule {}
