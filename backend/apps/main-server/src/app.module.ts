import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from '@nestjs/config';
import { validate } from '@common/config/env.validation.js';
import appConfig from '@common/config/app.config.js';
import rabbitmqConfig from '@common/config/rabbitmq.config.js';
import databaseConfig from '@common/config/database.config.js';
import authConfig from '@common/config/auth.config.js';
import authProviderConfig from '@common/config/auth-providers.config.js';
import { AuthModule as BetterAuthModule } from '@thallesp/nestjs-better-auth';
import { AuthService } from './auth/auth.service.js';
import { AuthModule } from './auth/auth.module.js';
import { EmployeeSessionModule } from './auth/employee-session.module.js';
import { PrismaModule } from '@database/prisma.module.js';
import { FilesModule } from './files/files.module.js';
import { TemplatesModule } from './templates/templates.module.js';
import { AiTaskPublisherModule } from './rabbitmq/ai-task-publisher/ai-task-publisher.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [
        appConfig,
        rabbitmqConfig,
        databaseConfig,
        authConfig,
        authProviderConfig,
      ],
      validate,
    }),
    BetterAuthModule.forRootAsync({
      disableGlobalAuthGuard: false,
      imports: [AuthModule],
      inject: [AuthService],

      useFactory: (authService: AuthService) => ({
        auth: authService.auth,

        bodyParser: {
          json: {
            limit: '2mb',
          },
          urlencoded: {
            limit: '2mb',
            extended: true,
          },
        },
      }),
    }),
    PrismaModule,
    EmployeeSessionModule,
    FilesModule,
    TemplatesModule,
    AiTaskPublisherModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
