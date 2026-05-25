import { Injectable } from '@nestjs/common';
import axios, { AxiosInstance, isAxiosError } from 'axios';

export class GroqRateLimitError extends Error {
  constructor(message = 'Groq API rate limit exceeded') {
    super(message);
    this.name = 'GroqRateLimitError';
  }
}

@Injectable()
export class GroqClient {
  private readonly http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      baseURL: 'https://api.groq.com/openai/v1',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY ?? ''}` },
      timeout: 30000,
    });
  }

  async transcribe(audioBuffer: Buffer, language = 'pt'): Promise<string> {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(audioBuffer)], { type: 'audio/ogg' });
    formData.append('file', blob, 'audio.ogg');
    formData.append('model', 'whisper-large-v3-turbo');
    formData.append('language', language);
    formData.append('response_format', 'json');

    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const response = await this.http.post<unknown>('/audio/transcriptions', formData);
        const data = response.data as Record<string, unknown>;
        if (typeof data['text'] !== 'string') {
          throw new Error('GroqClient.transcribe: text not found in response');
        }
        return data['text'];
      } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 429) {
          throw new GroqRateLimitError();
        }
        if (isAxiosError(err) && err.response && err.response.status >= 500 && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
          continue;
        }
        throw err;
      }
    }

    throw new Error('GroqClient.transcribe: exhausted retries without resolution');
  }
}
