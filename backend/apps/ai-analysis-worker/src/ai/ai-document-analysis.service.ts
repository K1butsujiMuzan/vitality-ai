import { Injectable, Logger } from '@nestjs/common';
import {
  documentResultSchema,
  MAX_DOCUMENT_TEXT_BYTES,
} from '@common/schemas/analysis/document.schema.js';
import { DocumentAiProvider } from '@documents/document-ai.provider.js';
import { documentsStrategy } from './documents.strategy.js';

@Injectable()
export class AiDocumentAnalysisService {
  private readonly logger = new Logger(AiDocumentAnalysisService.name);

  constructor(private readonly provider: DocumentAiProvider) {}

  async analyze(
    taskId: string,
    text: string,
    format: string,
    context: string | undefined,
    signal: AbortSignal,
  ) {
    if (!text.trim() || Buffer.byteLength(text) > MAX_DOCUMENT_TEXT_BYTES) {
      throw new Error('Document text is outside the AI input limits');
    }

    this.logger.log({ event: 'document.ai.requested', taskId });
    const output = await this.provider.generate({
      system: documentsStrategy.system,
      schema: documentsStrategy.schema,
      input: JSON.stringify({
        format,
        taskContext: context,
        documentText: text,
      }),
      signal,
    });

    try {
      const result = documentResultSchema.parse(JSON.parse(output));
      const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
      const source = normalize(text);
      const quotes = [
        ...result.keyInformation,
        ...result.participants,
        ...result.dates,
        ...result.amounts,
        ...result.obligations,
      ].map(({ sourceQuote }) => sourceQuote);
      quotes.push(
        ...[...result.risks, ...result.inconsistencies].map(
          ({ evidence }) => evidence,
        ),
      );
      if (
        quotes.some(
          (quote) => !normalize(quote) || !source.includes(normalize(quote)),
        )
      ) {
        throw new Error();
      }
      this.logger.log({ event: 'document.ai.validated', taskId });
      return result;
    } catch {
      throw new Error(
        'Model returned invalid document analysis or unverified evidence',
      );
    }
  }
}
