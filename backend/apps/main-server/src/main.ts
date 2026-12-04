import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { fromNodeHeaders } from 'better-auth/node';
import type { NextFunction, Request, Response } from 'express';
import { EmployeeSessionService } from './auth/employee-session.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
  });
  app.enableCors({
    origin: ['http://localhost:8080', 'http://localhost:3000'],
    credentials: true,
  });

  app.setGlobalPrefix('api');
  const employeeSession = app.get(EmployeeSessionService);
  app.use(
    '/api/docs',
    (request: Request, response: Response, next: NextFunction) => {
      void employeeSession.resolve(fromNodeHeaders(request.headers)).then(
        () => next(),
        () => response.sendStatus(403),
      );
    },
  );
  SwaggerModule.setup(
    'api/docs',
    app,
    () =>
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle('Vitality AI API')
          .setVersion('1')
          .build(),
      ),
    { raw: false },
  );

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.mainPort') ?? 5000;

  await app.listen(port, process.env.MAIN_BIND_HOST || '0.0.0.0', () => {
    console.log(`Сервер запущен на порту - ${port}`);
  });
}
await bootstrap();
