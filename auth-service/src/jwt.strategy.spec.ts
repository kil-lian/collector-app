import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { AuthService } from './auth.service';
import { UserRole } from './entities/user.entity';

const mockAuthService = { validateUserById: jest.fn() };
const mockConfig = { getOrThrow: jest.fn(() => 'test-jwt-secret') };

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        { provide: AuthService, useValue: mockAuthService },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    strategy = module.get(JwtStrategy);
    jest.clearAllMocks();
  });

  it('returns user data for a valid JWT payload', async () => {
    const user = { id: 'u1', email: 'test@test.com', role: UserRole.USER };
    mockAuthService.validateUserById.mockResolvedValue(user);

    const result = await strategy.validate({ sub: 'u1', email: 'test@test.com', role: UserRole.USER });
    expect(result).toEqual({ id: 'u1', email: 'test@test.com', role: UserRole.USER });
  });

  it('throws UnauthorizedException when user not found', async () => {
    mockAuthService.validateUserById.mockResolvedValue(null);
    await expect(strategy.validate({ sub: 'bad', email: '', role: UserRole.USER }))
      .rejects.toThrow(UnauthorizedException);
  });
});
