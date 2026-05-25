export interface BillingStatusSubscriptionPlanDto {
  code: string;
  name: string;
  monthly_minutes: number;
}

export interface BillingStatusSubscriptionDto {
  status: string;
  plan: BillingStatusSubscriptionPlanDto;
  current_period_end: string;
  minutes_used_this_period: number;
  minutes_remaining_this_period: number;
}

export interface BillingStatusExtraCreditPackageDto {
  id: string;
  package_code: string;
  minutes_remaining: number;
  expires_at: string;
}

export interface BillingStatusExtraCreditsDto {
  total_remaining_minutes: number;
  packages: BillingStatusExtraCreditPackageDto[];
}

export interface BillingStatusDto {
  subscription: BillingStatusSubscriptionDto | null;
  extra_credits: BillingStatusExtraCreditsDto;
}

export interface AsaasPaymentResponseDto {
  id: string;
  value: number;
  due_date: string;
  pix_qr_code?: string;
  pix_copy_paste?: string;
  invoice_url: string;
  bank_slip_url?: string;
}

export interface SubscribeResponseDto {
  subscription_id: string;
  asaas_payment: AsaasPaymentResponseDto;
}

export interface PurchaseCreditsResponseDto {
  credit_id: string;
  asaas_payment: AsaasPaymentResponseDto;
}
