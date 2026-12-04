import { NestFactory } from '@nestjs/core';
import { AiAnalysisWorkerModule } from './ai-analysis-worker.module.js';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const app = await NestFactory.create(AiAnalysisWorkerModule);
  app.enableShutdownHooks();

  app.enableCors({
    origin: 'http://localhost:5000',
    credentials: true,
  });

  app.setGlobalPrefix('api');

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.aiWorkerPort') ?? 5001;

  await app.listen(port, process.env.WORKER_BIND_HOST || '0.0.0.0', () => {
    console.log(`Сервер запущен на порту - ${port}`);
  });
}
await bootstrap();
