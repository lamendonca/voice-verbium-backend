import { Injectable } from '@nestjs/common';
import axios, { AxiosInstance, isAxiosError } from 'axios';

@Injectable()
export class EvolutionClient {
  private readonly http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      baseURL: process.env.EVOLUTION_API_URL,
      headers: { apikey: process.env.EVOLUTION_API_KEY },
      timeout: 10000,
    });
  }

  async createInstance(instanceName: string, webhookUrl: string): Promise<void> {
    try {
      await this.http.post('/instance/create', {
        instanceName,
        integration: 'WHATSAPP-BAILEYS',
        qrcode: true,
        webhook: {
          enabled: true,
          url: webhookUrl,
          events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
        },
      });
    } catch (err: unknown) {
      if (isAxiosError(err)) {
        throw new Error(
          `EvolutionClient.createInstance failed [${err.response?.status ?? 'network'}]: ${err.message}`,
        );
      }
      throw err;
    }
  }

  async getQrCode(instanceName: string): Promise<string> {
    try {
      const response = await this.http.get<unknown>(`/instance/qrcode/${instanceName}`, {
        params: { image: true },
      });

      const data = response.data as Record<string, unknown>;

      if (typeof data['base64'] === 'string') {
        return data['base64'];
      }

      const qrcode = data['qrcode'] as Record<string, unknown> | undefined;
      if (qrcode && typeof qrcode['base64'] === 'string') {
        return qrcode['base64'];
      }

      throw new Error('EvolutionClient.getQrCode: base64 not found in response');
    } catch (err: unknown) {
      if (isAxiosError(err)) {
        throw new Error(
          `EvolutionClient.getQrCode failed [${err.response?.status ?? 'network'}]: ${err.message}`,
        );
      }
      throw err;
    }
  }

  async getConnectionStatus(instanceName: string): Promise<string> {
    try {
      const response = await this.http.get<unknown>(`/instance/connectionState/${instanceName}`);
      const data = response.data as Record<string, unknown>;
      const instance = data['instance'] as Record<string, unknown> | undefined;
      if (!instance || typeof instance['state'] !== 'string') {
        throw new Error('EvolutionClient.getConnectionStatus: state not found in response');
      }
      return instance['state'];
    } catch (err: unknown) {
      if (isAxiosError(err)) {
        throw new Error(
          `EvolutionClient.getConnectionStatus failed [${err.response?.status ?? 'network'}]: ${err.message}`,
        );
      }
      throw err;
    }
  }

  async deleteInstance(instanceName: string): Promise<void> {
    try {
      await this.http.delete(`/instance/delete/${instanceName}`);
    } catch (err: unknown) {
      if (isAxiosError(err)) {
        throw new Error(
          `EvolutionClient.deleteInstance failed [${err.response?.status ?? 'network'}]: ${err.message}`,
        );
      }
      throw err;
    }
  }

  async sendMessage(
    instanceName: string,
    jid: string,
    text: string,
    quotedMessageId?: string,
  ): Promise<void> {
    try {
      const body: Record<string, unknown> = { number: jid, text };
      if (quotedMessageId !== undefined) {
        body['options'] = { quotedMessageId };
      }
      await this.http.post(`/message/sendText/${instanceName}`, body);
    } catch (err: unknown) {
      if (isAxiosError(err)) {
        throw new Error(
          `EvolutionClient.sendMessage failed [${err.response?.status ?? 'network'}]: ${err.message}`,
        );
      }
      throw err;
    }
  }

  async downloadMedia(instanceName: string, messageId: string): Promise<Buffer> {
    try {
      const response = await this.http.post<ArrayBuffer>(
        `/message/downloadMediaMessage/${instanceName}`,
        { message: { key: { id: messageId } } },
        { responseType: 'arraybuffer' },
      );
      return Buffer.from(response.data);
    } catch (err: unknown) {
      if (isAxiosError(err)) {
        throw new Error(
          `EvolutionClient.downloadMedia failed [${err.response?.status ?? 'network'}]: ${err.message}`,
        );
      }
      throw err;
    }
  }
}
