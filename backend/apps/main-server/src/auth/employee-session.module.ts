import { Module } from '@nestjs/common';
import { DomainFoundationModule } from '@domain/domain-foundation.module.js';
import { AuthModule } from './auth.module.js';
import { EmployeeSessionService } from './employee-session.service.js';

@Module({
  imports: [AuthModule, DomainFoundationModule],
  providers: [EmployeeSessionService],
  exports: [EmployeeSessionService, DomainFoundationModule],
})
export class EmployeeSessionModule {}
