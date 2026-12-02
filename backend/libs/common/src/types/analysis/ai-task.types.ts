export interface AiTaskInput {
  imageKey: string;
  mimeType: string;
  originalFileName: string;
  fileSize: number;
  uploadedAt: string;
  location?: {
    address?: string;
  };
  context?: string;
}

export interface AiTaskAnalysisResult {
  incidentDetected: boolean;

  incidentType:
    | 'TRAFFIC_ACCIDENT'
    | 'FIRE'
    | 'ROAD_OBSTACLE'
    | 'OPEN_MANHOLE'
    | 'INFRASTRUCTURE_DAMAGE'
    | 'WASTE_OVERFLOW'
    | 'OTHER_HAZARD'
    | 'NO_INCIDENT';

  severity: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidence: number;
  description: string;
  evidence: string[];
  recommendedAction: string;
  requiresHumanReview: boolean;
}
