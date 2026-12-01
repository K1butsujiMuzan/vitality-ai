import { z } from 'zod';

export const analysisResultSchema = z.object({
  problemDetected: z.boolean(),
  description: z.string(),
  confidence: z.number().min(0).max(1),
});

export type AnalysisResult = z.infer<typeof analysisResultSchema>;
