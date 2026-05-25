import { Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { getRedisConnection } from './redis.config';

@Injectable()
export class RedisClientService {
  private readonly redis: Redis;

  constructor() {
    this.redis = new Redis({
      ...getRedisConnection(),
      lazyConnect: true,
    });
  }

  get client(): Redis {
    return this.redis;
  }

  async ping(): Promise<boolean> {
    try {
      const response = await this.redis.ping();
      return response === 'PONG';
    } catch {
      return false;
    }
  }
}
