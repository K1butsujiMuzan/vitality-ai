import { z } from 'zod';

export const aiTaskInputSchema = z.object({
  imageKey: z.string().min(1),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  originalFileName: z.string().min(1),
  fileSize: z.number().int().positive(),
  uploadedAt: z.string().datetime(),

  location: z
    .object({
      address: z.string().optional(),
    })
    .optional(),

  context: z.string().max(1000).optional(),
});

export type AiTaskInput = z.infer<typeof aiTaskInputSchema>;
