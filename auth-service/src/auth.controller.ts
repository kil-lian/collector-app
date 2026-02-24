import { Controller, Post, Body, Get, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@ApiTags('Auth')
@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Créer un compte utilisateur' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @ApiOperation({ summary: 'Connexion (retourne un JWT)' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiOperation({ summary: 'Profil de l’utilisateur connecté' })
  me(@Req() req: { user: { id: string; email: string; role: string } }) {
    return req.user;
  }

  @Post('seed-admin')
  @ApiOperation({ summary: 'Créer ou promouvoir un admin (protégé par ADMIN_SECRET)' })
  seedAdmin(
    @Body() body: { adminSecret: string; email: string; password: string },
  ) {
    return this.authService.seedAdmin(body.adminSecret, body.email, body.password);
  }
}
