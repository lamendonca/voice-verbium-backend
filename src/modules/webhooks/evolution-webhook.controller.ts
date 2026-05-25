import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import { RedisClientService } from '../../shared/redis.client';
import { QUEUE_TRANSCRIPTION, QUEUE_WELCOME_MESSAGE } from '../../shared/queue.constants';

interface AudioMessage {
  url?: string;
  mimetype?: string;
  seconds?: number;
}

interface MessageKey {
  id: string;
  remoteJid: string;
  fromMe: boolean;
}

interface EvolutionMessage {
  key: MessageKey;
  messageType: string;
  message?: {
    audioMessage?: AudioMessage;
    conversation?: string;
  };
}

interface ConnectionUpdateData {
  state: string;
  statusReason?: string;
  phoneNumber?: string;
}

interface MessagesUpsertData {
  messages: EvolutionMessage[];
}

interface EvolutionEventBody {
  event: string;
  instance: string;
  data: unknown;
}

@Controller('webhooks')
export class EvolutionWebhookController {
  private readonly transcriptionQueue: Queue;
  private readonly welcomeQueue: Queue;

  constructor(private readonly redis: RedisClientService) {
    this.transcriptionQueue = new Queue(QUEUE_TRANSCRIPTION, {
      connection: redis.client,
    });
    this.welcomeQueue = new Queue(QUEUE_WELCOME_MESSAGE, {
      connection: redis.client,
    });
  }

  @Post('evolution')
  @HttpCode(HttpStatus.OK)
  async handleEvolution(
    @Headers('apikey') apiKey: string,
    @Body() body: EvolutionEventBody,
  ): Promise<{ received: boolean }> {
    const secret = process.env.EVOLUTION_WEBHOOK_SECRET;

    if (!secret || apiKey !== secret) {
      throw new UnauthorizedException('Invalid webhook secret');
    }

    const { event, instance: instanceName, data } = body;

    if (event === 'CONNECTION_UPDATE') {
      const update = data as ConnectionUpdateData;
      await this.welcomeQueue.add('connection-update', {
        instanceName,
        state: update.state,
        phoneNumber: update.phoneNumber,
      });
    } else if (event === 'MESSAGES_UPSERT') {
      const upsert = data as MessagesUpsertData;

      if (!Array.isArray(upsert.messages) || upsert.messages.length === 0) {
        return { received: true };
      }

      for (const msg of upsert.messages) {
        if (msg.key.fromMe === true) continue;
        if (msg.key.remoteJid.endsWith('@g.us')) continue;

        const isAudio = msg.messageType === 'audioMessage';
        const text = msg.message?.conversation ?? '';
        const isCommand = text.startsWith('/');

        if (!isAudio && !isCommand) continue;

        await this.transcriptionQueue.add('transcribe', {
          instanceName,
          messageId: msg.key.id,
          remoteJid: msg.key.remoteJid,
          isAudio,
          text: isAudio ? undefined : text,
          audioDurationSeconds: msg.message?.audioMessage?.seconds ?? 0,
          mediaUrl: msg.message?.audioMessage?.url,
        });
      }
    }

    return { received: true };
  }
}
