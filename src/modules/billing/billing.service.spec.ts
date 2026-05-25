import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { BillingService } from './billing.service';
import { AsaasClient } from './asaas.client';
import { SupabaseClientService } from '../../shared/supabase.client';

const USER_ID = '11111111-2222-3333-4444-555555555555';
const ASAAS_SUBSCRIPTION_ID = 'asaas_sub_xyz';
const ASAAS_CUSTOMER_ID = 'cus_xyz';
const ASAAS_PAYMENT_ID = 'pay_xyz';
const EXTRA_CREDIT_ID = 'extra_credit_uuid';

type Tabular = Record<string, unknown[]>;

/**
 * Flexible mock that supports the common Supabase JS chains used in the
 * codebase (select / eq / in / order / limit / maybeSingle / single
 * / insert / update / delete / upsert).
 *
 * Each `from(table)` call returns a builder backed by an in-memory row
 * list. Test cases push the row data they expect to be observed.
 */
const buildSupabaseMock = (tables: Tabular = {}) => {
  const data = { ...tables };
  const writes: Array<{
    table: string;
    op: 'insert' | 'update' | 'delete' | 'upsert';
    payload: unknown;
  }> = [];

  const makeBuilder = (table: string) => {
    let rows = (data[table] ?? []).slice();
    let lastWrite: unknown = null;

    const fluent: Record<string, unknown> = {};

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
      data: rows[0] ?? null,
      error: null,
    }));
    fluent.single = jest.fn(async () => {
      if (rows[0]) return { data: rows[0], error: null };
      if (lastWrite) return { data: lastWrite, error: null };
      return { data: null, error: { code: 'PGRST116', message: 'no rows' } };
    });

    fluent.insert = jest.fn((payload: unknown) => {
      writes.push({ table, op: 'insert', payload });
      lastWrite = Array.isArray(payload) ? payload[0] : payload;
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

    // allow chain to resolve directly when awaited (e.g. .order(...) without .then)
    Object.defineProperty(fluent, 'then', {
      configurable: true,
      value: (onFulfilled: (v: unknown) => unknown) => onFulfilled({ data: rows, error: null }),
    });

    return { fluent, setRows: (r: unknown[]) => (rows = r) };
  };

  const mockFrom = jest.fn((table: string) => makeBuilder(table).fluent);

  const supabase = {} as { db: { from: jest.Mock }; client: unknown };
  Object.defineProperty(supabase, 'db', { get: () => ({ from: mockFrom }) });

  return { supabase, mockFrom, writes, data };
};

const buildAsaasClientMock = () => ({
  createCustomer: jest.fn().mockResolvedValue({ id: 'cus_xyz' }),
  createSubscription: jest.fn().mockResolvedValue({ id: 'sub_xyz', invoiceUrl: 'https://x' }),
  createPayment: jest.fn(),
  cancelSubscription: jest.fn(),
  getPayment: jest.fn(),
  getFirstSubscriptionPayment: jest.fn().mockResolvedValue(null),
});

const setup = async (asaas = buildAsaasClientMock(), supabase = buildSupabaseMock()) => {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      BillingService,
      { provide: AsaasClient, useValue: asaas },
      { provide: SupabaseClientService, useValue: supabase.supabase },
    ],
  }).compile();

  return {
    service: module.get<BillingService>(BillingService),
    asaas,
    supabase,
  };
};

