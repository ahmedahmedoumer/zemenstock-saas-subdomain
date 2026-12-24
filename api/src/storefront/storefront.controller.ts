import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AccountService } from './account.service.js';
import { CartService } from './cart.service.js';
import { CatalogService, type ProductQuery } from './catalog.service.js';
import { CheckoutService } from './checkout.service.js';
import {
  AddressDto,
  CancelOrderDto,
  CartItemDto,
  CartQtyDto,
  CheckoutDto,
  CouponDto,
  LoginDto,
  ProfileDto,
  RegisterDto,
  ReviewDto,
  ValidateCouponDto,
  WishlistDto,
} from './dto.js';
import { OptionalCustomerGuard, StoreCustomerGuard, type StoreRequest } from './guards.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { AnyMember } from '../access/access.decorators.js';

@RequiresModule('store')
@AnyMember()
@Controller('store')
export class StorefrontController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly carts: CartService,
    private readonly accounts: AccountService,
    private readonly checkout: CheckoutService,
  ) {}

  @Get()
  index() {
    return {
      name: 'ZemenStock storefront',
      description: 'Catalog, cart, and checkout for a separate ecommerce app. Product stock comes from the inventory warehouse.',
      resources: [
        'GET /store/settings',
        'GET /store/home',
        'GET /store/filters',
        'GET /store/payment-methods',
        'GET /store/shipping-methods',
        'GET /store/promotions',
        'GET /store/categories',
        'GET /store/categories/:slug',
        'GET /store/brands',
        'GET /store/brands/:slug',
        'GET /store/collections',
        'GET /store/collections/:slug',
        'GET /store/products',
        'GET /store/products/featured',
        'GET /store/products/:id',
        'GET /store/products/:id/reviews',
        'POST /store/products/:id/reviews',
        'POST /store/discounts/validate',
        'POST /store/carts',
        'GET /store/carts/:id',
        'POST /store/carts/:id/items',
        'PATCH /store/carts/:id/items/:itemId',
        'DELETE /store/carts/:id/items/:itemId',
        'PUT /store/carts/:id/coupon',
        'DELETE /store/carts/:id/coupon',
        'POST /store/carts/:id/attach',
        'POST /store/customers/register',
        'POST /store/customers/login',
        'DELETE /store/customers/session',
        'GET /store/customers/me',
        'PATCH /store/customers/me',
        'GET /store/customers/me/addresses',
        'POST /store/customers/me/addresses',
        'PATCH /store/customers/me/addresses/:id',
        'DELETE /store/customers/me/addresses/:id',
        'GET /store/customers/me/orders',
        'GET /store/customers/me/wishlist',
        'POST /store/customers/me/wishlist',
        'DELETE /store/customers/me/wishlist/:productId',
        'POST /store/checkout',
        'GET /store/orders/lookup',
        'GET /store/orders/:reference',
        'POST /store/orders/:reference/cancel',
      ],
    };
  }

  @Get('settings')
  settings() {
    return this.catalog.settingsView();
  }

  @Get('home')
  home() {
    return this.catalog.home();
  }

  @Get('filters')
  filters() {
    return this.catalog.filters();
  }

  @Get('payment-methods')
  paymentMethods() {
    return this.catalog.paymentMethods();
  }

  @Get('shipping-methods')
  shippingMethods() {
    return this.catalog.shippingMethods();
  }

  @Get('promotions')
  promotions() {
    return this.catalog.promotions();
  }

  @Get('categories')
  categories() {
    return this.catalog.categories();
  }

  @Get('categories/:slug')
  category(@Param('slug') slug: string, @Query() query: ProductQuery) {
    return this.catalog.category(slug, query);
  }

  @Get('brands')
  brands() {
    return this.catalog.brands();
  }

  @Get('brands/:slug')
  brand(@Param('slug') slug: string, @Query() query: ProductQuery) {
    return this.catalog.brand(slug, query);
  }

  @Get('collections')
  collections() {
    return this.catalog.collections();
  }

  @Get('collections/:slug')
  collection(@Param('slug') slug: string, @Query() query: ProductQuery) {
    return this.catalog.collection(slug, query);
  }

  @Get('products/featured')
  featured() {
    return this.catalog.featured();
  }

  @Get('products')
  products(@Query() query: ProductQuery) {
    return this.catalog.listProducts(query);
  }

  @Get('products/:id/reviews')
  reviews(@Param('id') id: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.catalog.productReviews(id, page, limit);
  }

  @Post('products/:id/reviews')
  @UseGuards(StoreCustomerGuard)
  addReview(@Param('id') id: string, @Req() request: StoreRequest, @Body() body: ReviewDto) {
    return this.catalog.addReview(id, request.storeAccount!, body);
  }

  @Get('products/:id')
  product(@Param('id') id: string) {
    return this.catalog.product(id);
  }

  @Post('discounts/validate')
  validateDiscount(@Body() body: ValidateCouponDto) {
    return this.carts.previewCoupon(body.cartId, body.code);
  }

  @Post('carts')
  createCart() {
    return this.carts.create();
  }

  @Get('carts/:id')
  cart(@Param('id') id: string) {
    return this.carts.get(id);
  }

  @Post('carts/:id/items')
  addItem(@Param('id') id: string, @Body() body: CartItemDto) {
    return this.carts.add(id, body);
  }

  @Patch('carts/:id/items/:itemId')
  updateItem(@Param('id') id: string, @Param('itemId') itemId: string, @Body() body: CartQtyDto) {
    return this.carts.updateItem(id, itemId, body);
  }

  @Delete('carts/:id/items/:itemId')
  removeItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.carts.removeItem(id, itemId);
  }

  @Put('carts/:id/coupon')
  applyCoupon(@Param('id') id: string, @Body() body: CouponDto) {
    return this.carts.applyCoupon(id, body.code);
  }

  @Delete('carts/:id/coupon')
  clearCoupon(@Param('id') id: string) {
    return this.carts.clearCoupon(id);
  }

  @Post('carts/:id/attach')
  @UseGuards(StoreCustomerGuard)
  attachCart(@Param('id') id: string, @Req() request: StoreRequest) {
    return this.carts.attach(id, request.storeAccount!.personId);
  }

  @Post('customers/register')
  register(@Body() body: RegisterDto) {
    return this.accounts.register(body);
  }

  @Post('customers/login')
  login(@Body() body: LoginDto) {
    return this.accounts.login(body);
  }

  @Delete('customers/session')
  logout(@Req() request: Request) {
    return this.accounts.logout(bearer(request));
  }

  @Get('customers/me')
  @UseGuards(StoreCustomerGuard)
  me(@Req() request: StoreRequest) {
    return this.accounts.me(request.storeAccount!);
  }

  @Patch('customers/me')
  @UseGuards(StoreCustomerGuard)
  updateMe(@Req() request: StoreRequest, @Body() body: ProfileDto) {
    return this.accounts.update(request.storeAccount!, body);
  }

  @Get('customers/me/addresses')
  @UseGuards(StoreCustomerGuard)
  addresses(@Req() request: StoreRequest) {
    return this.accounts.listAddresses(request.storeAccount!);
  }

  @Post('customers/me/addresses')
  @UseGuards(StoreCustomerGuard)
  addAddress(@Req() request: StoreRequest, @Body() body: AddressDto) {
    return this.accounts.addAddress(request.storeAccount!, body);
  }

  @Patch('customers/me/addresses/:id')
  @UseGuards(StoreCustomerGuard)
  updateAddress(@Req() request: StoreRequest, @Param('id') id: string, @Body() body: AddressDto) {
    return this.accounts.updateAddress(request.storeAccount!, id, body);
  }

  @Delete('customers/me/addresses/:id')
  @UseGuards(StoreCustomerGuard)
  removeAddress(@Req() request: StoreRequest, @Param('id') id: string) {
    return this.accounts.removeAddress(request.storeAccount!, id);
  }

  @Get('customers/me/orders')
  @UseGuards(StoreCustomerGuard)
  myOrders(@Req() request: StoreRequest) {
    return this.checkout.mine(request.storeAccount!);
  }

  @Get('customers/me/wishlist')
  @UseGuards(StoreCustomerGuard)
  wishlist(@Req() request: StoreRequest) {
    return this.accounts.listWishlist(request.storeAccount!);
  }

  @Post('customers/me/wishlist')
  @UseGuards(StoreCustomerGuard)
  addWishlist(@Req() request: StoreRequest, @Body() body: WishlistDto) {
    return this.accounts.addWishlist(request.storeAccount!, body);
  }

  @Delete('customers/me/wishlist/:productId')
  @UseGuards(StoreCustomerGuard)
  removeWishlist(@Req() request: StoreRequest, @Param('productId') productId: string) {
    return this.accounts.removeWishlist(request.storeAccount!, productId);
  }

  @Post('checkout')
  @UseGuards(OptionalCustomerGuard)
  checkoutOrder(@Req() request: StoreRequest, @Body() body: CheckoutDto) {
    return this.checkout.checkout(body, request.storeAccount ?? null);
  }

  @Get('orders/lookup')
  @UseGuards(OptionalCustomerGuard)
  lookup(@Req() request: StoreRequest, @Query('reference') reference: string, @Query('email') email?: string) {
    return this.checkout.lookup(reference ?? '', email, request.storeAccount ?? null);
  }

  @Get('orders/:reference')
  @UseGuards(OptionalCustomerGuard)
  order(@Req() request: StoreRequest, @Param('reference') reference: string, @Query('email') email?: string) {
    return this.checkout.lookup(reference, email, request.storeAccount ?? null);
  }

  @Post('orders/:reference/cancel')
  @UseGuards(OptionalCustomerGuard)
  cancel(@Req() request: StoreRequest, @Param('reference') reference: string, @Body() body: CancelOrderDto) {
    return this.checkout.cancel(reference, body.email, request.storeAccount ?? null);
  }
}

function bearer(request: Request) {
  const header = request.headers.authorization;
  if (typeof header !== 'string' || !header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}
