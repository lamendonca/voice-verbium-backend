import { Injectable } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';

@Injectable()
export class OpenAiClient {
  private readonly http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      baseURL: 'https://api.openai.com/v1',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ''}` },
      timeout: 60000,
    });
  }

  async transcribe(audioBuffer: Buffer, language = 'pt'): Promise<string> {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(audioBuffer)], { type: 'audio/ogg' });
    formData.append('file', blob, 'audio.ogg');
    formData.append('model', 'whisper-1');
    formData.append('language', language);
    formData.append('response_format', 'json');

    const response = await this.http.post<unknown>('/audio/transcriptions', formData);
    const data = response.data as Record<string, unknown>;
    if (typeof data['text'] !== 'string') {
      throw new Error('OpenAiClient.transcribe: text not found in response');
    }
    return data['text'];
  }
}
