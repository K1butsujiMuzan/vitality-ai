import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { Channel, ConsumeMessage } from 'amqplib';
import { AiDocumentAnalysisService } from '../apps/ai-analysis-worker/src/ai/ai-document-analysis.service.js';
import { OllamaDocumentAiProvider } from '../libs/infrastructure/src/documents/document-ai.provider.js';
import { AiAnalysisWorkerService } from '../apps/ai-analysis-worker/src/ai-analysis-worker.service.js';
import { DocumentTasksController } from '../apps/main-server/src/rabbitmq/ai-task-publisher/document-tasks.controller.js';
import { PrismaService } from '../libs/database/src/prisma.service.js';
import { extractDocument } from '../libs/infrastructure/src/documents/document-extractor.js';
import { documentMimeTypes } from '../libs/common/src/schemas/analysis/document.schema.js';

const analysis = {
  documentType: 'invoice',
  documentTitle: 'Invoice INV-204',
  language: 'en',
  summary: 'Invoice from Atlas Print',
  keyInformation: [
    {
      field: 'Invoice number',
      value: 'INV-204',
      sourceQuote: 'Invoice INV-204',
    },
  ],
  participants: [],
  dates: [],
  amounts: [],
  obligations: [],
  risks: [],
  inconsistencies: [],
  missingInformation: [],
  recommendations: [],
  overallAssessment: 'An invoice with a payment deadline.',
  confidence: 'HIGH' as const,
};

describe('document extraction', () => {
  it.each([
    ['invoice.pdf', 'pdf', 'USD 840'],
    ['maintenance.docx', 'docx', '09:00 to 12:00'],
    ['delivery.txt', 'txt', 'One carton arrived damaged'],
  ] as const)(
    'extracts %s',
    async (file, format, phrase) => {
      const buffer = await readFile(
        new URL('./fixtures/documents/' + file, import.meta.url),
      );
      const document = await extractDocument(
        buffer,
        file,
        documentMimeTypes[format],
      );
      expect(document.format).toBe(format);
      expect(document.text).toContain(phrase);
      if (format === 'docx')
        expect(document.text).toContain('M-42\nHarbor Facilities');
    },
    20000,
  );

  it.each([
    ['blank.txt', 'text/plain', ' ', 'no readable text'],
    [
      'sheet.xls',
      'application/octet-stream',
      'x',
      'Unsupported document format',
    ],
    ['invalid.pdf', 'application/pdf', '%PDF-1.4\nbroken', 'damaged'],
    ['invalid.docx', documentMimeTypes.docx, 'PK\x03\x04', 'damaged'],
    ['wrong.txt', 'application/pdf', 'text', 'MIME type'],
    ['binary.txt', 'text/plain', 'text\x00', 'damaged'],
  ])('rejects %s', async (name, mime, body, error) => {
    await expect(
      extractDocument(Buffer.from(body), name, mime),
    ).rejects.toThrow(error);
  });
});

describe('document model response', () => {
  const signal = new AbortController().signal;
  const source = 'Invoice INV-204\nPine Studio owes Atlas Print USD 840.';

  it('returns a complete streamed Ollama object even without a final marker', async () => {
    const cancel = vi.fn();
    const envelope = (content: string) =>
      JSON.stringify({ done: false, message: { content } }) + '\n';
    const encoded = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const first = envelope('{"nested":{"text":"a quoted brace }"}');
        controller.enqueue(encoded.encode(first.slice(0, 10)));
        controller.enqueue(encoded.encode(first.slice(10) + envelope('}')));
      },
      cancel,
    });
    vi.stubEnv('DOCUMENT_OLLAMA_MODEL', 'test-model');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)));
    try {
      const provider = new OllamaDocumentAiProvider();
      await expect(
        provider.generate({
          system: 'system',
          input: source,
          schema: {},
          signal,
        }),
      ).resolves.toBe('{"nested":{"text":"a quoted brace }"}}');
      expect(cancel).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it('passes extracted text and validates the analysis and its evidence', async () => {
    const generate = vi.fn().mockResolvedValue(JSON.stringify(analysis));
    const service = new AiDocumentAnalysisService({ generate });
    await expect(
      service.analyze('id', source, 'pdf', 'Check the total', signal),
    ).resolves.toEqual(analysis);
    expect(JSON.parse(generate.mock.calls[0][0].input)).toEqual({
      format: 'pdf',
      documentText: source,
      taskContext: 'Check the total',
    });
  });

  it.each([
    ['invalid JSON', 'not json'],
    ['missing fields', '{}'],
    [
      'invented evidence',
      JSON.stringify({
        ...analysis,
        keyInformation: [
          { field: 'invoice', value: '999', sourceQuote: 'invoice 999' },
        ],
      }),
    ],
  ])('rejects %s', async (_label, output) => {
    const service = new AiDocumentAnalysisService({
      generate: async () => output,
    });
    await expect(
      service.analyze('id', source, 'pdf', undefined, signal),
    ).rejects.toThrow('invalid document analysis');
  });

  it('propagates provider failures', async () => {
    const service = new AiDocumentAnalysisService({
      generate: async () => {
        throw new Error('provider failed');
      },
    });
    await expect(
      service.analyze('id', source, 'pdf', undefined, signal),
    ).rejects.toThrow('provider failed');
  });
});

