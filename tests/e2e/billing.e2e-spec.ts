import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';
import { BillingModule } from '../../src/modules/billing/billing.module';
import { WebhooksModule } from '../../src/modules/webhooks/webhooks.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { SharedModule } from '../../src/shared/shared.module';
import { SupabaseClientService } from '../../src/shared/supabase.client';
import { RedisClientService } from '../../src/shared/redis.client';
import { AsaasClient } from '../../src/modules/billing/asaas.client';

const TEST_JWT_SECRET = 'test-secret-for-e2e';
const TEST_WEBHOOK_SECRET = 'test-asaas-webhook-secret';
const TEST_USER_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const TEST_USER_EMAIL = 'test@example.com';
const ASAAS_PAYMENT_ID = 'pay_xyz';
const ASAAS_SUBSCRIPTION_ID = 'sub_zzz';

const buildValidToken = (): string =>
  jwt.sign({ sub: TEST_USER_ID, email: TEST_USER_EMAIL }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
  });

const buildMockSupabase = () => {
  type Tabular = Record<string, unknown[]>;
  const data: Tabular = {
    subscriptions: [],
    extra_credits: [],
    payment_events: [],
    profiles: [],
  };
  const writes: Array<{ table: string; op: string; payload: unknown }> = [];

  const makeBuilder = (table: string) => {
    const fluent: Record<string, unknown> = {};
    let lastWrite: unknown = null;

    fluent.select = jest.fn(() => fluent);
    fluent.eq = jest.fn(() => fluent);
    fluent.in = jest.fn(() => fluent);
    fluent.gt = jest.fn(() => fluent);
    fluent.gte = jest.fn(() => fluent);
    fluent.lt = jest.fn(() => fluent);
    fluent.lte = jest.fn(() => fluent);
    fluent.order = jest.fn(() => fluent);
    fluent.limit = jest.fn(() => fluent);
    fluent.maybeSingle = jest.fn(async () => ({
      data: (data[table] ?? [])[0] ?? null,
      error: null,
    }));
    fluent.single = jest.fn(async () => {
      const rows = data[table] ?? [];
      if (rows[0]) return { data: rows[0], error: null };
      if (lastWrite) return { data: lastWrite, error: null };
      return { data: null, error: { code: 'PGRST116' } };
    });
    fluent.insert = jest.fn((payload: unknown) => {
      writes.push({ table, op: 'insert', payload });
      lastWrite = Array.isArray(payload) ? payload[0] : payload;
      if (!data[table]) data[table] = [];
      data[table].push(lastWrite);
      return fluent;
    });
    fluent.update = jest.fn((payload: unknown) => {
      writes.push({ table, op: 'update', payload });
      lastWrite = payload;
      return fluent;
    });
    fluent.delete = jest.fn(() => {
      writes.push({ table, op: 'delete', payload: null });
      return fluent;
    });
    fluent.upsert = jest.fn((payload: unknown) => {
      writes.push({ table, op: 'upsert', payload });
      lastWrite = payload;
      return fluent;
    });

    Object.defineProperty(fluent, 'then', {
      configurable: true,
      value: (onFulfilled: (v: unknown) => unknown) =>
        onFulfilled({ data: data[table] ?? [], error: null }),
    });

    return fluent;
  };

  const mockFrom = jest.fn((table: string) => makeBuilder(table));

  const supabase = {
    client: {
      auth: { admin: { deleteUser: jest.fn().mockResolvedValue({ error: null }) } },
    },
    _data: data,
    _writes: writes,
    _mockFrom: mockFrom,
  };

  Object.defineProperty(supabase, 'db', { get: () => ({ from: mockFrom }) });

  return supabase;
};

const buildMockAsaasClient = () => ({
  createCustomer: jest.fn().mockResolvedValue({ id: 'cus_xyz' }),
  createSubscription: jest
    .fn()
    .mockResolvedValue({ id: ASAAS_SUBSCRIPTION_ID, invoiceUrl: 'https://x' }),
  createPayment: jest.fn().mockResolvedValue({
    id: ASAAS_PAYMENT_ID,
    value: 19,
    dueDate: '2026-05-30',
    invoiceUrl: 'https://x',
    pixCopiaECola: 'cp',
    pixQrCodeImage: 'qr',
  }),
  cancelSubscription: jest.fn().mockResolvedValue(undefined),
  getPayment: jest.fn().mockResolvedValue({ id: ASAAS_PAYMENT_ID, status: 'CONFIRMED', value: 19 }),
  getFirstSubscriptionPayment: jest.fn().mockResolvedValue(null),
});

