import { Injectable } from '@nestjs/common';

@Injectable()
export class AiAnalysisWorkerService {
  getHello(): string {
    return 'Hello World!';
  }
}
