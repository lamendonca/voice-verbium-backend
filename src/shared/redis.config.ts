export interface RedisConnectionOptions {
  host: string;
  port: number;
  password?: string;
  tls?: Record<string, unknown>;
}

export function getRedisConnection(): RedisConnectionOptions {
  const url = process.env.REDIS_URL;

  if (url) {
    // Guard: strip accidental "REDIS_URL=" prefix if user pasted it in .env value
    const rawUrl = url.replace(/^REDIS_URL=/i, '').trim();
    try {
      const parsed = new URL(rawUrl);
      const opts: RedisConnectionOptions = {
        host: parsed.hostname || 'localhost',
        port: parsed.port ? parseInt(parsed.port, 10) : 6379,
      };
      if (parsed.username || parsed.password) {
        opts.password = parsed.password || '';
      }
      if (parsed.protocol === 'rediss:') {
        opts.tls = {};
      }
      return opts;
    } catch {
      // Fallback: regex parsing handles base64 special chars (+, /, =) that break new URL()
      const match = rawUrl.match(/^rediss?:\/\/(?:[^:@]*:)?([^@]*)@([^:]+):(\d+)/);
      if (match) {
        const [, password, host, port] = match;
        const opts: RedisConnectionOptions = {
          host,
          port: parseInt(port, 10),
          password,
        };
        if (rawUrl.startsWith('rediss://')) {
          opts.tls = {};
        }
        return opts;
      }
      throw new Error(`Invalid REDIS_URL format: ${rawUrl}`);
    }
  }

  return {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
  };
}
