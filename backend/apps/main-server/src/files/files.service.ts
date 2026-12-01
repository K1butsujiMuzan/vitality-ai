import { randomUUID } from 'node:crypto';
import { Injectable, BadRequestException } from '@nestjs/common';
import { fileTypeFromBuffer } from 'file-type';
import type { AiTaskInput } from '@common/index.js';

@Injectable()
export class FilesService {
  isAllowedMimeType(
    mimeType: string,
  ): mimeType is 'image/jpeg' | 'image/png' | 'image/webp' {
    return (
      mimeType === 'image/jpeg' ||
      mimeType === 'image/png' ||
      mimeType === 'image/webp'
    );
  }

  async createImageInput(
    image: Express.Multer.File,
  ): Promise<
    Pick<
      AiTaskInput,
      'imageKey' | 'mimeType' | 'originalFileName' | 'fileSize' | 'uploadedAt'
    >
  > {
    if (!image) {
      throw new BadRequestException('Image is required');
    }

    const detectedType = await fileTypeFromBuffer(image.buffer);

    if (!detectedType) {
      throw new BadRequestException('Invalid or unsupported file format');
    }

    if (!this.isAllowedMimeType(detectedType.mime)) {
      throw new BadRequestException('Unsupported image type');
    }

    if (image.mimetype !== detectedType.mime) {
      throw new BadRequestException('File type mismatch');
    }
    const imageKey = `Image-key-${randomUUID()}`;
    // s3

    return {
      imageKey,
      mimeType: detectedType.mime,
      originalFileName: image.originalname,
      fileSize: image.size,
      uploadedAt: new Date().toISOString(),
    };
  }
}
