import { Injectable, ConflictException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { User, UserRole } from './entities/user.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export interface AuthResult {
  access_token: string;
  user: { id: string; email: string; role: UserRole };
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    private jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const existing = await this.userRepo.findOne({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('Un compte existe déjà avec cet email');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = this.userRepo.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      role: UserRole.USER,
    });
    const saved = await this.userRepo.save(user);
    return this.buildAuthResult(saved);
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.userRepo.findOne({ where: { email: dto.email.toLowerCase() } });
    if (!user) throw new UnauthorizedException('Email ou mot de passe incorrect');

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Email ou mot de passe incorrect');

    return this.buildAuthResult(user);
  }

  async validateUserById(id: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { id } });
  }

  /** Crée un admin par défaut au premier démarrage si aucun admin n'existe. */
  async ensureDefaultAdmin(): Promise<void> {
    const existingAdmin = await this.userRepo.findOne({ where: { role: UserRole.ADMIN } });
    if (existingAdmin) return;

    const email = process.env.ADMIN_DEFAULT_EMAIL ?? 'admin@collector.com';
    const password = process.env.ADMIN_DEFAULT_PASSWORD ?? 'Admin123!';
    const passwordHash = await bcrypt.hash(password, 10);
    await this.userRepo.save(
      this.userRepo.create({
        email: email.toLowerCase(),
        passwordHash,
        role: UserRole.ADMIN,
      }),
    );
    console.log(`[Auth] Admin par défaut créé : ${email}`);
  }

  async seedAdmin(adminSecret: string, email: string, password: string): Promise<{ message: string }> {
    const expectedSecret = process.env.ADMIN_SECRET;
    if (!expectedSecret || adminSecret !== expectedSecret) {
      throw new UnauthorizedException('Secret admin invalide');
    }
    const existing = await this.userRepo.findOne({ where: { email: email.toLowerCase() } });
    if (existing) {
      if (existing.role === UserRole.ADMIN) return { message: 'Un admin avec cet email existe déjà.' };
      existing.role = UserRole.ADMIN;
      existing.passwordHash = await bcrypt.hash(password, 10);
      await this.userRepo.save(existing);
      return { message: 'Compte promu admin.' };
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await this.userRepo.save(
      this.userRepo.create({
        email: email.toLowerCase(),
        passwordHash,
        role: UserRole.ADMIN,
      }),
    );
    return { message: 'Admin créé.' };
  }

  private buildAuthResult(user: User): AuthResult {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    const access_token = this.jwtService.sign(payload);
    return {
      access_token,
      user: { id: user.id, email: user.email, role: user.role },
    };
  }
}
