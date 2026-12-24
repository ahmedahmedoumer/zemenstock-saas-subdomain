import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AdminService } from './admin.service.js';
import { CheckoutService } from './checkout.service.js';
import {
  BannerDto,
  BrandDto,
  CategoryDto,
  CollectionDto,
  CollectionProductsDto,
  DiscountDto,
  FeaturedDto,
  ListingDto,
  ModerateReviewDto,
  OrderStatusDto,
  SettingsDto,
  ShippingDto,
} from './dto.js';
import { StoreAdminGuard } from './guards.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';

@RequiresModule('store')
@RequiresPermission('store')
@Controller('store/admin')
@UseGuards(StoreAdminGuard)
export class StorefrontAdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly checkout: CheckoutService,
  ) {}

  @Get()
  overview() {
    return this.admin.overview();
  }

  @Post('sync')
  @RequiresPermission('store', { action: 'edit' })
  sync() {
    return this.admin.sync();
  }

  @Get('products')
  products() {
    return this.admin.listProducts();
  }

  @Patch('products/:id')
  updateProduct(@Param('id') id: string, @Body() body: ListingDto) {
    return this.admin.updateListing(id, body);
  }

  @Get('categories')
  @RequiresPermission(['store', 'products'])
  categories() {
    return this.admin.listCategories();
  }

  @Post('categories')
  @RequiresPermission(['store', 'products'])
  createCategory(@Body() body: CategoryDto) {
    return this.admin.createCategory(body);
  }

  @Patch('categories/:id')
  @RequiresPermission(['store', 'products'])
  updateCategory(@Param('id') id: string, @Body() body: CategoryDto) {
    return this.admin.updateCategory(id, body);
  }

  @Delete('categories/:id')
  @RequiresPermission(['store', 'products'])
  removeCategory(@Param('id') id: string) {
    return this.admin.removeCategory(id);
  }

  @Get('brands')
  @RequiresPermission(['store', 'products'])
  brands() {
    return this.admin.listBrands();
  }

  @Post('brands')
  @RequiresPermission(['store', 'products'])
  createBrand(@Body() body: BrandDto) {
    return this.admin.createBrand(body);
  }

  @Patch('brands/:id')
  @RequiresPermission(['store', 'products'])
  updateBrand(@Param('id') id: string, @Body() body: BrandDto) {
    return this.admin.updateBrand(id, body);
  }

  @Delete('brands/:id')
  @RequiresPermission(['store', 'products'])
  removeBrand(@Param('id') id: string) {
    return this.admin.removeBrand(id);
  }

  @Get('collections')
  collections() {
    return this.admin.listCollections();
  }

  @Post('collections')
  createCollection(@Body() body: CollectionDto) {
    return this.admin.createCollection(body);
  }

  @Patch('collections/:id')
  updateCollection(@Param('id') id: string, @Body() body: CollectionDto) {
    return this.admin.updateCollection(id, body);
  }

  @Put('collections/:id/products')
  replaceProducts(@Param('id') id: string, @Body() body: CollectionProductsDto) {
    return this.admin.replaceCollectionProducts(id, body);
  }

  @Delete('collections/:id')
  removeCollection(@Param('id') id: string) {
    return this.admin.removeCollection(id);
  }

  @Get('discounts')
  @RequiresPermission(['store', 'products'])
  discounts() {
    return this.admin.listDiscounts();
  }

  @Post('discounts')
  @RequiresPermission(['store', 'products'])
  createDiscount(@Body() body: DiscountDto) {
    return this.admin.createDiscount(body);
  }

  @Patch('discounts/:id')
  @RequiresPermission(['store', 'products'])
  updateDiscount(@Param('id') id: string, @Body() body: DiscountDto) {
    return this.admin.updateDiscount(id, body);
  }

  @Delete('discounts/:id')
  @RequiresPermission(['store', 'products'])
  removeDiscount(@Param('id') id: string) {
    return this.admin.removeDiscount(id);
  }

  @Get('featured')
  featured() {
    return this.admin.featuredList();
  }

  @Put('featured')
  setFeatured(@Body() body: FeaturedDto) {
    return this.admin.setFeatured(body);
  }

  @Get('reviews')
  reviews(@Query('productId') productId?: string) {
    return this.admin.listReviews(productId);
  }

  @Patch('reviews/:id')
  moderate(@Param('id') id: string, @Body() body: ModerateReviewDto) {
    return this.admin.moderateReview(id, body);
  }

  @Delete('reviews/:id')
  removeReview(@Param('id') id: string) {
    return this.admin.removeReview(id);
  }

  @Get('banners')
  banners() {
    return this.admin.listBanners();
  }

  @Post('banners')
  createBanner(@Body() body: BannerDto) {
    return this.admin.createBanner(body);
  }

  @Patch('banners/:id')
  updateBanner(@Param('id') id: string, @Body() body: BannerDto) {
    return this.admin.updateBanner(id, body);
  }

  @Delete('banners/:id')
  removeBanner(@Param('id') id: string) {
    return this.admin.removeBanner(id);
  }

  @Get('shipping-methods')
  shipping() {
    return this.admin.shippingMethods();
  }

  @Post('shipping-methods')
  createShipping(@Body() body: ShippingDto) {
    return this.admin.createShipping(body);
  }

  @Patch('shipping-methods/:id')
  updateShipping(@Param('id') id: string, @Body() body: ShippingDto) {
    return this.admin.updateShipping(id, body);
  }

  @Delete('shipping-methods/:id')
  removeShipping(@Param('id') id: string) {
    return this.admin.removeShipping(id);
  }

  @Patch('settings')
  updateSettings(@Body() body: SettingsDto) {
    return this.admin.updateSettings(body);
  }

  @Get('orders')
  orders() {
    return this.checkout.adminOrders();
  }

  @Get('orders/:id')
  @RequiresPermission(['store', 'sales'])
  order(@Param('id') id: string) {
    return this.checkout.adminOrder(id);
  }

  @Patch('orders/:id')
  updateOrder(@Param('id') id: string, @Body() body: OrderStatusDto) {
    return this.checkout.setStatus(id, body);
  }

  @Delete('orders/:id')
  removeOrder(@Param('id') id: string) {
    return this.checkout.remove(id);
  }
}
