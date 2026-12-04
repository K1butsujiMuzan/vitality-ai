import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBody, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { AuthorizationService } from '@domain/access/authorization.service.js';
import { DocumentEditService } from '@domain/assistant/document-edit.service.js';
import { z } from 'zod';

const send = z.strictObject({
  requestKey: z.uuid(),
  text: z.string().trim().min(1).max(4000),
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException({
      message: 'Некорректный запрос',
      issues: result.error.issues.map(({ path, message }) => ({
        path,
        message,
      })),
    });
  return result.data;
}

@ApiTags('Document editing')
@Controller()
export class DocumentEditController {
  constructor(
    private readonly access: AuthorizationService,
    private readonly editing: DocumentEditService,
  ) {}

  @Get('documents/:documentId')
  async document(
    @Session() session: UserSession,
    @Param('documentId', ParseUUIDPipe) id: string,
  ) {
    return this.editing.document(
      await this.access.resolveEmployee(session),
      id,
    );
  }

  @Get('documents/:documentId/versions/:versionId')
  async version(
    @Session() session: UserSession,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    return this.editing.version(
      await this.access.resolveEmployee(session),
      id,
      versionId,
    );
  }

  @Get('documents/:documentId/compare/:before/:after')
  async compare(
    @Session() session: UserSession,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Param('before', ParseUUIDPipe) before: string,
    @Param('after', ParseUUIDPipe) after: string,
  ) {
    return this.editing.compare(
      await this.access.resolveEmployee(session),
      id,
      before,
      after,
    );
  }

  @Post('documents/:documentId/edit-dialogs')
  async create(
    @Session() session: UserSession,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    parse(z.strictObject({}), input ?? {});
    return this.editing.create(await this.access.resolveEmployee(session), id);
  }

  @Get('document-edit-dialogs/:dialogId')
  async get(
    @Session() session: UserSession,
    @Param('dialogId', ParseUUIDPipe) id: string,
  ) {
    return this.editing.get(await this.access.resolveEmployee(session), id);
  }

  @Post('document-edit-dialogs/:dialogId/messages')
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['requestKey', 'text'],
      properties: {
        requestKey: { type: 'string', format: 'uuid' },
        text: {
          type: 'string',
          maxLength: 4000,
          example: 'Измени сумму на 150000',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description:
      'Stored message with pending, proposal, clarification, rejected or failed response.',
    schema: {
      example: {
        response: {
          type: 'proposal',
          message: 'Изменение суммы',
          changes: [{ key: 'amount', before: 120000, after: 150000 }],
        },
      },
    },
  })
  async send(
    @Session() session: UserSession,
    @Param('dialogId', ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    const values = parse(send, input);
    return this.editing.send(
      await this.access.resolveEmployee(session),
      id,
      values.requestKey,
      values.text,
    );
  }

  @Post('document-edit-dialogs/:dialogId/messages/:messageId/confirm')
  @HttpCode(202)
  @ApiResponse({
    status: 202,
    description: 'Proposal accepted for asynchronous rendering.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Revision changed, another edit is queued or the proposal is unavailable.',
  })
  async confirm(
    @Session() session: UserSession,
    @Param('dialogId', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() input: unknown,
  ) {
    parse(z.strictObject({}), input ?? {});
    return this.editing.decide(
      await this.access.resolveEmployee(session),
      id,
      messageId,
      true,
    );
  }

  @Post('document-edit-dialogs/:dialogId/messages/:messageId/reject')
  @HttpCode(200)
  async reject(
    @Session() session: UserSession,
    @Param('dialogId', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() input: unknown,
  ) {
    parse(z.strictObject({}), input ?? {});
    return this.editing.decide(
      await this.access.resolveEmployee(session),
      id,
      messageId,
      false,
    );
  }
}