describe('Billing (e2e)', () => {
  let app: INestApplication;
  let mockSupabase: ReturnType<typeof buildMockSupabase>;
  let mockAsaas: ReturnType<typeof buildMockAsaasClient>;

  beforeAll(() => {
    process.env.SUPABASE_JWT_SECRET = TEST_JWT_SECRET;
    process.env.ASAAS_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  });

  beforeEach(async () => {
    mockSupabase = buildMockSupabase();
    mockAsaas = buildMockAsaasClient();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [SharedModule, AuthModule, BillingModule, WebhooksModule],
    })
      .overrideProvider(SupabaseClientService)
      .useValue(mockSupabase)
      .overrideProvider(RedisClientService)
      .useValue({ client: {}, ping: async () => true })
      .overrideProvider(AsaasClient)
      .useValue(mockAsaas)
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

  describe('POST /v1/webhooks/asaas', () => {
    const validPayload = {
      event: 'PAYMENT_CONFIRMED',
      payment: {
        id: ASAAS_PAYMENT_ID,
        subscription: ASAAS_SUBSCRIPTION_ID,
        customer: 'cus_xyz',
        value: 1900,
        status: 'CONFIRMED',
      },
    };

    it('returns 401 when asaas-access-token header is missing', async () => {
      await supertest(app.getHttpServer())
        .post('/v1/webhooks/asaas')
        .send(validPayload)
        .expect(401);
    });

    it('returns 401 when asaas-access-token is invalid', async () => {
      await supertest(app.getHttpServer())
        .post('/v1/webhooks/asaas')
        .set('asaas-access-token', 'wrong-secret')
        .send(validPayload)
        .expect(401);
    });

    it('returns 200 { ok: true } on valid token + PAYMENT_CONFIRMED event', async () => {
      const response = await supertest(app.getHttpServer())
        .post('/v1/webhooks/asaas')
        .set('asaas-access-token', TEST_WEBHOOK_SECRET)
        .send(validPayload)
        .expect(200);

      expect(response.body).toEqual({ ok: true });

      const inserts = mockSupabase._writes.filter(
        (w) => w.table === 'payment_events' && w.op === 'insert',
      );
      expect(inserts.length).toBe(1);
    });

    it('is idempotent for duplicate events', async () => {
      mockSupabase._data.payment_events.push({
        asaas_payment_id: ASAAS_PAYMENT_ID,
        asaas_event_type: 'PAYMENT_CONFIRMED',
      });

      const response = await supertest(app.getHttpServer())
        .post('/v1/webhooks/asaas')
        .set('asaas-access-token', TEST_WEBHOOK_SECRET)
        .send(validPayload)
        .expect(200);

      expect(response.body).toEqual({ ok: true });

      const inserts = mockSupabase._writes.filter(
        (w) => w.table === 'payment_events' && w.op === 'insert',
      );
      expect(inserts.length).toBe(0);
    });
  });

  describe('GET /v1/billing/status', () => {
    it('returns 401 when no Authorization header is provided', async () => {
      await supertest(app.getHttpServer()).get('/v1/billing/status').expect(401);
    });

    it('returns 200 with billing status when valid JWT is provided', async () => {
      mockSupabase._data.subscriptions.push({
        id: 's1',
        user_id: TEST_USER_ID,
        status: 'active',
        current_period_start: '2026-05-01T00:00:00Z',
        current_period_end: '2026-06-01T00:00:00Z',
        minutes_used_this_period: 87,
        plan_id: 'p1',
        plans: { code: 'pessoal', monthly_minutes: 300, name: 'Pessoal' },
      });

      const response = await supertest(app.getHttpServer())
        .get('/v1/billing/status')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toBeDefined();
      expect(typeof response.body).toBe('object');
    });
  });
});
