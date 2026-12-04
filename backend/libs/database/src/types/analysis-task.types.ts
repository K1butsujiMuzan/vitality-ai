import { AiTaskAnalysisResult } from '@common/index.js';
import { ClaimedTask } from '@common/types/index.js';
import type { DocumentResult } from '@common/schemas/analysis/document.schema.js';

export type SaveAnalysisTaskResult =
  | {
      success: true;
      data: {
        id: string;
        fencingToken: number;
        result: AiTaskAnalysisResult | DocumentResult;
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
