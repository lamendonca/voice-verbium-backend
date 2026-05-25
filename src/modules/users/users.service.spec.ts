import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';
import { SupabaseClientService } from '../../shared/supabase.client';

const makeQueryBuilder = () => {
  const mockSingle = jest.fn();
  const mockSelectEq = jest.fn().mockReturnValue({ single: mockSingle });
  const mockSelect = jest.fn().mockReturnValue({ eq: mockSelectEq });
  const mockInsert = jest.fn().mockReturnValue({ select: mockSelect });
  const mockUpdateSingle = jest.fn();
  const mockUpdateSelect = jest.fn().mockReturnValue({ single: mockUpdateSingle });
  const mockUpdateEq = jest.fn().mockReturnValue({ select: mockUpdateSelect });
  const mockUpdate = jest.fn().mockReturnValue({ eq: mockUpdateEq });
  const mockFrom = jest.fn().mockReturnValue({
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
  });
  return {
    mockFrom,
    mockSelect,
    mockSelectEq,
    mockSingle,
    mockInsert,
    mockUpdate,
    mockUpdateEq,
    mockUpdateSelect,
    mockUpdateSingle,
  };
};

describe('UsersService', () => {
  let service: UsersService;
  let qb: ReturnType<typeof makeQueryBuilder>;
  let mockDeleteUser: jest.Mock;

  beforeEach(async () => {
    qb = makeQueryBuilder();
    mockDeleteUser = jest.fn();

    const mockSupabase = {
      db: undefined as unknown,
      client: {
        auth: {
          admin: {
            deleteUser: mockDeleteUser,
          },
        },
      },
    };

    Object.defineProperty(mockSupabase, 'db', {
      get: () => ({ from: qb.mockFrom }),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: SupabaseClientService,
          useValue: mockSupabase,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('getProfile', () => {
    it('happy path: profile exists, returns data', async () => {
      const profile = {
        id: 'user-1',
        email: 'user@example.com',
        full_name: 'Test User',
        phone: null,
        created_at: '2024-01-01T00:00:00Z',
      };

      qb.mockSingle.mockResolvedValueOnce({ data: { id: 'user-1' }, error: null });
      qb.mockSingle.mockResolvedValueOnce({ data: profile, error: null });

      const result = await service.getProfile('user-1', 'user@example.com');

      expect(result).toEqual(profile);
      expect(qb.mockFrom).toHaveBeenCalledWith('profiles');
    });

    it('profile does not exist (PGRST116): inserts then returns data', async () => {
      const profile = {
        id: 'user-2',
        email: 'new@example.com',
        full_name: null,
        phone: null,
        created_at: '2024-01-01T00:00:00Z',
      };

      qb.mockSingle.mockResolvedValueOnce({
        data: null,
        error: { code: 'PGRST116', message: 'Not found' },
      });
      qb.mockInsert.mockReturnValue({ select: qb.mockSelect });
      qb.mockSingle.mockResolvedValueOnce({ data: profile, error: null });

      const result = await service.getProfile('user-2', 'new@example.com');

      expect(result).toEqual(profile);
      expect(qb.mockInsert).toHaveBeenCalledWith({ id: 'user-2', email: 'new@example.com' });
    });

    it('fetch error after ensure: throws NotFoundException', async () => {
      qb.mockSingle.mockResolvedValueOnce({ data: { id: 'user-3' }, error: null });
      qb.mockSingle.mockResolvedValueOnce({
        data: null,
        error: { code: 'PGRST000', message: 'Some error' },
      });

      await expect(service.getProfile('user-3', 'user3@example.com')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateProfile', () => {
    it('happy path: returns updated data', async () => {
      const updated = {
        id: 'user-1',
        email: 'user@example.com',
        full_name: 'Updated Name',
        phone: '+5562999999999',
        created_at: '2024-01-01T00:00:00Z',
      };

      qb.mockUpdateSingle.mockResolvedValueOnce({ data: updated, error: null });

      const result = await service.updateProfile('user-1', {
        full_name: 'Updated Name',
        phone: '+5562999999999',
      });

      expect(result).toEqual(updated);
      expect(qb.mockUpdate).toHaveBeenCalled();
      expect(qb.mockUpdateEq).toHaveBeenCalledWith('id', 'user-1');
    });

    it('row not found: throws NotFoundException', async () => {
      qb.mockUpdateSingle.mockResolvedValueOnce({
        data: null,
        error: { code: 'PGRST116', message: 'Not found' },
      });

      await expect(service.updateProfile('user-99', { full_name: 'Ghost' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('deleteAccount', () => {
    it('happy path: calls auth.admin.deleteUser without error', async () => {
      mockDeleteUser.mockResolvedValueOnce({ error: null });

      await expect(service.deleteAccount('user-1')).resolves.toBeUndefined();
      expect(mockDeleteUser).toHaveBeenCalledWith('user-1');
    });

    it('error case: throws InternalServerErrorException', async () => {
      mockDeleteUser.mockResolvedValueOnce({
        error: { message: 'Failed' },
      });

      await expect(service.deleteAccount('user-1')).rejects.toThrow(InternalServerErrorException);
    });
  });
});
