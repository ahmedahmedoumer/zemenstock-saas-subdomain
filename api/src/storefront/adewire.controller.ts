import { Body, Controller, Get, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AccountService } from './account.service.js';
import { AdewireService } from './adewire.service.js';
import { StoreCustomerGuard, type StoreRequest } from './guards.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { AnyMember } from '../access/access.decorators.js';

@RequiresModule('store')
@AnyMember()
@Controller('api/storefront')
export class AdewireController {
  constructor(
    private readonly adewire: AdewireService,
    private readonly accounts: AccountService,
  ) {}

  @Get('settings')
  settings() {
    return this.adewire.settings();
  }

  @Get('home')
  home(@Req() request: Request) {
    return this.adewire.home(originOf(request));
  }

  @Get('shop')
  shop(@Req() request: Request, @Query() query: Record<string, string | undefined>) {
    return this.adewire.shop(query, originOf(request));
  }

  @Get('search')
  search(@Req() request: Request, @Query('q') q?: string, @Query('limit') limit?: string) {
    return this.adewire.search(q, limit, originOf(request));
  }

  @Get('products/:slug')
  product(@Req() request: Request, @Param('slug') slug: string) {
    return this.adewire.product(slug, originOf(request));
  }

  @Get('categories')
  categories() {
    return this.adewire.categories();
  }

  @Get('collections')
  collections() {
    return this.adewire.collections();
  }

  @Get('collections/:slug')
  collection(@Req() request: Request, @Param('slug') slug: string, @Query() query: Record<string, string | undefined>) {
    return this.adewire.collection(slug, query, originOf(request));
  }

  @Post('cart/stock')
  cartStock(@Body() body: { items?: { product_id?: string; product_variant_id?: string | null }[] }) {
    return this.adewire.cartStock(body.items ?? []);
  }

  @Get('shipping-methods')
  shippingMethods() {
    return this.adewire.shippingMethods();
  }

  @Get('pages/:slug')
  page(@Param('slug') slug: string) {
    return this.adewire.page(slug);
  }

  @Post('contact')
  contact(@Body() body: { name?: string; email?: string; phone?: string; subject?: string; message?: string }) {
    return this.adewire.contact(body);
  }

  @Post('newsletter/subscribe')
  newsletter(@Body() body: { email?: string }) {
    return this.adewire.newsletter(body.email);
  }

  @Post('auth/register')
  register(@Body() body: { name?: string; email?: string; phone?: string; password?: string; password_confirmation?: string }) {
    return this.adewire.register(body);
  }

  @Post('auth/login')
  login(@Body() body: { login?: string; password?: string }) {
    return this.adewire.login(body);
  }

  @Post('auth/logout')
  @UseGuards(StoreCustomerGuard)
  async logout(@Req() request: Request) {
    const header = request.headers.authorization ?? '';
    const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : null;
    await this.accounts.logout(token);
    return { ok: true };
  }

  @Get('auth/me')
  @UseGuards(StoreCustomerGuard)
  me(@Req() request: StoreRequest) {
    return this.adewire.me(request.storeAccount!);
  }

  @Post('auth/forgot-password')
  forgot() {
    return { ok: true, message: 'Password reset by email is not set up. Contact the store with your phone number.' };
  }

  @Post('auth/reset-password')
  reset() {
    return { ok: true, message: 'Password reset by email is not set up. Contact the store with your phone number.' };
  }

  @Get('my/orders')
  @UseGuards(StoreCustomerGuard)
  orders(@Req() request: StoreRequest, @Query() query: { page?: string; per_page?: string; q?: string; status?: string }) {
    return this.adewire.orders(request.storeAccount!, query);
  }

  @Get('my/orders/:id')
  @UseGuards(StoreCustomerGuard)
  order(@Req() request: StoreRequest, @Param('id') id: string) {
    return this.adewire.order(request.storeAccount!, id);
  }

  @Get('my/account')
  @UseGuards(StoreCustomerGuard)
  account(@Req() request: StoreRequest) {
    return this.adewire.account(request.storeAccount!);
  }

  @Put('my/account')
  @UseGuards(StoreCustomerGuard)
  updateAccount(
    @Req() request: StoreRequest,
    @Body() body: { name?: string; email?: string; password?: string; password_confirmation?: string },
  ) {
    return this.adewire.updateAccount(request.storeAccount!, body);
  }

  @Post('my/checkout')
  @UseGuards(StoreCustomerGuard)
  checkout(
    @Req() request: StoreRequest,
    @Body() body: { items?: { product_id?: string; qty?: number }[]; shipping_method_id?: string; order_notes?: string },
  ) {
    return this.adewire.placeCheckout(request.storeAccount!, body);
  }

  @Get('my/wishlist')
  @UseGuards(StoreCustomerGuard)
  wishlist(@Req() request: StoreRequest) {
    return this.adewire.wishlistFor(request.storeAccount!, originOf(request));
  }

  @Post('my/wishlist/toggle')
  @UseGuards(StoreCustomerGuard)
  toggleWishlist(@Req() request: StoreRequest, @Body() body: { product_id?: string }) {
    return this.adewire.toggleWishlist(request.storeAccount!, body.product_id);
  }

  @Post('proforma')
  async proforma(
    @Body() body: { items?: { product_id?: string; qty?: number }[]; customer_name?: string; customer_phone?: string; customer_email?: string; notes?: string },
    @Res() response: Response,
  ) {
    const pdf = await this.adewire.proforma(body);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', 'attachment; filename="proforma.pdf"');
    response.send(pdf);
  }
}

function originOf(request: Request) {
  const forwarded = request.headers['x-forwarded-proto'];
  const proto = (typeof forwarded === 'string' && forwarded) || request.protocol || 'http';
  return `${proto}://${request.get('host') ?? '127.0.0.1:3001'}`;
}
