import { z } from 'zod';

const portSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, 'Port must contain only digits')
  .transform(Number)
  .pipe(
    z
      .number()
      .int('Port must be an integer')
      .min(1, 'Port must be at least 1')
      .max(65535, 'Port must not exceed 65535'),
  );

const requiredStringSchema = z.string().trim().min(1, 'Field is required');

const urlSchema = z.string().trim().url('Must be a valid URL');

export const envSchema = z
  .object({
    MAIN_SERVER_PORT: portSchema.default(5000),

    AI_WORKER_PORT: portSchema.default(5001),

    DATABASE_URL: requiredStringSchema,

    POSTGRES_USER: requiredStringSchema,
    POSTGRES_PASSWORD: requiredStringSchema,
    POSTGRES_DB: requiredStringSchema,

    RABBITMQ_URL: urlSchema,
    RABBITMQ_DEFAULT_USER: requiredStringSchema,
    RABBITMQ_DEFAULT_PASS: requiredStringSchema,

    BETTER_AUTH_SECRET: requiredStringSchema,
    BETTER_AUTH_URL: urlSchema,

    GOOGLE_CLIENT_ID: requiredStringSchema,
    GOOGLE_CLIENT_SECRET: requiredStringSchema,

    GITHUB_CLIENT_ID: requiredStringSchema,
    GITHUB_CLIENT_SECRET: requiredStringSchema,

    EMAIL_HOST: requiredStringSchema,
    EMAIL_PORT: portSchema.default(465),
    EMAIL_SECURE: requiredStringSchema,
    EMAIL_USER: requiredStringSchema,
    EMAIL_PASSWORD: requiredStringSchema,
    EMAIL_FROM: requiredStringSchema,
  })
  .superRefine((env, ctx) => {
    if (
      env.AI_WORKER_PORT !== undefined &&
      env.MAIN_SERVER_PORT === env.AI_WORKER_PORT
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_WORKER_PORT'],
        message: 'AI_WORKER_PORT must differ from MAIN_SERVER_PORT',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;