describe('document task lifecycle', () => {
  const taskId = randomUUID();
  const documentKey = randomUUID();
  const msg = {
    content: Buffer.from(JSON.stringify({ taskId })),
  } as ConsumeMessage;

  function worker(attemptCount: number) {
    const ack = vi.fn();
    const nack = vi.fn();
    const channel = { ack, nack } as unknown as Channel;
    const methods = {
      claimTask: vi.fn().mockResolvedValue({
        success: true,
        taskId,
        data: { fencingToken: 2, attemptCount },
      }),
      renewLease: vi.fn().mockResolvedValue(true),
      saveAnalysisTask: vi.fn().mockResolvedValue({ success: true }),
      recordDocumentFailure: vi.fn().mockResolvedValue(true),
      analysisTask: {
        findFirst: vi.fn().mockResolvedValue({
          track: 'DOCUMENTS',
          input: {
            documentKey,
            fileSize: 15,
            mimeType: 'text/plain',
            originalFileName: 'invoice.txt',
          },
        }),
      },
    };
    const documents = { analyze: vi.fn().mockResolvedValue(analysis) };
    const service = new AiAnalysisWorkerService(
      { registerConsumerRecoveryHandler: vi.fn() } as never,
      methods as never,
      {
        get: vi.fn().mockResolvedValue(Buffer.from('Invoice INV-204')),
      } as never,
      documents as never,
    );
    return { service, methods, documents, channel, ack, nack };
  }

  it('saves before acknowledging the delivery', async () => {
    const run = worker(1);
    await run.service.messageProcessing(msg, run.channel);
    expect(run.methods.saveAnalysisTask).toHaveBeenCalledWith(
      taskId,
      2,
      analysis,
      'DOCUMENTS',
    );
    expect(run.ack).toHaveBeenCalledWith(msg);
    expect(
      run.methods.saveAnalysisTask.mock.invocationCallOrder[0],
    ).toBeLessThan(run.ack.mock.invocationCallOrder[0]);
  });

  it.each([
    [1, false],
    [3, true],
  ])(
    'records failure on attempt %i before rejecting',
    async (attempt, terminal) => {
      const run = worker(attempt);
      run.documents.analyze.mockRejectedValue(new Error('provider failed'));
      await run.service.messageProcessing(msg, run.channel);
      expect(run.methods.recordDocumentFailure).toHaveBeenCalledWith(
        taskId,
        2,
        expect.any(String),
        terminal,
      );
      expect(run.methods.saveAnalysisTask).not.toHaveBeenCalled();
      expect(run.ack).not.toHaveBeenCalled();
      expect(run.nack).toHaveBeenCalledWith(msg, false, false);
    },
  );

  it('performs the fenced transition and result write in one update', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = { analysisTask: { updateMany } } as unknown as PrismaService;
    await expect(
      PrismaService.prototype.saveAnalysisTask.call(
        prisma,
        taskId,
        2,
        analysis,
        'DOCUMENTS',
      ),
    ).resolves.toMatchObject({
      success: true,
      data: { status: 'SUCCESS', result: analysis },
    });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: taskId,
          status: 'PROCESSING',
          fencingToken: 2,
          track: 'DOCUMENTS',
        }),
        data: expect.objectContaining({
          result: analysis,
          status: 'SUCCESS',
          leaseExpiresAt: null,
        }),
      }),
    );
  });

  it('returns completed results only to the owner', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({
        id: taskId,
        status: 'SUCCESS',
        result: analysis,
        error: null,
      })
      .mockResolvedValueOnce(null);
    const controller = new DocumentTasksController(
      {} as never,
      {} as never,
      { analysisTask: { findFirst } } as never,
    );
    await expect(
      controller.result({ user: { id: 'owner' } } as never, taskId),
    ).resolves.toMatchObject({ taskId, status: 'COMPLETED', result: analysis });
    await expect(
      controller.result({ user: { id: 'other' } } as never, taskId),
    ).rejects.toThrow('Document task not found');
    expect(findFirst.mock.calls.map(([filter]) => filter.where)).toEqual([
      { id: taskId, track: 'DOCUMENTS', createdById: 'owner' },
      { id: taskId, track: 'DOCUMENTS', createdById: 'other' },
    ]);
  });
});
