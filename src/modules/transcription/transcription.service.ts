import { Injectable } from '@nestjs/common';
import { GroqClient, GroqRateLimitError } from './groq.client';
import { OpenAiClient } from './openai.client';

@Injectable()
export class TranscriptionService {
  constructor(
    private readonly groqClient: GroqClient,
    private readonly openAiClient: OpenAiClient,
  ) {}

  async transcribeWithFallback(
    audioBuffer: Buffer,
  ): Promise<{ text: string; provider: 'groq' | 'openai' }> {
    try {
      const text = await this.groqClient.transcribe(audioBuffer);
      return { text, provider: 'groq' };
    } catch (err: unknown) {
      if (!(err instanceof GroqRateLimitError)) {
        throw err;
      }
    }

    const text = await this.openAiClient.transcribe(audioBuffer);
    return { text, provider: 'openai' };
  }
}
