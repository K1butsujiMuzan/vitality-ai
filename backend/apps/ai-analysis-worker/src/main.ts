import { NestFactory } from '@nestjs/core';
import { AiAnalysisWorkerModule } from './ai-analysis-worker.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AiAnalysisWorkerModule);
  await app.listen(process.env.AI_WORKER_PORT ?? 5001);
}
await bootstrap();
