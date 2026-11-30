import { Test, TestingModule } from '@nestjs/testing';
import { AiAnalysisWorkerController } from './ai-analysis-worker.controller.js';
import { AiAnalysisWorkerService } from './ai-analysis-worker.service.js';

describe('AiAnalysisWorkerController', () => {
  let aiAnalysisWorkerController: AiAnalysisWorkerController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AiAnalysisWorkerController],
      providers: [AiAnalysisWorkerService],
    }).compile();

    aiAnalysisWorkerController = app.get<AiAnalysisWorkerController>(AiAnalysisWorkerController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(aiAnalysisWorkerController.getHello()).toBe('Hello World!');
    });
  });
});