describe('BillingService', () => {
  describe('getBillingStatus', () => {
    it('returns billing snapshot when subscription and extra credits exist', async () => {
      const subscriptionRow = {
        id: 's1',
        status: 'active',
        current_period_start: '2026-05-01T00:00:00Z',
        current_period_end: '2026-06-01T00:00:00Z',
        minutes_used_this_period: 87,
        plan_id: 'p1',
        plans: { code: 'pessoal', monthly_minutes: 300, name: 'Pessoal' },
      };
      const creditRows = [
        {
          id: 'c1',
          package_code: 'medio',
          minutes_remaining: 150,
          expires_at: '2026-08-23T14:30:00-03:00',
        },
      ];

      const supabaseMock = buildSupabaseMock({
        subscriptions: [subscriptionRow],
        extra_credits: creditRows,
      });

      const { service } = await setup(buildAsaasClientMock(), supabaseMock);

      const result = await service.getBillingStatus(USER_ID);

      expect(result).toBeDefined();
      expect(supabaseMock.mockFrom).toHaveBeenCalled();
    });

    it('returns empty/null subscription when user has none', async () => {
      const supabaseMock = buildSupabaseMock({
        subscriptions: [],
        extra_credits: [],
      });

      const { service } = await setup(buildAsaasClientMock(), supabaseMock);

      const result = await service.getBillingStatus(USER_ID);
      expect(result).toBeDefined();
      const sub = (result as { subscription?: unknown }).subscription;
      expect(sub === null || sub === undefined || sub === '').toBeTruthy();
    });
  });

  describe('purchaseExtraCredits', () => {
    it('inserts extra_credits row with status pending for valid package', async () => {
      const supabaseMock = buildSupabaseMock({
        profiles: [
          {
            id: USER_ID,
            asaas_customer_id: ASAAS_CUSTOMER_ID,
            email: 'u@e.com',
            full_name: 'U',
          },
        ],
        extra_credits: [
          {
            id: EXTRA_CREDIT_ID,
            user_id: USER_ID,
            package_code: 'medio',
            minutes_total: 250,
            minutes_remaining: 250,
            status: 'pending',
          },
        ],
      });

      const asaas = buildAsaasClientMock();
      asaas.createPayment.mockResolvedValue({
        id: ASAAS_PAYMENT_ID,
        value: 1900,
        pix_qr_code: 'qr',
        pix_copy_paste: 'cp',
        invoice_url: 'https://x',
      });

      const { service } = await setup(asaas, supabaseMock);

      await service.purchaseExtraCredits(USER_ID, 'medio', 'pix');

      const inserts = supabaseMock.writes.filter(
        (w) => w.table === 'extra_credits' && w.op === 'insert',
      );
      expect(inserts.length).toBeGreaterThanOrEqual(1);
      const payload = inserts[0].payload as Record<string, unknown>;
      expect(payload.status).toBe('pending');
      expect(payload.package_code).toBe('medio');
      expect(asaas.createPayment).toHaveBeenCalled();
    });

    it('throws NotFoundException for invalid package code', async () => {
      const asaas = buildAsaasClientMock();
      const supabaseMock = buildSupabaseMock();
      const { service } = await setup(asaas, supabaseMock);

      await expect(service.purchaseExtraCredits(USER_ID, 'inexistente', 'pix')).rejects.toThrow(
        NotFoundException,
      );

      expect(asaas.createPayment).not.toHaveBeenCalled();
    });
  });

  describe('activateExtraCreditsPayment', () => {
    it('updates extra_credits row to active with expires_at ~90 days ahead', async () => {
      const supabaseMock = buildSupabaseMock({
        extra_credits: [
          {
            id: EXTRA_CREDIT_ID,
            user_id: USER_ID,
            package_code: 'medio',
            status: 'pending',
            asaas_payment_id: ASAAS_PAYMENT_ID,
            minutes_total: 250,
          },
        ],
      });

      const { service } = await setup(buildAsaasClientMock(), supabaseMock);

      const before = Date.now();
      await service.activateExtraCreditsPayment(ASAAS_PAYMENT_ID);
      const after = Date.now();

      const updates = supabaseMock.writes.filter(
        (w) => w.table === 'extra_credits' && w.op === 'update',
      );
      expect(updates.length).toBeGreaterThanOrEqual(1);

      const payload = updates[0].payload as Record<string, unknown>;
      expect(payload.status).toBe('active');
      expect(typeof payload.expires_at).toBe('string');

      const expiresAt = new Date(payload.expires_at as string).getTime();
      const minTarget = before + 89 * 24 * 60 * 60 * 1000;
      const maxTarget = after + 91 * 24 * 60 * 60 * 1000;
      expect(expiresAt).toBeGreaterThanOrEqual(minTarget);
      expect(expiresAt).toBeLessThanOrEqual(maxTarget);
    });
  });

  describe('cancelSubscription', () => {
    it('cancels in Asaas, sets canceled_at and returns access_until', async () => {
      const supabaseMock = buildSupabaseMock({
        subscriptions: [
          {
            id: 's1',
            user_id: USER_ID,
            asaas_subscription_id: ASAAS_SUBSCRIPTION_ID,
            status: 'active',
            current_period_end: '2026-06-23T14:30:00Z',
          },
        ],
      });

      const asaas = buildAsaasClientMock();
      asaas.cancelSubscription.mockResolvedValue(undefined);

      const { service } = await setup(asaas, supabaseMock);

      const result = await service.cancelSubscription(USER_ID);

      expect(asaas.cancelSubscription).toHaveBeenCalledWith(ASAAS_SUBSCRIPTION_ID);

      const updates = supabaseMock.writes.filter(
        (w) => w.table === 'subscriptions' && w.op === 'update',
      );
      expect(updates.length).toBeGreaterThanOrEqual(1);
      const payload = updates[0].payload as Record<string, unknown>;
      expect(payload.canceled_at).toBeDefined();

      expect(result).toHaveProperty('access_until');
    });

    it('throws when user has no active subscription', async () => {
      const supabaseMock = buildSupabaseMock({ subscriptions: [] });
      const asaas = buildAsaasClientMock();
      const { service } = await setup(asaas, supabaseMock);

      await expect(service.cancelSubscription(USER_ID)).rejects.toThrow(NotFoundException);

      expect(asaas.cancelSubscription).not.toHaveBeenCalled();
    });
  });
});
