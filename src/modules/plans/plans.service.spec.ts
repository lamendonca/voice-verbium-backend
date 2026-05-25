import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException } from '@nestjs/common';
import { PlansService } from './plans.service';
import { SupabaseClientService } from '../../shared/supabase.client';

const makePlanRows = () => [
  {
    code: 'pessoal',
    name: 'Pessoal',
    price_brl_cents: 1900,
    monthly_minutes: 300,
    allows_extras: true,
  },
  {
    code: 'profissional',
    name: 'Profissional',
    price_brl_cents: 4900,
    monthly_minutes: 1000,
    allows_extras: true,
  },
];

const makeQueryBuilder = () => {
  const mockOrder = jest.fn();
  const mockEq = jest.fn().mockReturnValue({ order: mockOrder });
  const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
  const mockFrom = jest.fn().mockReturnValue({ select: mockSelect });
  return { mockFrom, mockSelect, mockEq, mockOrder };
};

describe('PlansService', () => {
  let service: PlansService;
  let qb: ReturnType<typeof makeQueryBuilder>;

  beforeEach(async () => {
    qb = makeQueryBuilder();

    const mockSupabase = {
      db: undefined as unknown,
    };

    Object.defineProperty(mockSupabase, 'db', {
      get: () => ({ from: qb.mockFrom }),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlansService,
        {
          provide: SupabaseClientService,
          useValue: mockSupabase,
        },
      ],
    }).compile();

    service = module.get<PlansService>(PlansService);
  });

  describe('listActivePlans', () => {
    it('returns sorted plans list when DB responds with data', async () => {
      const rows = makePlanRows();
      qb.mockOrder.mockResolvedValueOnce({ data: rows, error: null });

      const result = await service.listActivePlans();

      expect(result).toEqual(rows);
      expect(qb.mockFrom).toHaveBeenCalledWith('plans');
      expect(qb.mockSelect).toHaveBeenCalledWith(
        'code, name, price_brl_cents, monthly_minutes, allows_extras',
      );
      expect(qb.mockEq).toHaveBeenCalledWith('is_active', true);
      expect(qb.mockOrder).toHaveBeenCalledWith('price_brl_cents', { ascending: true });
    });

    it('throws InternalServerErrorException when DB returns error', async () => {
      qb.mockOrder.mockResolvedValueOnce({
        data: null,
        error: { code: 'PGRST000', message: 'Connection error' },
      });

      await expect(service.listActivePlans()).rejects.toThrow(InternalServerErrorException);
    });
  });
});
