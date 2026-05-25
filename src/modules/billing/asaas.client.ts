import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import axios, { AxiosInstance, AxiosError } from 'axios';

export type AsaasBillingType = 'PIX' | 'CREDIT_CARD' | 'BOLETO';

export interface AsaasCustomerCreateInput {
  name: string;
  email: string;
  cpfCnpj?: string;
}

export interface AsaasCustomer {
  id: string;
}

export interface AsaasSubscriptionCreateInput {
  customer: string;
  billingType: AsaasBillingType;
  value: number;
  nextDueDate: string;
  description: string;
  externalReference?: string;
}

export interface AsaasSubscription {
  id: string;
  invoiceUrl: string;
  bankSlipUrl?: string;
}

export interface AsaasPaymentCreateInput {
  customer: string;
  billingType: AsaasBillingType;
  value: number;
  dueDate: string;
  description: string;
  externalReference?: string;
}

export interface AsaasPayment {
  id: string;
  value: number;
  dueDate: string;
  invoiceUrl: string;
  bankSlipUrl?: string;
  pixQrCodeImage?: string;
  pixCopiaECola?: string;
}

export interface AsaasPaymentStatus {
  id: string;
  status: string;
  value: number;
}

interface AsaasListResponse<T> {
  data?: T[];
  totalCount?: number;
}

@Injectable()
export class AsaasClient {
  private readonly logger = new Logger(AsaasClient.name);
  private readonly http: AxiosInstance;

  constructor() {
    const apiKey = process.env.ASAAS_API_KEY;
    const baseURL = process.env.ASAAS_BASE_URL;

    if (!apiKey || !baseURL) {
      throw new Error('ASAAS_API_KEY and ASAAS_BASE_URL must be set');
    }

    this.http = axios.create({
      baseURL,
      timeout: 15000,
      headers: {
        access_token: apiKey,
        'Content-Type': 'application/json',
      },
    });
  }

  static mapBillingType(method: 'pix' | 'credit_card' | 'boleto'): AsaasBillingType {
    switch (method) {
      case 'pix':
        return 'PIX';
      case 'credit_card':
        return 'CREDIT_CARD';
      case 'boleto':
        return 'BOLETO';
    }
  }

  async createCustomer(data: AsaasCustomerCreateInput): Promise<AsaasCustomer> {
    try {
      const response = await this.http.post<AsaasCustomer>('/customers', data);
      return { id: response.data.id };
    } catch (err) {
      this.logAndThrow('createCustomer', err);
    }
  }

  async createSubscription(data: AsaasSubscriptionCreateInput): Promise<AsaasSubscription> {
    try {
      const response = await this.http.post<AsaasSubscription>('/subscriptions', data);
      return {
        id: response.data.id,
        invoiceUrl: response.data.invoiceUrl,
        bankSlipUrl: response.data.bankSlipUrl,
      };
    } catch (err) {
      this.logAndThrow('createSubscription', err);
    }
  }

  async createPayment(data: AsaasPaymentCreateInput): Promise<AsaasPayment> {
    try {
      const response = await this.http.post<AsaasPayment>('/payments', data);
      const payment: AsaasPayment = {
        id: response.data.id,
        value: response.data.value,
        dueDate: response.data.dueDate,
        invoiceUrl: response.data.invoiceUrl,
        bankSlipUrl: response.data.bankSlipUrl,
      };

      if (data.billingType === 'PIX') {
        const pixInfo = await this.fetchPixQrCode(payment.id);
        if (pixInfo) {
          payment.pixQrCodeImage = pixInfo.encodedImage;
          payment.pixCopiaECola = pixInfo.payload;
        }
      }

      return payment;
    } catch (err) {
      this.logAndThrow('createPayment', err);
    }
  }

  async cancelSubscription(subscriptionId: string): Promise<void> {
    try {
      await this.http.delete(`/subscriptions/${subscriptionId}`);
    } catch (err) {
      this.logAndThrow('cancelSubscription', err);
    }
  }

  async getPayment(paymentId: string): Promise<AsaasPaymentStatus> {
    try {
      const response = await this.http.get<AsaasPaymentStatus>(`/payments/${paymentId}`);
      return {
        id: response.data.id,
        status: response.data.status,
        value: response.data.value,
      };
    } catch (err) {
      this.logAndThrow('getPayment', err);
    }
  }

  async getPaymentDetails(paymentId: string): Promise<AsaasPayment> {
    try {
      const response = await this.http.get<AsaasPayment>(`/payments/${paymentId}`);
      const payment: AsaasPayment = {
        id: response.data.id,
        value: response.data.value,
        dueDate: response.data.dueDate,
        invoiceUrl: response.data.invoiceUrl,
        bankSlipUrl: response.data.bankSlipUrl,
      };

      const pixInfo = await this.fetchPixQrCode(payment.id);
      if (pixInfo) {
        payment.pixQrCodeImage = pixInfo.encodedImage;
        payment.pixCopiaECola = pixInfo.payload;
      }

      return payment;
    } catch (err) {
      this.logAndThrow('getPaymentDetails', err);
    }
  }

  async getFirstSubscriptionPayment(subscriptionId: string): Promise<AsaasPayment | null> {
    try {
      const response = await this.http.get<AsaasListResponse<AsaasPayment>>(
        `/subscriptions/${subscriptionId}/payments`,
      );
      const first = response.data.data?.[0];
      if (!first) {
        return null;
      }
      return this.getPaymentDetails(first.id);
    } catch (err) {
      this.logAndThrow('getFirstSubscriptionPayment', err);
    }
  }

  private async fetchPixQrCode(
    paymentId: string,
  ): Promise<{ encodedImage: string; payload: string } | null> {
    try {
      const response = await this.http.get<{
        encodedImage: string;
        payload: string;
      }>(`/payments/${paymentId}/pixQrCode`);
      return {
        encodedImage: response.data.encodedImage,
        payload: response.data.payload,
      };
    } catch (err) {
      this.logger.warn(
        { op: 'fetchPixQrCode', paymentId, status: this.errStatus(err) },
        'Failed to fetch PIX QR code',
      );
      return null;
    }
  }

  private logAndThrow(op: string, err: unknown): never {
    const status = this.errStatus(err);
    this.logger.error({ op, status }, 'Asaas request failed');
    throw new InternalServerErrorException('Payment gateway error');
  }

  private errStatus(err: unknown): number | string {
    if (err instanceof AxiosError) {
      return err.response?.status ?? err.code ?? 'unknown';
    }
    return 'unknown';
  }
}
