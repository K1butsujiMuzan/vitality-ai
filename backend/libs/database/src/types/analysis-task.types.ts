import { AiTaskAnalysisResult } from '@common/index.js';

export type SaveAnalysisTaskResult =
  | {
      success: true;
      data: {
        id: string;
        fencingToken: number;
        result: AiTaskAnalysisResult;
        status: 'SUCCESS';
        completedAt: Date;
      };
    }
  | {
      success: false;
      data: null;
    };
