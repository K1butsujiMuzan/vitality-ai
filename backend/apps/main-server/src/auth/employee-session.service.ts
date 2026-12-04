import { Injectable } from '@nestjs/common';
import { AuthorizationService } from '@domain/access/authorization.service.js';
import { AuthService } from './auth.service.js';

@Injectable()
export class EmployeeSessionService {
  constructor(
    private readonly auth: AuthService,
    private readonly authorization: AuthorizationService,
  ) {}

  async resolve(headers: Headers) {
    return this.authorization.resolveEmployee(
      await this.auth.auth.api.getSession({ headers }),
    );
  }
}
