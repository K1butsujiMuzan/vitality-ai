import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { z } from 'zod';
import { PrismaService } from '@database/prisma.service.js';
import { DocumentStorage } from '@documents/document-storage.js';
import {
  DocumentReadError,
  extractDocument,
} from '@documents/document-extractor.js';
import { MAX_DOCUMENT_BYTES } from '@common/schemas/analysis/document.schema.js';
import { AiTaskPublisherService } from './ai-task-publisher.service.js';

const uploadFields = z.object({
  context: z.string().trim().max(1000).optional(),
});

@ApiTags('AI Tasks')
@Controller('ai-tasks/documents')
export class DocumentTasksController {
  private readonly logger = new Logger(DocumentTasksController.name);

  constructor(
    private readonly publisher: AiTaskPublisherService,
    private readonly storage: DocumentStorage,
    private readonly prisma: PrismaService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(
    FileInterceptor('document', {
      limits: {
        fileSize: MAX_DOCUMENT_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 4000,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['document'],
      properties: {
        document: { type: 'string', format: 'binary' },
        context: { type: 'string', maxLength: 1000 },
      },
    },
  })
  async upload(
    @Session() session: UserSession,
    @UploadedFile() file: Express.Multer.File,
    @Body() fields: unknown,
  ) {
    const parsed = uploadFields.safeParse(fields);
    if (!parsed.success)
      throw new BadRequestException('Context must be at most 1000 characters.');
    if (!file?.buffer || !file.originalname || file.originalname.length > 255) {
      throw new BadRequestException(
        'A document with a valid file name is required.',
      );
    }

    const document = await extractDocument(
      file.buffer,
      file.originalname,
      file.mimetype,
    ).catch((error: unknown) => {
      if (error instanceof DocumentReadError)
        throw new BadRequestException(error.message);
      throw error;
    });
    const documentKey = await this.storage.put(file.buffer);
    const task = await this.publisher.publishTask(
      {
        documentKey,
        originalFileName: file.originalname,
        mimeType: document.mimeType,
        fileSize: file.buffer.length,
        context: parsed.data.context,
      },
      session.user.id,
    );
    this.logger.log({
      event: 'document.upload.accepted',
      taskId: task.id,
      format: document.format,
      bytes: file.buffer.length,
    });
    return this.status(session, task.id);
  }

  @Get(':taskId')
  async status(
    @Session() session: UserSession,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    const task = await this.findTask(taskId, session.user.id);
    return this.statusBody(task);
  }

  @Get(':taskId/result')
  async result(
    @Session() session: UserSession,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ) {
    const task = await this.findTask(taskId, session.user.id);
    return {
      ...this.statusBody(task),
      result: task.status === 'SUCCESS' ? task.result : null,
    };
  }

  private async findTask(taskId: string, ownerId: string) {
    const task = await this.prisma.analysisTask.findFirst({
      where: { id: taskId, track: 'DOCUMENTS', createdById: ownerId },
      select: { id: true, status: true, result: true, error: true },
    });
    if (!task) throw new NotFoundException('Document task not found');
    return task;
  }

  private statusBody(task: {
    id: string;
    status: string;
    error: string | null;
  }) {
    return {
      taskId: task.id,
      status: task.status === 'SUCCESS' ? 'COMPLETED' : task.status,
      error: task.status === 'FAILED' ? task.error : null,
    };
  }
}
