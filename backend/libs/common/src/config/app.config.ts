import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  mainPort: Number(process.env.MAIN_SERVER_PORT),
  aiWorkerPort: Number(process.env.AI_WORKER_PORT),
}));
