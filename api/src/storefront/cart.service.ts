import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { round2 } from '../common/money.js';
import { CatalogService, type CatalogSnapshot } from './catalog.service.js';
import type { CartItemDto, CartQtyDto } from './dto.js';
import { StoreCart, StoreCartItem, StoreDiscount } from './entities.js';
import { applyDiscount, lineAmount, quoteTotals } from './format.js';

@Injectable()
export class CartService {
  constructor(
    private readonly catalog: CatalogService,
    @InjectRepository(StoreCart)
    private readonly carts: Repository<StoreCart>,
    @InjectRepository(StoreCartItem)
    private readonly items: Repository<StoreCartItem>,
    @InjectRepository(StoreDiscount)
    private readonly discounts: Repository<StoreDiscount>,
  ) {}

  async create() {
    const now = new Date();
    const cart = await this.carts.save({
      id: randomUUID(),
      personId: null,
      couponCode: null,
      createdAt: now,
      updatedAt: now,
    });
    return this.present(cart, await this.catalog.openCatalog());
  }

  get(id: string) {
    return this.quote(id);
  }

  async add(id: string, body: CartItemDto) {
    const cart = await this.require(id);
    const snapshot = await this.catalog.openCatalog();
    const row = this.sellable(snapshot, body.productId);
    const existing = await this.items.findOne({ where: { cartId: id, productId: row.item.id } });
    const next = round2((existing?.qty ?? 0) + round2(body.qty));
    this.assertStock(row.item.name, next, row.item.availableQty);
    if (existing) {
      existing.qty = next;
      await this.items.save(existing);
    } else {
      await this.items.save({ id: randomUUID(), cartId: id, productId: row.item.id, qty: next });
    }
    await this.touch(cart);
    return this.present(cart, snapshot);
  }

  async updateItem(id: string, itemId: string, body: CartQtyDto) {
    const cart = await this.require(id);
    const item = await this.items.findOne({ where: { id: itemId, cartId: id } });
    if (!item) throw new NotFoundException('Cart item not found');
    const qty = round2(body.qty);
    if (qty <= 0) {
      await this.items.delete({ id: item.id });
    } else {
      const snapshot = await this.catalog.openCatalog();
      const row = this.sellable(snapshot, item.productId);
      this.assertStock(row.item.name, qty, row.item.availableQty);
      item.qty = qty;
      await this.items.save(item);
    }
    await this.touch(cart);
    return this.quote(id);
  }

  async removeItem(id: string, itemId: string) {
    const cart = await this.require(id);
    const item = await this.items.findOne({ where: { id: itemId, cartId: id } });
    if (!item) throw new NotFoundException('Cart item not found');
    await this.items.delete({ id: item.id });
    await this.touch(cart);
    return this.quote(id);
  }

  async applyCoupon(id: string, code: string) {
    const cart = await this.require(id);
    const snapshot = await this.catalog.openCatalog();
    const view = await this.present(cart, snapshot, code);
    if (!view.coupon) throw new BadRequestException(view.couponError ?? 'Unknown code');
    cart.couponCode = view.coupon.code;
    await this.touch(cart);
    return this.present(cart, snapshot);
  }

  async clearCoupon(id: string) {
    const cart = await this.require(id);
    cart.couponCode = null;
    await this.touch(cart);
    return this.quote(id);
  }

  async previewCoupon(id: string, code: string) {
    const cart = await this.require(id);
    const view = await this.present(cart, await this.catalog.openCatalog(), code);
    if (!view.coupon) throw new BadRequestException(view.couponError ?? 'Unknown code');
    return view;
  }

  async attach(id: string, personId: string) {
    const cart = await this.require(id);
    cart.personId = personId;
    await this.touch(cart);
    return this.quote(id);
  }

  async quote(id: string) {
    const cart = await this.require(id);
    return this.present(cart, await this.catalog.openCatalog());
  }

  async clear(id: string) {
    await this.items.delete({ cartId: id });
    await this.carts.delete({ id });
  }

  private async present(cart: StoreCart, snapshot: CatalogSnapshot, couponOverride?: string) {
    const stored = await this.items.find({ where: { cartId: cart.id } });
    const items = stored.map((item) => {
      const row = snapshot.rows.find((candidate) => candidate.item.id === item.productId && candidate.published);
      const lineTotal = row ? round2(lineAmount(item.qty, row.item.price)) : 0;
      return {
        id: item.id,
        qty: item.qty,
        availableQty: row?.item.availableQty ?? 0,
        available: Boolean(row),
        lineTotal,
        category: row?.categoryName ?? null,
        product: row?.item ?? null,
      };
    });
    const subtotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
    const code = (couponOverride ?? cart.couponCode)?.trim().toUpperCase() || null;
    let coupon: { code: string; name: string; amount: number } | null = null;
    let couponError: string | null = null;
    if (code) {
      const rule = await this.discounts
        .createQueryBuilder('discount')
        .where('LOWER(discount.code) = LOWER(:code)', { code })
        .getOne();
      if (!rule) couponError = 'Unknown code';
      else {
        const result = applyDiscount(
          rule,
          subtotal,
          items.map((item) => ({ productId: item.product?.id ?? '', category: item.category, lineTotal: item.lineTotal })),
        );
        if (!result.ok) couponError = result.reason;
        else coupon = { code: rule.code, name: rule.name, amount: result.amount };
      }
    }
    const totals = quoteTotals({
      subtotal,
      discount: coupon?.amount ?? 0,
      taxPercent: snapshot.settings.taxPercent,
      shipping: 0,
    });
    const ready =
      items.length > 0 && items.every((item) => item.available && item.product && item.qty <= item.availableQty + 0.001);
    return {
      id: cart.id,
      currency: snapshot.settings.currency,
      currencySymbol: snapshot.settings.currencySymbol,
      items,
      coupon,
      couponError,
      totals,
      ready,
    };
  }

  private sellable(snapshot: CatalogSnapshot, idOrSlug: string) {
    const row = snapshot.rows.find(
      (candidate) => candidate.published && (candidate.item.id === idOrSlug || candidate.item.slug === idOrSlug),
    );
    if (!row) throw new NotFoundException('Product not found');
    return row;
  }

  private assertStock(name: string, qty: number, available: number) {
    if (qty > available + 0.001) {
      throw new BadRequestException(`${name} only has ${available} available`);
    }
  }

  private async require(id: string) {
    const cart = await this.carts.findOne({ where: { id } });
    if (!cart) throw new NotFoundException('Cart not found');
    return cart;
  }

  private async touch(cart: StoreCart) {
    cart.updatedAt = new Date();
    await this.carts.save(cart);
  }
}
