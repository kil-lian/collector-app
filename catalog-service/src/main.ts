import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { JsonLogger } from './json-logger';
import { HttpLoggerInterceptor } from './http-logger.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new JsonLogger('catalog-service'),
  });

  app.enableCors();
  app.useGlobalInterceptors(new HttpLoggerInterceptor('catalog-service'));
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  const config = new DocumentBuilder()
    .setTitle('Collector – Catalog Service')
    .setDescription('Gestion du catalogue d\'objets de collection')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));

  const port = process.env.PORT ?? 3001;
  await app.listen(port, '0.0.0.0');
  console.log(`Catalog service running on port ${port}`);
}
bootstrap().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
