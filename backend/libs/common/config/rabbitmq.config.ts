import { registerAs } from '@nestjs/config';

export default registerAs('rabbitmq', () => ({
  user: process.env.RABBITMQ_DEFAULT_USER,
  password: process.env.RABBITMQ_DEFAULT_PASS,
  url: process.env.RABBITMQ_URL,
}));
