import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';
import { PausedChatsModule } from '../../src/modules/paused-chats/paused-chats.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { SharedModule } from '../../src/shared/shared.module';
import { SupabaseClientService } from '../../src/shared/supabase.client';
import { RedisClientService } from '../../src/shared/redis.client';
import { PausedChatsService } from '../../src/modules/paused-chats/paused-chats.service';

const TEST_JWT_SECRET = 'test-secret-for-e2e';
const TEST_USER_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const TEST_USER_EMAIL = 'test@example.com';
const TEST_CHAT_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

const buildValidToken = (): string =>
  jwt.sign({ sub: TEST_USER_ID, email: TEST_USER_EMAIL }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
  });

const buildMockSupabase = () => {
  const supabase = {
    client: {
      auth: { admin: { deleteUser: jest.fn().mockResolvedValue({ error: null }) } },
    },
  };
  Object.defineProperty(supabase, 'db', {
    get: () => ({ from: jest.fn() }),
  });
  return supabase;
};

describe('PausedChats (e2e)', () => {
  let app: INestApplication;
  let mockSupabase: ReturnType<typeof buildMockSupabase>;
  let mockPausedChatsService: jest.Mocked<
    Pick<PausedChatsService, 'listPausedChats' | 'reactivateChat' | 'countPausedChats'>
  >;

  beforeAll(() => {
    process.env.SUPABASE_JWT_SECRET = TEST_JWT_SECRET;
  });

  beforeEach(async () => {
    mockSupabase = buildMockSupabase();
    mockPausedChatsService = {
      listPausedChats: jest.fn().mockResolvedValue([]),
      reactivateChat: jest.fn().mockResolvedValue(undefined),
      countPausedChats: jest.fn().mockResolvedValue(0),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [SharedModule, AuthModule, PausedChatsModule],
    })
      .overrideProvider(SupabaseClientService)
      .useValue(mockSupabase)
      .overrideProvider(RedisClientService)
      .useValue({ client: {}, ping: async () => true })
      .overrideProvider(PausedChatsService)
      .useValue(mockPausedChatsService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /v1/paused-chats', () => {
    it('returns 401 when no Authorization header is provided', async () => {
      await supertest(app.getHttpServer()).get('/v1/paused-chats').expect(401);
    });

    it('returns 200 with empty chats array when authenticated', async () => {
      const response = await supertest(app.getHttpServer())
        .get('/v1/paused-chats')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toMatchObject({ chats: [] });
    });
  });

  describe('DELETE /v1/paused-chats/:id', () => {
    it('returns 200 with { reactivated: true } when chat exists and is deleted', async () => {
      mockPausedChatsService.reactivateChat.mockResolvedValueOnce(undefined);

      const response = await supertest(app.getHttpServer())
        .delete(`/v1/paused-chats/${TEST_CHAT_ID}`)
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toEqual({ reactivated: true });
    });

    it('returns 404 when chat does not exist', async () => {
      const { NotFoundException } = await import('@nestjs/common');
      mockPausedChatsService.reactivateChat.mockRejectedValueOnce(
        new NotFoundException('Paused chat not found'),
      );

      await supertest(app.getHttpServer())
        .delete(`/v1/paused-chats/${TEST_CHAT_ID}`)
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(404);
    });
  });
});
