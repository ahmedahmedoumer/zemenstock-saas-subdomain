import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ProductFormDto } from './dto/product-form.dto.js';
import { ProductsQueryDto } from './dto/products-query.dto.js';
import { ProductsService, type UploadedImage } from './products.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';

const imagesInterceptor = FilesInterceptor('images', 3, {
  limits: { fileSize: 5 * 1024 * 1024 },
});

@RequiresModule('products', { readable: true })
@RequiresPermission('products', { readable: true })
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(@Query() query: ProductsQueryDto) {
    return this.productsService.findAll(query);
  }

  /** Must stay above ':id'. */
  @Get('low-stock')
  lowStock() {
    return this.productsService.lowStock();
  }

  @Get('export')
  @RequiresPermission('products', { action: 'open' })
  async exportCsv(@Res() response: Response) {
    const csv = await this.productsService.exportCsv();
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="products.csv"');
    response.send(csv);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  importCsv(@UploadedFile() file?: UploadedImage) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a CSV, Excel, or PDF file');
    return this.productsService.importFile(file.buffer, file.originalname);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }

  @Post()
  @UseInterceptors(imagesInterceptor)
  create(@Body() body: ProductFormDto, @UploadedFiles() files?: UploadedImage[]) {
    return this.productsService.create(body, files);
  }

  @Patch(':id')
  @UseInterceptors(imagesInterceptor)
  update(@Param('id') id: string, @Body() body: ProductFormDto, @UploadedFiles() files?: UploadedImage[]) {
    return this.productsService.update(id, body, files);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }
}
