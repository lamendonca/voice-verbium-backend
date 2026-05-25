import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';
import { UsersModule } from '../../src/modules/users/users.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { SharedModule } from '../../src/shared/shared.module';
import { SupabaseClientService } from '../../src/shared/supabase.client';
import { RedisClientService } from '../../src/shared/redis.client';

const TEST_JWT_SECRET = 'test-secret-for-e2e';
const TEST_USER_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const TEST_USER_EMAIL = 'test@example.com';

const mockProfile = {
  id: TEST_USER_ID,
  email: TEST_USER_EMAIL,
  full_name: 'Test User',
  phone: null,
  created_at: '2024-01-01T00:00:00Z',
};

const buildValidToken = (): string =>
  jwt.sign({ sub: TEST_USER_ID, email: TEST_USER_EMAIL }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
  });

const buildMockSupabase = () => {
  const mockSingle = jest.fn();
  const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
  const mockSelect = jest.fn().mockReturnValue({ eq: mockEq, single: mockSingle });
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

  const mockDeleteUser = jest.fn().mockResolvedValue({ error: null });

  const supabase = {
    client: {
      auth: {
        admin: {
          deleteUser: mockDeleteUser,
        },
      },
    },
    _mockFrom: mockFrom,
    _mockSingle: mockSingle,
    _mockInsert: mockInsert,
    _mockUpdate: mockUpdate,
    _mockUpdateSingle: mockUpdateSingle,
    _mockDeleteUser: mockDeleteUser,
  };

  Object.defineProperty(supabase, 'db', {
    get: () => ({ from: mockFrom }),
  });

  return supabase;
};

describe('Users (e2e)', () => {
  let app: INestApplication;
  let mockSupabase: ReturnType<typeof buildMockSupabase>;

  beforeAll(() => {
    process.env.SUPABASE_JWT_SECRET = TEST_JWT_SECRET;
  });

  beforeEach(async () => {
    mockSupabase = buildMockSupabase();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [SharedModule, AuthModule, UsersModule],
    })
      .overrideProvider(SupabaseClientService)
      .useValue(mockSupabase)
      .overrideProvider(RedisClientService)
      .useValue({ client: {}, ping: async () => true })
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

  describe('GET /v1/me', () => {
    it('returns 401 when no Authorization header is provided', async () => {
      await supertest(app.getHttpServer()).get('/v1/me').expect(401);
    });

    it('returns 401 when an invalid token is provided', async () => {
      await supertest(app.getHttpServer())
        .get('/v1/me')
        .set('Authorization', 'Bearer invalid.jwt.token')
        .expect(401);
    });

    it('returns 200 with profile shape when valid JWT is provided', async () => {
      mockSupabase._mockSingle
        .mockResolvedValueOnce({ data: { id: TEST_USER_ID }, error: null })
        .mockResolvedValueOnce({ data: mockProfile, error: null });

      const response = await supertest(app.getHttpServer())
        .get('/v1/me')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: TEST_USER_ID,
        email: TEST_USER_EMAIL,
        full_name: 'Test User',
        created_at: expect.any(String),
      });
      expect(response.body).toHaveProperty('phone');
    });
  });

  describe('PATCH /v1/me', () => {
    it('returns 200 with updated profile when valid JWT and valid body are provided', async () => {
      const updated = {
        ...mockProfile,
        full_name: 'Updated Name',
        phone: '+5562999999999',
      };

      mockSupabase._mockUpdateSingle.mockResolvedValueOnce({
        data: updated,
        error: null,
      });

      const response = await supertest(app.getHttpServer())
        .patch('/v1/me')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .send({ full_name: 'Updated Name', phone: '+5562999999999' })
        .expect(200);

      expect(response.body).toMatchObject({
        id: TEST_USER_ID,
        full_name: 'Updated Name',
        phone: '+5562999999999',
      });
    });

    it('returns 400 when phone format is invalid', async () => {
      await supertest(app.getHttpServer())
        .patch('/v1/me')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .send({ phone: '9999-invalid' })
        .expect(400);
    });
  });

  describe('DELETE /v1/me', () => {
    it('returns 200 with { deleted: true } when valid JWT is provided', async () => {
      mockSupabase._mockDeleteUser.mockResolvedValueOnce({ error: null });

      const response = await supertest(app.getHttpServer())
        .delete('/v1/me')
        .set('Authorization', `Bearer ${buildValidToken()}`)
        .expect(200);

      expect(response.body).toEqual({ deleted: true });
    });
  });
});
