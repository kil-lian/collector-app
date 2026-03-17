import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AuthService } from './auth.service';
import { JsonLogger } from './json-logger';
import { HttpLoggerInterceptor } from './http-logger.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new JsonLogger('auth-service'),
  });

  app.enableCors();
  app.useGlobalInterceptors(new HttpLoggerInterceptor('auth-service'));
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  const config = new DocumentBuilder()
    .setTitle('Collector – Auth Service')
    .setDescription('Inscription, connexion et JWT')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));

  const port = process.env.PORT ?? 3004;
  await app.listen(port, '0.0.0.0');
  console.log(`Auth service running on port ${port}`);

  const authService = app.get(AuthService);
  try {
    await authService.ensureDefaultAdmin();
  } catch (err) {
    console.error('[Auth] ensureDefaultAdmin failed (DB may not be ready):', err);
  }
}
bootstrap().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
