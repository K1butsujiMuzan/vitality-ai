import { Injectable, Module } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, open, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { MAX_DOCUMENT_BYTES } from '@common/schemas/analysis/document.schema.js';

@Injectable()
export class DocumentStorage {
  private readonly directory = resolve(
    process.env.DOCUMENT_STORAGE_DIR || 'tmp/documents',
  );

  async put(buffer: Buffer) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const key = randomUUID();
    const path = this.path(key);
    const file = await open(path, 'wx', 0o600);
    try {
      try {
        await file.writeFile(buffer);
      } finally {
        await file.close();
      }
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
    return key;
  }

  async get(key: string, expectedSize: number) {
    const file = await open(this.path(key), 'r');
    try {
      const stat = await file.stat();
      if (
        !stat.isFile() ||
        stat.size !== expectedSize ||
        stat.size > MAX_DOCUMENT_BYTES
      ) {
        throw new Error('Stored document size mismatch');
      }
      const buffer = Buffer.alloc(expectedSize + 1);
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== expectedSize)
        throw new Error('Stored document size mismatch');
      return buffer.subarray(0, bytesRead);
    } finally {
      await file.close();
    }
  }

  private path(key: string) {
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key)) {
      throw new Error('Invalid document key');
    }
    return join(this.directory, key);
  }
}

@Module({ providers: [DocumentStorage], exports: [DocumentStorage] })
export class DocumentStorageModule {}
