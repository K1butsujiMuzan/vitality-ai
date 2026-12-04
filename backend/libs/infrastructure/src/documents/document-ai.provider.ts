import { Injectable } from '@nestjs/common';
import { z } from 'zod';

export interface StructuredRequest {
  system: string;
  input: string;
  schema: object;
  signal: AbortSignal;
}

export abstract class DocumentAiProvider {
  abstract generate(request: StructuredRequest): Promise<string>;
}

const chatResponse = z.object({
  done: z.boolean(),
  done_reason: z.string().optional(),
  message: z.object({ content: z.string() }),
});

@Injectable()
export class OllamaDocumentAiProvider implements DocumentAiProvider {
  async generate({ system, input, schema, signal }: StructuredRequest) {
    const model = process.env.DOCUMENT_OLLAMA_MODEL?.trim();
    if (!model) throw new Error('DOCUMENT_OLLAMA_MODEL is required');

    try {
      const instructions =
        system + '\nOutput JSON Schema: ' + JSON.stringify(schema);
      const base = process.env.DOCUMENT_OLLAMA_URL || 'http://localhost:11434';
      const response = await fetch(new URL('/api/chat', base), {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
        body: JSON.stringify({
          model,
          stream: true,
          think: false,
          format: schema,
          messages: [
            { role: 'system', content: instructions },
            { role: 'user', content: input },
          ],
          options: {
            temperature: 0,
            num_ctx: Math.min(
              32_768,
              Math.max(
                8192,
                Buffer.byteLength(instructions) +
                  Buffer.byteLength(input) +
                  4608,
              ),
            ),
            num_predict: 4096,
          },
        }),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error();
      }
      return await this.readJson(response.body);
    } catch {
      signal.throwIfAborted();
      throw new Error('Ollama analysis call failed or timed out');
    }
  }

  private async readJson(body: ReadableStream<Uint8Array>) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    let output = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        pending += decoder.decode(value, { stream: !done });
        if (pending.length > 128_000) throw new Error();
        const lines = pending.split('\n');
        pending = done ? '' : (lines.pop() ?? '');
        for (const line of lines) {
          if (!line.trim()) continue;
          const chunk = chatResponse.parse(JSON.parse(line));
          output += chunk.message.content;
          if (output.length > 64_000) throw new Error();
          // A complete object needs no trailing whitespace or end-of-generation marker.
          if (chunk.message.content.includes('}')) {
            try {
              const candidate: unknown = JSON.parse(output);
              if (
                candidate &&
                typeof candidate === 'object' &&
                !Array.isArray(candidate)
              ) {
                return output;
              }
            } catch {
              // A nested object or a quoted brace can occur before the response is complete.
            }
          }
          if (chunk.done) {
            if (chunk.done_reason === 'length') throw new Error();
            return output;
          }
        }
        if (done) throw new Error();
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
}
