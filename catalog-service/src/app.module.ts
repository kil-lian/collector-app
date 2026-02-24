import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { Item } from './entities/item.entity';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class AppModule {}
