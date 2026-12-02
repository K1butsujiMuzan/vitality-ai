import { Module } from '@nestjs/common';
import { FilesService } from './files.service.js';

@Module({
  providers: [FilesService],
})
export class FilesModule {}
