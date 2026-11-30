import { registerAs } from '@nestjs/config';

export default registerAs('database', () => ({
  user: process.env.POSTGRES_USER,
  password: Number(process.env.POSTGRES_PASSWORD),
  db: process.env.POSTGRES_DB,
  connUrl: process.env.DATABASE_URL,
}));
