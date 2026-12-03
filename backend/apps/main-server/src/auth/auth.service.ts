import { Inject, Injectable } from '@nestjs/common';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { twoFactor } from 'better-auth/plugins';
import { PrismaService } from '@database/prisma.service.js';
import { type ConfigType } from '@nestjs/config';
import authConfig from '@common/config/auth.config.js';
import authProvidersConfig from '@common/config/auth-providers.config.js';
import { EmailService } from '@email/email.service.js';

@Injectable()
export class AuthService {
  public readonly auth;

  constructor(
    @Inject(authConfig.KEY)
    private readonly authSettings: ConfigType<typeof authConfig>,
    @Inject(authProvidersConfig.KEY)
    private readonly authProvidersSettings: ConfigType<
      typeof authProvidersConfig
    >,
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {
    this.auth = betterAuth({
      database: prismaAdapter(this.prisma, {
        provider: 'postgresql',
      }),

      secret: authSettings.secret,
      baseURL: authSettings.url,

      emailAndPassword: {
        enabled: true,
      },

      trustedOrigins: ['http://localhost:8080', 'http://localhost:3000'],
      socialProviders: {
        google: {
          clientId: authProvidersSettings.googleId!,
          clientSecret: authProvidersSettings.googleSecret!,
        },
        github: {
          clientId: authProvidersSettings.githubId!,
          clientSecret: authProvidersSettings.githubSecret!,
        },
      },

      plugins: [
        twoFactor({
          issuer: 'Vitality App',
          allowPasswordless: true,

          otpOptions: {
            async sendOTP({ user, otp }) {
              await emailService.sendTwoFactorOtp(user.email, otp);
            },
          },
        }),
      ],
    });
  }
}
