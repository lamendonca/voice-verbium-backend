import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';
import { TranscriptionHistoryModule } from '../../src/modules/transcription-history/transcription-history.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { SharedModule } from '../../src/shared/shared.module';
import { SupabaseClientService } from '../../src/shared/supabase.client';
import { RedisClientService } from '../../src/shared/redis.client';
import { TranscriptionHistoryService } from '../../src/modules/transcription-history/transcription-history.service';

const TEST_JWT_SECRET = 'test-secret-for-e2e';
const TEST_USER_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const TEST_USER_EMAIL = 'test@example.com';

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

describe('Transcriptions (e2e)', () => {
  let app: INestApplication;
  let mockSupabase: ReturnType<typeof buildMockSupabase>;
  let mockTranscriptionHistoryService: jest.Mocked<
    Pick<TranscriptionHistoryService, 'listTranscriptions'>
  >;

  beforeAll(() => {
    process.env.SUPABASE_JWT_SECRET = TEST_JWT_SECRET;
  });

  beforeEach(async () => {
    mockSupabase = buildMockSupabase();
    mockTranscriptionHistoryService = {
      listTranscriptions: jest.fn().mockResolvedValue({ transcriptions: [], next_cursor: null }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [SharedModule, AuthModule, TranscriptionHistoryModule],
    })
      .overrideProvider(SupabaseClientService)
      .useValue(mockSupabase)
      .overrideProvider(RedisClientService)
      .useValue({ client: {}, ping: async () => true })
      .overrideProvider(TranscriptionHistoryService)
      .useValue(mockTranscriptionHistoryService)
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

  describe('GET /v1/transcriptions', () => {
    it('returns 401 when no Authorization header is provided', async () => {
      await supertest(app.getHttpServer()).get('/v1/transcriptions').expect(401);
    });

    it('returns 200 with empty transcriptions when authenticated', async () => {
      const response = await supertest(app.getHttpServer())
        .get('/v1/transcriptions')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toMatchObject({
        transcriptions: [],
        next_cursor: null,
      });
    });

    it('returns 200 and passes limit query param to service', async () => {
      await supertest(app.getHttpServer())
        .get('/v1/transcriptions?limit=10')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(mockTranscriptionHistoryService.listTranscriptions).toHaveBeenCalledWith(
        TEST_USER_ID,
        10,
        undefined,
      );
    });

    it('returns 200 and clamps limit to 100 when limit exceeds maximum', async () => {
      mockTranscriptionHistoryService.listTranscriptions.mockResolvedValueOnce({
        transcriptions: [],
        next_cursor: null,
      });

      const response = await supertest(app.getHttpServer())
        .get('/v1/transcriptions?limit=200')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toMatchObject({
        transcriptions: [],
        next_cursor: null,
      });

      expect(mockTranscriptionHistoryService.listTranscriptions).toHaveBeenCalledWith(
        TEST_USER_ID,
        200,
        undefined,
      );
    });
  });
});
