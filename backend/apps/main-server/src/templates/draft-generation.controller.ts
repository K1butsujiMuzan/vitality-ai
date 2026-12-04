import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiBody, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { AuthorizationService } from '@domain/access/authorization.service.js';
import {
  DraftGenerationService,
  generationInput,
} from '@domain/assistant/draft-generation.service.js';

enum Format {
  DOCX = 'docx',
  PDF = 'pdf',
}

const generationExampleId = 'c18494b1-978e-46ae-b887-9baf0e0a828e';
const generationResponse = {
  status: 200,
  description: 'Current generation state, including existing result on replay.',
  schema: {
    example: {
      generationId: generationExampleId,
      status: 'SUCCESS',
      retryable: false,
      createdAt: '2026-12-04T08:00:00Z',
      completedAt: '2026-12-04T08:00:08Z',
      error: null,
      document: {
        id: 'b6fddabf-ef18-46cb-b4e8-a49ccc5d1b1a',
        versionId: '9619bc36-ffaf-4f4e-a9a7-6aa499a3b180',
        revision: 1,
        status: 'AWAITING_EMPLOYEE_REVIEW',
        files: {
          docx: `/api/draft-generations/${generationExampleId}/files/docx`,
          pdf: `/api/draft-generations/${generationExampleId}/files/pdf`,
        },
      },
    },
  },
};

@ApiTags('Draft generation')
@Controller('draft-generations')
export class DraftGenerationController {
  constructor(
    private readonly authorization: AuthorizationService,
    private readonly drafts: DraftGenerationService,
  ) {}

  @Post('templates/:templateId')
  @HttpCode(HttpStatus.OK)
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['requestKey', 'templateVersionId', 'values'],
      properties: {
        requestKey: { type: 'string', format: 'uuid' },
        templateVersionId: { type: 'string', format: 'uuid' },
        values: {
          type: 'object',
          additionalProperties: true,
          example: { title: 'Благоустройство парка' },
        },
      },
    },
  })
  @ApiResponse(generationResponse)
  @ApiResponse({
    ...generationResponse,
    status: 202,
    description: 'Accepted for delivery to the document worker.',
    schema: {
      example: {
        ...generationResponse.schema.example,
        status: 'QUEUED',
        startedAt: null,
        completedAt: null,
        document: null,
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid manifest values with field paths.',
    schema: {
      example: {
        message: 'Проверьте значения полей',
        issues: [
          { path: ['items', 0, 'sum'], message: 'Заполните обязательное поле' },
        ],
      },
    },
  })
  async generate(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) template: string,
    @Body() input: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const actor = await this.authorization.resolveEmployee(session);
    const parsed = generationInput.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException({
        message: 'Некорректный запрос генерации',
        issues: parsed.error.issues.map(({ path, message }) => ({
          path,
          message,
        })),
      });
    const state = await this.drafts.generate(actor, template, parsed.data);
    if (process.env.DOCUMENT_RENDER_ASYNC === 'true')
      response.status(HttpStatus.ACCEPTED);
    return state;
  }

  @Get(':generationId')
  @ApiResponse(generationResponse)
  async status(
    @Session() session: UserSession,
    @Param('generationId', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.status(
      await this.authorization.resolveEmployee(session),
      id,
    );
  }

  @Get(':generationId/files/:format')
  @ApiResponse({
    status: 200,
    description: 'Authorized DOCX or PDF download.',
    schema: { type: 'string', format: 'binary' },
  })
  @Header('Cache-Control', 'private, no-store')
  async download(
    @Session() session: UserSession,
    @Param('generationId', ParseUUIDPipe) id: string,
    @Param('format', new ParseEnumPipe(Format)) format: Format,
  ) {
    const { stream, mime } = await this.drafts.download(
      await this.authorization.resolveEmployee(session),
      id,
      format,
    );
    return new StreamableFile(stream, {
      type: mime,
      disposition: 'attachment; filename="draft.' + format + '"',
    });
  }
}
