import { z } from 'zod';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENT_TEXT_BYTES = 24_000;
export const documentMimeTypes = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
} as const;

export const documentInputSchema = z.object({
  documentKey: z.uuid(),
  originalFileName: z.string().min(1).max(255),
  mimeType: z.enum(Object.values(documentMimeTypes)),
  fileSize: z.number().int().positive().max(MAX_DOCUMENT_BYTES),
  context: z.string().trim().max(1000).optional(),
});

export type DocumentInput = z.infer<typeof documentInputSchema>;

const text = z.string().min(1).max(2000);
const level = z.enum(['LOW', 'MEDIUM', 'HIGH']);
const entries = <T extends z.ZodRawShape>(shape: T) =>
  z.array(z.strictObject(shape)).max(30);

export const documentResultSchema = z.strictObject({
  documentType: text,
  documentTitle: text.nullable(),
  language: text.nullable(),
  summary: text,
  keyInformation: entries({ field: text, value: text, sourceQuote: text }),
  participants: entries({
    name: text,
    role: text.nullable(),
    sourceQuote: text,
  }),
  dates: entries({
    date: text,
    description: text,
    importance: level,
    sourceQuote: text,
  }),
  amounts: entries({
    value: text,
    description: text,
    currency: text.nullable(),
    sourceQuote: text,
  }),
  obligations: entries({
    description: text,
    responsibleParty: text.nullable(),
    deadline: text.nullable(),
    sourceQuote: text,
  }),
  risks: entries({
    title: text,
    description: text,
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    evidence: text,
  }),
  inconsistencies: entries({ description: text, evidence: text }),
  missingInformation: entries({ field: text, reason: text }),
  recommendations: entries({ priority: level, description: text }),
  overallAssessment: text,
  confidence: level,
});

export type DocumentResult = z.infer<typeof documentResultSchema>;
