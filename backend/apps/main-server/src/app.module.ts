import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from '@nestjs/config';
import { validate } from '@common/config/env.validation.js';
import appConfig from '@common/config/app.config.js';
import rabbitmqConfig from '@common/config/rabbitmq.config.js';
import databaseConfig from '@common/config/database.config.js';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, rabbitmqConfig, databaseConfig],
      validate,
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
