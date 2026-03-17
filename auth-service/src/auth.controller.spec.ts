import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UserRole } from './entities/user.entity';

const mockAuthService = {
  register: jest.fn(),
  login: jest.fn(),
  seedAdmin: jest.fn(),
};

describe('AuthController', () => {
  let controller: AuthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: mockAuthService }],
    }).compile();

    controller = module.get(AuthController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('register', () => {
    it('delegates to AuthService.register', async () => {
      const dto = { email: 'test@test.com', password: 'Password123!' };
      const expected = { access_token: 'jwt', user: { id: '1', email: 'test@test.com', role: UserRole.USER } };
      mockAuthService.register.mockResolvedValue(expected);

      const result = await controller.register(dto);
      expect(mockAuthService.register).toHaveBeenCalledWith(dto);
      expect(result).toEqual(expected);
    });
  });

  describe('login', () => {
    it('delegates to AuthService.login', async () => {
      const dto = { email: 'test@test.com', password: 'Password123!' };
      const expected = { access_token: 'jwt', user: { id: '1', email: 'test@test.com', role: UserRole.USER } };
      mockAuthService.login.mockResolvedValue(expected);

      const result = await controller.login(dto);
      expect(mockAuthService.login).toHaveBeenCalledWith(dto);
      expect(result).toEqual(expected);
    });
  });

  describe('me', () => {
    it('returns user from request', () => {
      const req = { user: { id: '1', email: 'test@test.com', role: 'USER' } };
      expect(controller.me(req)).toEqual(req.user);
    });
  });

  describe('seedAdmin', () => {
    it('delegates to AuthService.seedAdmin', async () => {
      const body = { adminSecret: 'secret', email: 'admin@test.com', password: 'pw' };
      mockAuthService.seedAdmin.mockResolvedValue({ message: 'Admin créé.' });

      const result = await controller.seedAdmin(body);
      expect(mockAuthService.seedAdmin).toHaveBeenCalledWith('secret', 'admin@test.com', 'pw');
      expect(result).toEqual({ message: 'Admin créé.' });
    });
  });
});
