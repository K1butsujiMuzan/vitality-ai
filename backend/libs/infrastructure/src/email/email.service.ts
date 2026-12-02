import { Injectable, Inject, Logger } from '@nestjs/common';

import { type ConfigType } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

import emailConfig from '@common/config/email.config.js';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporter: Transporter;

  constructor(
    @Inject(emailConfig.KEY)
    private readonly config: ConfigType<typeof emailConfig>,
  ) {
    this.transporter = nodemailer.createTransport({
      host: this.config.host,
      port: this.config.port,
      secure: this.config.secure,

      auth: {
        user: this.config.user,
        pass: this.config.password,
      },

      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  async sendMail(
    to: string,
    subject: string,
    text: string,
    html?: string,
  ): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.config.from,
        to,
        subject,
        text,
        html,
      });

      this.logger.log(`Email successfully sent to ${to}`);
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${to}`,
        error instanceof Error ? error.stack : String(error),
      );

      throw new Error('Failed to send email', {
        cause: error,
      });
    }
  }

  async sendTwoFactorOtp(email: string, otp: string): Promise<void> {
    const subject = 'Код подтверждения — Vitality App';

    const text = [
      `Ваш код подтверждения: ${otp}`,
      '',
      'Код действителен ограниченное время.',
      'Никому не сообщайте этот код.',
      '',
      'Если вы не запрашивали код, просто проигнорируйте это письмо.',
    ].join('\n');

    const html = `
    <div style="
        margin: 0;
        padding: 40px 20px;
        background-color: #f4f6fa;
        font-family: Arial, Helvetica, sans-serif;
    ">
        <div style="
        max-width: 440px;
        margin: 0 auto;
        padding: 36px 32px;
        background-color: #ffffff;
        border: 1px solid #e8ebf0;
        border-radius: 16px;
        text-align: center;
        ">
        <div style="
            display: inline-block;
            margin-bottom: 24px;
            padding: 10px 16px;
            background-color: #eef2ff;
            border-radius: 10px;
            color: #4f46e5;
            font-size: 13px;
            font-weight: bold;
            letter-spacing: 1px;
        ">
            VITALITY APP
        </div>

        <h2 style="
            margin: 0 0 12px;
            color: #1f2937;
            font-size: 24px;
            font-weight: 700;
        ">
            Подтверждение входа
        </h2>

        <p style="
            margin: 0 0 28px;
            color: #6b7280;
            font-size: 15px;
            line-height: 1.6;
        ">
            Используйте этот код, чтобы подтвердить свою личность:
        </p>

        <div style="
            margin-bottom: 28px;
            padding: 22px 16px;
            background-color: #f3f5ff;
            border: 1px solid #e0e7ff;
            border-radius: 12px;
        ">
            <span style="
            color: #4338ca;
            font-size: 34px;
            font-weight: 700;
            letter-spacing: 10px;
            ">
            ${otp}
            </span>
        </div>

        <p style="
            margin: 0 0 12px;
            color: #6b7280;
            font-size: 13px;
            line-height: 1.6;
        ">
            Код действителен ограниченное время. Не сообщайте его другим людям.
        </p>

        <p style="
            margin: 0;
            color: #9ca3af;
            font-size: 12px;
            line-height: 1.5;
        ">
            Если вы не запрашивали код, просто проигнорируйте это письмо.
        </p>
        </div>

        <p style="
        margin: 20px 0 0;
        color: #9ca3af;
        font-size: 12px;
        text-align: center;
        ">
        © Vitality App
        </p>
    </div>
    `;

    await this.sendMail(email, subject, text, html);
  }
}
