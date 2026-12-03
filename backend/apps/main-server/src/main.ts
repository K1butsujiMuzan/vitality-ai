import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
  });
  app.enableCors({
    origin: 'http://localhost:8080',
    origin: 'http://localhost:3000',
    credentials: true,
  });

  app.setGlobalPrefix('api');

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.mainPort') ?? 5000;

  await app.listen(port, '0.0.0.0', () => {
    console.log(`Сервер запущен на порту - ${port}`);
  });
}
await bootstrap();
