import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  Put,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { UpsertLocaleDto } from './dto/upsert-locale.dto.js';
import { I18nService } from './i18n.service.js';
import { RequiresPermission } from '../access/access.decorators.js';

type UploadedSheet = { buffer: Buffer; originalname: string };

@RequiresPermission('setting', { action: 'edit', readable: true })
@Controller('i18n')
export class I18nController {
  constructor(private readonly i18n: I18nService) {}

  @Get('locales')
  @Header('Cache-Control', 'private, max-age=30')
  locales() {
    return this.i18n.listLocales();
  }

  @Get('keys')
  @Header('Cache-Control', 'private, max-age=120')
  keys() {
    return this.i18n.listKeys();
  }

  @Get('catalog')
  @Header('Cache-Control', 'private, max-age=60')
  catalog(@Query('locale') locale = 'en') {
    return this.i18n.catalog(locale);
  }

  @Get('template')
  template(@Res() response: Response) {
    const body = this.i18n.templateCsv();
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="zemen-i18n-template.csv"');
    response.send(body);
  }

  @Get('export')
  exportKeys(@Res() response: Response) {
    const body = this.i18n.exportKeysExcel();
    response.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="zemen-translation-keys.xls"');
    response.send(body);
  }

  @Put('locales/:locale')
  upsertLocale(@Param('locale') locale: string, @Body() body: UpsertLocaleDto) {
    return this.i18n.upsertLocale(body.locale || locale, body.strings ?? {}, body.name);
  }

  @Post('locales')
  createLocale(@Body() body: UpsertLocaleDto) {
    if (!body.locale?.trim()) throw new BadRequestException('Provide a language code like fr or om.');
    return this.i18n.upsertLocale(body.locale, body.strings ?? {}, body.name);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  importFile(@UploadedFile() file?: UploadedSheet, @Query('locale') locale?: string) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a CSV or Excel file');
    return this.i18n.importFile(file.buffer, file.originalname, locale);
  }
}
