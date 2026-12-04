import {
  Injectable,
  Module,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { z } from 'zod';

const config = z.object({
  S3_ENDPOINT: z.url({ protocol: /^https$/ }),
  S3_REGION: z.string().trim().min(1),
  S3_BUCKET: z.string().trim().min(3),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(['true', 'false']).default('false'),
  ),
});

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const PDF_MIME = 'application/pdf';
export const MAX_ASSISTANT_OBJECT_BYTES = 16 * 1024 * 1024;

export abstract class ObjectStorage {
  abstract upload(
    prefix: 'templates' | 'generated',
    bytes: Buffer,
    mime: string,
    reservedKey?: string,
  ): Promise<string>;
  abstract download(key: string): Promise<Readable>;
  abstract head(key: string): Promise<{ bytes?: number; mime?: string }>;
  abstract delete(key: string): Promise<void>;
}

@Injectable()
export class S3ObjectStorage implements ObjectStorage {
  private readonly bucket?: string;
  private readonly client?: S3Client;

  constructor() {
    // Older deployments can run the existing tracks without an S3 configuration.
    if (!Object.keys(config.shape).some((key) => process.env[key])) return;
    const parsed = config.safeParse(process.env);
    if (!parsed.success)
      throw new Error(
        'Invalid S3 configuration; verify required S3_* settings.',
      );
    const env = parsed.data;
    const endpoint = new URL(env.S3_ENDPOINT);
    if (
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash
    ) {
      throw new Error('Invalid S3 endpoint.');
    }
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      endpoint: endpoint.href,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      maxAttempts: 2,
    });
  }

  async upload(
    prefix: 'templates' | 'generated',
    bytes: Buffer,
    mime: string,
    reservedKey?: string,
  ) {
    if (
      !bytes.length ||
      bytes.length > MAX_ASSISTANT_OBJECT_BYTES ||
      ![DOCX_MIME, PDF_MIME].includes(mime)
    ) {
      throw new Error('Unsupported object size or media type');
    }
    const key = reservedKey ?? prefix + '/' + randomUUID();
    if (!key.startsWith(prefix + '/'))
      throw new Error('Invalid storage namespace');
    await this.call(key, (client, bucket, signal) =>
      client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentLength: bytes.length,
          ContentType: mime,
          Body: bytes,
        }),
        { abortSignal: signal },
      ),
    );
    return key;
  }

  async download(key: string) {
    const result = await this.call(key, (client, bucket, signal) =>
      client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), {
        abortSignal: signal,
      }),
    );
    if (!(result.Body instanceof Readable))
      throw new ServiceUnavailableException('Invalid storage response');
    return result.Body;
  }

  async head(key: string) {
    const result = await this.call(key, (client, bucket, signal) =>
      client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }), {
        abortSignal: signal,
      }),
    );
    return { bytes: result.ContentLength, mime: result.ContentType };
  }

  async delete(key: string) {
    await this.call(key, (client, bucket, signal) =>
      client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), {
        abortSignal: signal,
      }),
    );
  }

  private async call<T>(
    key: string,
    operation: (
      client: S3Client,
      bucket: string,
      signal: AbortSignal,
    ) => Promise<T>,
  ) {
    if (!/^(templates|generated)\/[a-f0-9-]{36}$/.test(key))
      throw new NotFoundException('Object not found');
    if (!this.client || !this.bucket)
      throw new ServiceUnavailableException(
        'Private object storage is not configured',
      );
    try {
      return await operation(
        this.client,
        this.bucket,
        AbortSignal.timeout(25_000),
      );
    } catch (error) {
      const code =
        error && typeof error === 'object' && '$metadata' in error
          ? (error.$metadata as { httpStatusCode?: number }).httpStatusCode
          : undefined;
      if (code === 404) throw new NotFoundException('Object not found');
      throw new ServiceUnavailableException(
        'Private object storage is unavailable',
      );
    }
  }
}

@Module({
  providers: [{ provide: ObjectStorage, useClass: S3ObjectStorage }],
  exports: [ObjectStorage],
})
export class ObjectStorageModule {}
