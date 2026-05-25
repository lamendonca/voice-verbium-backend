import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';
import { DashboardModule } from '../../src/modules/dashboard/dashboard.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { SharedModule } from '../../src/shared/shared.module';
import { SupabaseClientService } from '../../src/shared/supabase.client';
import { RedisClientService } from '../../src/shared/redis.client';
import { DashboardService } from '../../src/modules/dashboard/dashboard.service';
import type { DashboardSummary } from '../../src/modules/dashboard/dashboard.service';
import { AsaasClient } from '../../src/modules/billing/asaas.client';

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

const mockSummary: DashboardSummary = {
  user: {
    email: TEST_USER_EMAIL,
    full_name: 'Test User',
  },
  billing: {
    subscription_status: 'active',
    plan_code: 'pessoal',
    minutes_used_this_period: 87,
    minutes_total_this_period: 300,
    extra_credits_remaining: 150,
    current_period_end: '2026-06-23T14:30:00-03:00',
  },
  whatsapp: {
    status: 'connected',
    phone_number: '+5562999999999',
  },
  usage_last_7_days: [
    { date: '2026-05-17', minutes: 12 },
    { date: '2026-05-18', minutes: 8 },
    { date: '2026-05-19', minutes: 0 },
    { date: '2026-05-20', minutes: 0 },
    { date: '2026-05-21', minutes: 0 },
    { date: '2026-05-22', minutes: 0 },
    { date: '2026-05-23', minutes: 0 },
  ],
  paused_chats_count: 3,
};

describe('Dashboard (e2e)', () => {
  let app: INestApplication;
  let mockSupabase: ReturnType<typeof buildMockSupabase>;
  let mockDashboardService: jest.Mocked<Pick<DashboardService, 'getSummary'>>;

  beforeAll(() => {
    process.env.SUPABASE_JWT_SECRET = TEST_JWT_SECRET;
  });

  beforeEach(async () => {
    mockSupabase = buildMockSupabase();
    mockDashboardService = {
      getSummary: jest.fn().mockResolvedValue(mockSummary),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [SharedModule, AuthModule, DashboardModule],
    })
      .overrideProvider(SupabaseClientService)
      .useValue(mockSupabase)
      .overrideProvider(RedisClientService)
      .useValue({ client: {}, ping: async () => true })
      .overrideProvider(AsaasClient)
      .useValue({})
      .overrideProvider(DashboardService)
      .useValue(mockDashboardService)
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

  describe('GET /v1/dashboard/summary', () => {
    it('returns 401 when no Authorization header is provided', async () => {
      await supertest(app.getHttpServer()).get('/v1/dashboard/summary').expect(401);
    });

    it('returns 200 with full dashboard summary structure when authenticated', async () => {
      const response = await supertest(app.getHttpServer())
        .get('/v1/dashboard/summary')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toMatchObject({
        user: {
          email: expect.any(String),
          full_name: expect.any(String),
        },
        billing: {
          subscription_status: expect.any(String),
          plan_code: expect.any(String),
          minutes_used_this_period: expect.any(Number),
          minutes_total_this_period: expect.any(Number),
          extra_credits_remaining: expect.any(Number),
          current_period_end: expect.any(String),
        },
        whatsapp: {
          status: expect.any(String),
          phone_number: expect.any(String),
        },
        usage_last_7_days: expect.arrayContaining([
          expect.objectContaining({ date: expect.any(String), minutes: expect.any(Number) }),
        ]),
        paused_chats_count: expect.any(Number),
      });

      expect(response.body.usage_last_7_days).toHaveLength(7);
      expect(mockDashboardService.getSummary).toHaveBeenCalledWith(TEST_USER_ID);
    });
  });
});
