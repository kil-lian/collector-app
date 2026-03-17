import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { Item } from './entities/item.entity';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { JwtStrategy } from './auth/jwt.strategy';
import { MetricsService } from './metrics.service';
import { MetricsController } from './metrics.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => ({
        secret: cfg.getOrThrow('JWT_SECRET'),
        signOptions: { expiresIn: '7d' },
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres',
        host: cfg.get('DB_HOST', 'postgres'),
        port: +cfg.get('DB_PORT', '5432'),
        username: cfg.get('DB_USER'),
        password: cfg.get('DB_PASSWORD'),
        database: cfg.get('DB_NAME'),
        entities: [Item],
        synchronize: true,
        retryAttempts: 30,
        retryDelay: 3000,
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature([Item]),
    ClientsModule.registerAsync([
      {
        name: 'COLLECTOR_EVENTS',
        imports: [ConfigModule],
        useFactory: (cfg: ConfigService) => {
          const url = cfg.getOrThrow<string>('RABBITMQ_URL');
          return {
            transport: Transport.RMQ,
            options: {
              urls: [url],
              queue: 'collector_events',
              queueOptions: { durable: true },
            },
          };
        },
        inject: [ConfigService],
      },
    ]),
  ],
  controllers: [CatalogController, MetricsController],
  providers: [CatalogService, JwtStrategy, MetricsService],
})
export class AppModule {}
