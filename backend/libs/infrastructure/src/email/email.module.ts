import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import emailConfig from '@common/config/email.config.js';
import { EmailService } from './email.service.js';

@Module({
  imports: [ConfigModule.forFeature(emailConfig)],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
