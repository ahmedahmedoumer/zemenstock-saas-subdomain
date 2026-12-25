import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { RequiresPermission } from '../access/access.decorators.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { AdminService } from './admin.service.js';
import { BrandDto, CategoryDto } from './dto.js';

/** Categories and brands belong to the products of every stock, so they work with the online shop turned off. */
@RequiresModule('products')
@RequiresPermission(['store', 'products'])
@Controller('product-options')
export class ProductOptionsController {
  constructor(private readonly admin: AdminService) {}

  @Get('categories')
  categories() {
    return this.admin.listCategories();
  }

  @Post('categories')
  createCategory(@Body() body: CategoryDto) {
    return this.admin.createCategory(body);
  }

  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body() body: CategoryDto) {
    return this.admin.updateCategory(id, body);
  }

  @Delete('categories/:id')
  removeCategory(@Param('id') id: string) {
    return this.admin.removeCategory(id);
  }

  @Get('brands')
  brands() {
    return this.admin.listBrands();
  }

  @Post('brands')
  createBrand(@Body() body: BrandDto) {
    return this.admin.createBrand(body);
  }

  @Patch('brands/:id')
  updateBrand(@Param('id') id: string, @Body() body: BrandDto) {
    return this.admin.updateBrand(id, body);
  }

  @Delete('brands/:id')
  removeBrand(@Param('id') id: string) {
    return this.admin.removeBrand(id);
  }
}
