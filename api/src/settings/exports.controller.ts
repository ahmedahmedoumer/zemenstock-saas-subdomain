import { Body, Controller, Header, Post, StreamableFile } from '@nestjs/common';
import { ExportDto } from './dto/export.dto.js';
import { ExportService } from './export.service.js';
import { AnyStaff } from '../access/access.decorators.js';

@AnyStaff()
@Controller('exports')
export class ExportsController {
  constructor(private readonly exports: ExportService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async create(@Body() body: ExportDto) {
    const file = await this.exports.build(body);
    return new StreamableFile(file.body, {
      type: file.type,
      disposition: `attachment; filename="${file.filename}"`,
    });
  }
}
