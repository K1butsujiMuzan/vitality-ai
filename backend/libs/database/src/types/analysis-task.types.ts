import { AiTaskAnalysisResult } from '@common/index.js';
import { ClaimedTask } from '@common/types/index.js';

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

export type ClaimTaskResult =
  | {
      taskId: string;
      success: false;
      data: null;
    }
  | {
      taskId: string;
      success: true;
      data: ClaimedTask;
    };
