import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { User, UserRole } from './entities/user.entity';

jest.mock('bcryptjs');

const mockRepo = {
  create: jest.fn((dto) => dto),
  save: jest.fn((entity) => Promise.resolve({ id: 'uuid-1', createdAt: new Date(), ...entity })),
  findOne: jest.fn(),
};

const mockJwt = {
  sign: jest.fn(() => 'mock-jwt-token'),
};

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: mockRepo },
        { provide: JwtService, useValue: mockJwt },
      ],
    }).compile();

    service = module.get(AuthService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('register', () => {
    it('registers a new user with lowercase email and returns JWT', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');

      const result = await service.register({ email: 'Test@Test.com', password: 'Password123!' });

      expect(mockRepo.findOne).toHaveBeenCalledWith({ where: { email: 'test@test.com' } });
      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'test@test.com', passwordHash: 'hashed-pw', role: UserRole.USER }),
      );
      expect(result.access_token).toBe('mock-jwt-token');
      expect(result.user.email).toBe('test@test.com');
    });

    it('throws ConflictException when email already exists', async () => {
      mockRepo.findOne.mockResolvedValue({ id: '1', email: 'test@test.com' });
      await expect(service.register({ email: 'test@test.com', password: 'Password123!' }))
        .rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('returns JWT for valid credentials', async () => {
      const user = { id: 'u1', email: 'test@test.com', passwordHash: 'hash', role: UserRole.USER };
      mockRepo.findOne.mockResolvedValue(user);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.login({ email: 'Test@Test.com', password: 'Password123!' });

      expect(result.access_token).toBe('mock-jwt-token');
      expect(result.user.id).toBe('u1');
    });

    it('throws UnauthorizedException for non-existent email', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      await expect(service.login({ email: 'nope@test.com', password: 'pass' }))
        .rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException for wrong password', async () => {
      mockRepo.findOne.mockResolvedValue({ id: 'u1', email: 'test@test.com', passwordHash: 'hash', role: UserRole.USER });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      await expect(service.login({ email: 'test@test.com', password: 'wrong' }))
        .rejects.toThrow(UnauthorizedException);
    });
  });

  describe('validateUserById', () => {
    it('returns user when found', async () => {
      const user = { id: 'u1', email: 'test@test.com', role: UserRole.USER };
      mockRepo.findOne.mockResolvedValue(user);
      expect(await service.validateUserById('u1')).toEqual(user);
    });

    it('returns null when not found', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      expect(await service.validateUserById('nonexistent')).toBeNull();
    });
  });

  describe('ensureDefaultAdmin', () => {
    it('does nothing when an admin already exists', async () => {
      mockRepo.findOne.mockResolvedValue({ id: '1', role: UserRole.ADMIN });
      await service.ensureDefaultAdmin();
      expect(mockRepo.save).not.toHaveBeenCalled();
    });

    it('creates default admin when no admin exists', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');

      await service.ensureDefaultAdmin();

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRole.ADMIN }),
      );
      expect(mockRepo.save).toHaveBeenCalled();
    });
  });

  describe('seedAdmin', () => {
    beforeEach(() => {
      process.env.ADMIN_SECRET = 'test-secret';
    });
    afterEach(() => {
      delete process.env.ADMIN_SECRET;
    });

    it('throws UnauthorizedException for invalid secret', async () => {
      await expect(service.seedAdmin('wrong', 'a@b.com', 'pw'))
        .rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when ADMIN_SECRET is not set', async () => {
      delete process.env.ADMIN_SECRET;
      await expect(service.seedAdmin('any', 'a@b.com', 'pw'))
        .rejects.toThrow(UnauthorizedException);
    });

    it('returns message if admin with email already exists', async () => {
      mockRepo.findOne.mockResolvedValue({ id: '1', email: 'a@b.com', role: UserRole.ADMIN });
      const result = await service.seedAdmin('test-secret', 'a@b.com', 'pw');
      expect(result.message).toContain('existe déjà');
    });

    it('promotes existing user to admin', async () => {
      mockRepo.findOne.mockResolvedValue({ id: '1', email: 'a@b.com', role: UserRole.USER });
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');
      mockRepo.save.mockImplementation((e) => Promise.resolve(e));

      const result = await service.seedAdmin('test-secret', 'a@b.com', 'pw');
      expect(result.message).toContain('promu admin');
    });

    it('creates new admin when user does not exist', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');

      const result = await service.seedAdmin('test-secret', 'New@Admin.com', 'pw');
      expect(result.message).toContain('Admin créé');
      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@admin.com', role: UserRole.ADMIN }),
      );
    });
  });
});
