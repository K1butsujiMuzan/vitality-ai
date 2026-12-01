import { z } from 'zod';
export const aiTaskResultSchema = z
  .object({
    incidentDetected: z.boolean(),

    incidentType: z.enum([
      'TRAFFIC_ACCIDENT',
      'FIRE',
      'ROAD_OBSTACLE',
      'OPEN_MANHOLE',
      'INFRASTRUCTURE_DAMAGE',
      'WASTE_OVERFLOW',
      'OTHER_HAZARD',
      'NO_INCIDENT',
    ]),
    severity: z.enum(['NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    confidence: z.number().min(0).max(1),
    description: z.string(),
    evidence: z.array(z.string()),
    recommendedAction: z.string(),
    requiresHumanReview: z.boolean(),
  })
  .refine(
    (result) =>
      result.incidentDetected === (result.incidentType !== 'NO_INCIDENT'),
    {
      message: 'Incident type is inconsistent',
    },
  )
  .refine(
    (result) => result.incidentDetected === (result.severity !== 'NONE'),
    {
      message: 'Incident severity is inconsistent',
    },
  );

export type AiTaskAnalysisResult = z.infer<typeof aiTaskResultSchema>;
