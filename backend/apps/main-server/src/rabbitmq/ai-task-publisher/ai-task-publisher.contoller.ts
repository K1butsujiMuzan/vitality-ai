import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiBody, ApiTags } from '@nestjs/swagger';

import { AiTaskPublisherService } from './ai-task-publisher.service.js';
import { PublishTaskDto } from './dto/publish-task.dto.js';
import { FilesService } from '@app/files/files.service.js';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';

@ApiTags('AI Tasks')
@Controller('ai-tasks')
export class AiTaskPublisherController {
  constructor(
    private readonly aiTaskPublisher: AiTaskPublisherService,
    private readonly filesService: FilesService,
  ) {}

  @AllowAnonymous()
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: {
          type: 'string',
          format: 'binary',
        },
        context: {
          type: 'string',
        },
        address: {
          type: 'string',
        },
      },
      required: ['image'],
    },
  })
  async publishTask(
    @UploadedFile() image: Express.Multer.File,
    @Body() dto: PublishTaskDto,
  ) {
    console.log('AI TASK CONTROLLER REACHED');
    const imageInput = await this.filesService.createImageInput(image);

    const input = {
      ...imageInput,
      context: dto.context,
      location: { address: dto.address },
    };

    const task = await this.aiTaskPublisher.publishTask(input);

    return {
      message: 'AI analysis task accepted',
      taskId: task.id,
    };
  }
}
