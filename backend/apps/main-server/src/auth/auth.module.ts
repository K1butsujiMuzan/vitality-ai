import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { PrismaModule } from '@database/prisma.module.js';
import { EmailModule } from '@email/email.module.js';

@Module({
  imports: [PrismaModule, EmailModule],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
