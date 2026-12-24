import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { iso, round2 } from '../common/money.js';
import { optionalText, requiredText } from '../common/text.js';
import type { TradeView } from '../common/trade.engine.js';
import { Person } from '../people/entities/person.entity.js';
import { SalesService } from '../sales/sales.service.js';
import { CatalogService, type CatalogSnapshot } from './catalog.service.js';
import { CartService } from './cart.service.js';
import type { CheckoutDto, OrderStatusDto } from './dto.js';
import { StoreAccount, StoreAddress, StoreDiscount, StoreOrder, StoreShippingMethod, type StoreAddressSnapshot } from './entities.js';
import { quoteTotals } from './format.js';

@Injectable()
export class CheckoutService {
  constructor(
    private readonly carts: CartService,
    private readonly catalog: CatalogService,
    private readonly sales: SalesService,
    @InjectRepository(Person)
    private readonly people: Repository<Person>,
    @InjectRepository(StoreOrder)
    private readonly orders: Repository<StoreOrder>,
    @InjectRepository(StoreAddress)
    private readonly addresses: Repository<StoreAddress>,
    @InjectRepository(StoreDiscount)
    private readonly discounts: Repository<StoreDiscount>,
    @InjectRepository(StoreShippingMethod)
    private readonly shipping: Repository<StoreShippingMethod>,
    @InjectRepository(Bank)
    private readonly banks: Repository<Bank>,
  ) {}

  async checkout(body: CheckoutDto, account: StoreAccount | null) {
    const cart = await this.carts.quote(body.cartId);
    if (!cart.items.length) throw new BadRequestException('Cart is empty');
    if (cart.couponError) throw new BadRequestException(cart.couponError);
    if (!cart.ready) {
      throw new BadRequestException('Update the cart. A product is unavailable or does not have enough stock');
    }
    const snapshot = await this.catalog.openCatalog();
    if (!snapshot.warehouse) throw new BadRequestException('Set the online warehouse before accepting orders');
    const method = await this.shipping.findOne({ where: { id: body.shippingMethodId ?? '', active: true } });
    if (!method) throw new BadRequestException('Choose a shipping method');
    const customer = await this.customer(body, account);
    const address = this.address(body);
    const totals = quoteTotals({
      subtotal: cart.totals.subtotal,
      discount: cart.coupon?.amount ?? 0,
      taxPercent: snapshot.settings.taxPercent,
      shipping: method.price,
    });
    const payNow = Boolean(body.payNow);
    let bankId: string | null = null;
    if (payNow && body.paymentMethod === 'bank') {
      if (!body.bankId) throw new BadRequestException('Choose a bank');
      const bank = await this.banks.findOne({ where: { id: body.bankId ?? '' } });
      if (!bank) throw new BadRequestException('Choose a bank');
      bankId = bank.id;
    }
    const noteLines = [
      'Online order',
      `Ship to: ${address.fullName}, ${address.line1}, ${address.city}, ${address.country}`,
      `Phone: ${address.phone}`,
      `Shipping: ${method.name} (${round2(method.price)})`,
      `Tax: ${totals.tax}`,
      `Payable: ${totals.payable} ${snapshot.settings.currency}`,
    ];
    const shopperNote = optionalText(body.notes);
    if (shopperNote) noteLines.push(shopperNote);

    const lines = cart.items.map((item) => {
      if (!item.product) throw new BadRequestException('Update the cart. A product is unavailable');
      return { productId: item.product.id, qty: item.qty, unitPrice: item.product.price, discount: 0, tax: 0, taxType: 'exclusive' as const };
    });
    const sale = await this.sales.create({
      partyId: customer.person.id,
      warehouseId: snapshot.warehouse.id,
      discount: totals.discount,
      paymentStatus: payNow ? 'paid' : 'pending',
      paymentMethod: payNow ? body.paymentMethod : null,
      bankId: payNow ? bankId : null,
      fulfillmentStatus: 'delivered',
      notes: noteLines.join('\n'),
      lines,
    });

    try {
      const now = new Date();
      const order = await this.orders.save({
        id: randomUUID(),
        saleId: sale.id,
        reference: sale.reference,
        personId: customer.person.id,
        email: customer.email,
        shippingMethodId: method.id,
        shippingName: method.name,
        shippingAmount: round2(method.price),
        discountCode: cart.coupon?.code ?? null,
        discountAmount: totals.discount,
        taxAmount: totals.tax,
        payable: totals.payable,
        paymentMethod: body.paymentMethod,
        paymentStatus: payNow ? 'paid' : 'pending',
        status: 'placed',
        address,
        notes: shopperNote,
        createdAt: now,
        updatedAt: now,
      });
      if (cart.coupon) {
        const updated = await this.discounts
          .createQueryBuilder()
          .update(StoreDiscount)
          .set({ usedCount: () => '"usedCount" + 1' })
          .where('code = :code', { code: cart.coupon.code })
          .andWhere('"usageLimit" IS NULL OR "usedCount" < "usageLimit"')
          .execute();
        if (!updated.affected) throw new BadRequestException('This code has been used up');
      }
      if (body.saveAddress && account) {
        const count = await this.addresses.count({ where: { personId: account.personId } });
        await this.addresses.save({
          id: randomUUID(),
          personId: account.personId,
          label: null,
          ...address,
          isDefault: count === 0,
          createdAt: now,
        });
      }
      await this.carts.clear(cart.id);
      return presentOrder(order, sale, snapshot);
    } catch (error) {
      await this.orders.delete({ saleId: sale.id });
      await this.sales.remove(sale.id);
      throw error;
    }
  }

  async placeLines(
    account: StoreAccount,
    input: { items: { productId: string; qty: number }[]; shippingMethodId?: string | null; notes?: string | null },
  ) {
    if (!input.items.length) throw new BadRequestException('Cart is empty');
    const snapshot = await this.catalog.openCatalog();
    if (!snapshot.warehouse) throw new BadRequestException('Set the online warehouse before accepting orders');
    const lines = input.items.map((item) => {
      const row = snapshot.rows.find(
        (candidate) => candidate.published && (candidate.item.id === item.productId || candidate.item.slug === item.productId),
      );
      if (!row) throw new NotFoundException('Product not found');
      const qty = round2(item.qty);
      if (!Number.isFinite(qty) || qty <= 0) throw new BadRequestException(`Quantity for ${row.item.name} must be greater than zero`);
      if (qty > row.item.availableQty + 0.001) {
        throw new BadRequestException(`${row.item.name} only has ${row.item.availableQty} available`);
      }
      return { product: row.item, qty, lineTotal: round2(round2(qty) * round2(row.item.price)) };
    });
    const methods = await this.shipping.find({ where: { active: true }, order: { sortOrder: 'ASC' } });
    const method = input.shippingMethodId
      ? methods.find((item) => item.id === input.shippingMethodId)
      : methods[0];
    if (!method) throw new BadRequestException('Choose a shipping method');
    const person = await this.people.findOne({ where: { id: account.personId } });
    if (!person) throw new NotFoundException('Customer not found');
    const subtotal = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
    const totals = quoteTotals({ subtotal, discount: 0, taxPercent: snapshot.settings.taxPercent, shipping: method.price });
    const address: StoreAddressSnapshot = {
      fullName: person.name,
      phone: person.phone?.trim() || '—',
      line1: 'Online store order',
      line2: null,
      city: 'Addis Ababa',
      region: null,
      country: 'Ethiopia',
      postalCode: null,
    };
    const shopperNote = optionalText(input.notes);
    const sale = await this.sales.create({
      partyId: person.id,
      warehouseId: snapshot.warehouse.id,
      discount: 0,
      paymentStatus: 'pending',
      paymentMethod: null,
      bankId: null,
      fulfillmentStatus: 'delivered',
      notes: ['Online order', `Ship to: ${address.fullName}`, `Phone: ${address.phone}`, shopperNote ?? ''].filter(Boolean).join('\n'),
      lines: lines.map((line) => ({ productId: line.product.id, qty: line.qty, unitPrice: line.product.price, discount: 0, tax: 0, taxType: 'exclusive' as const })),
    });
    try {
      const now = new Date();
      const order = await this.orders.save({
        id: randomUUID(),
        saleId: sale.id,
        reference: sale.reference,
        personId: person.id,
        email: account.email,
        shippingMethodId: method.id,
        shippingName: method.name,
        shippingAmount: round2(method.price),
        discountCode: null,
        discountAmount: 0,
        taxAmount: totals.tax,
        payable: totals.payable,
        paymentMethod: 'cash',
        paymentStatus: 'pending',
        status: 'placed',
        address,
        notes: shopperNote,
        createdAt: now,
        updatedAt: now,
      });
      return presentOrder(order, sale, snapshot);
    } catch (error) {
      await this.orders.delete({ saleId: sale.id });
      await this.sales.remove(sale.id);
      throw error;
    }
  }

  async lookup(reference: string, email: string | undefined, account: StoreAccount | null) {
    if (!reference?.trim()) throw new BadRequestException('Order reference is required');
    const order = await this.requireOwned(reference, email, account);
    return this.view(order);
  }

  async mine(account: StoreAccount) {
    const orders = await this.orders.find({ where: { personId: account.personId }, order: { createdAt: 'DESC' } });
    return this.views(orders);
  }

  async cancel(reference: string, email: string | undefined, account: StoreAccount | null) {
    const order = await this.requireOwned(reference, email, account);
    if (order.status !== 'placed' && order.status !== 'confirmed') {
      throw new BadRequestException(order.status === 'cancelled' ? 'This order is already cancelled' : 'This order has already shipped');
    }
    return this.cancelOrder(order);
  }

  async adminOrders() {
    const orders = await this.orders.find({ order: { createdAt: 'DESC' } });
    return this.views(orders);
  }

  async adminOrder(id: string) {
    const order = await this.orders.findOne({ where: { id } });
    if (!order) throw new NotFoundException('Order not found');
    return this.view(order);
  }

  async remove(id: string) {
    const order = await this.orders.findOne({ where: { id } });
    if (!order) throw new NotFoundException('Order not found');
    try {
      await this.sales.remove(order.saleId);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
    await this.restoreDiscount(order);
    await this.orders.delete({ id: order.id });
    return { deleted: true };
  }

  async setStatus(id: string, body: OrderStatusDto) {
    const order = await this.orders.findOne({ where: { id } });
    if (!order) throw new NotFoundException('Order not found');
    if (body.status === 'cancelled') return this.cancelOrder(order);
    if (order.status === 'cancelled') throw new BadRequestException('This order is cancelled');
    order.status = body.status;
    order.updatedAt = new Date();
    await this.orders.save(order);
    return this.view(order);
  }

  private async cancelOrder(order: StoreOrder) {
    if (order.status === 'cancelled') throw new BadRequestException('This order is already cancelled');
    const sale = await this.sales.findOne(order.saleId);
    if (sale.fulfillmentStatus === 'delivered') {
      await this.sales.update(order.saleId, {
        partyId: sale.partyId,
        warehouseId: sale.warehouseId,
        discount: sale.discount,
        fulfillmentStatus: 'pending',
        notes: sale.notes,
        date: sale.date,
        lines: sale.lines.map((line) => ({
          productId: line.productId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          discount: line.discount,
        })),
      });
    }
    await this.restoreDiscount(order);
    order.status = 'cancelled';
    order.updatedAt = new Date();
    await this.orders.save(order);
    return this.view(order);
  }

  private async restoreDiscount(order: StoreOrder) {
    if (order.status === 'cancelled' || !order.discountCode) return;
    const discount = await this.discounts
      .createQueryBuilder('discount')
      .where('LOWER(discount.code) = LOWER(:code)', { code: order.discountCode })
      .getOne();
    if (discount && discount.usedCount > 0) {
      discount.usedCount -= 1;
      await this.discounts.save(discount);
    }
  }

  private async customer(body: CheckoutDto, account: StoreAccount | null) {
    if (account) {
      const person = await this.people.findOne({ where: { id: account.personId } });
      if (!person) throw new NotFoundException('Customer not found');
      return { person, email: account.email };
    }
    if (!body.customer) throw new BadRequestException('Customer name and email are required');
    const email = body.customer.email.trim().toLowerCase();
    const name = requiredText(body.customer.name, 'Name');
    const phone = optionalText(body.customer.phone);
    const people = await this.people.find({ where: { role: 'customer' } });
    let person = people.find((item) => item.email?.toLowerCase() === email) ?? null;
    if (!person) {
      person = await this.people.save({
        id: randomUUID(),
        role: 'customer',
        name,
        phone,
        email,
        warehouseId: null,
        warehouseIds: [],
        allWarehouses: false,
        owner: false,
        permissionGroupId: null,
      });
    }
    return { person, email };
  }

  private address(body: CheckoutDto): StoreAddressSnapshot {
    return {
      fullName: requiredText(body.address.fullName, 'Full name'),
      phone: requiredText(body.address.phone, 'Phone'),
      line1: requiredText(body.address.line1, 'Address'),
      line2: optionalText(body.address.line2),
      city: requiredText(body.address.city, 'City'),
      region: optionalText(body.address.region),
      country: requiredText(body.address.country, 'Country'),
      postalCode: optionalText(body.address.postalCode),
    };
  }

  private async requireOwned(reference: string, email: string | undefined, account: StoreAccount | null) {
    const order = await this.orders.findOne({ where: { reference } });
    if (!order) throw new NotFoundException('Order not found');
    const owns = account?.personId === order.personId;
    const emailMatches = Boolean(email && email.trim().toLowerCase() === order.email.toLowerCase());
    if (!owns && !emailMatches) throw new NotFoundException('Order not found');
    return order;
  }

  private async view(order: StoreOrder) {
    const [sale, snapshot] = await Promise.all([this.sales.findOne(order.saleId), this.catalog.openCatalog()]);
    return presentOrder(order, sale, snapshot);
  }

  private async views(orders: StoreOrder[]) {
    if (!orders.length) return [];
    const [sales, snapshot] = await Promise.all([this.sales.findAll(), this.catalog.openCatalog()]);
    const byId = new Map(sales.map((sale) => [sale.id, sale]));
    return orders.filter((order) => byId.has(order.saleId)).map((order) => presentOrder(order, byId.get(order.saleId) as TradeView, snapshot));
  }
}

function presentOrder(order: StoreOrder, sale: TradeView, snapshot: CatalogSnapshot) {
  const merchandise = sale.grandTotal;
  const payable = round2(merchandise + Number(order.taxAmount) + Number(order.shippingAmount));
  return {
    id: order.id,
    reference: order.reference,
    saleId: order.saleId,
    warehouseId: sale.warehouseId,
    warehouseName: sale.warehouseName,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    customer: { id: order.personId, name: sale.partyName, email: order.email },
    shippingAddress: order.address,
    shipping: { id: order.shippingMethodId, name: order.shippingName, amount: order.shippingAmount },
    discountCode: order.discountCode,
    lines: sale.lines.map((line) => {
      const product = snapshot.rows.find((row) => row.item.id === line.productId)?.item;
      return {
        productId: line.productId,
        name: line.productName,
        code: line.productCode,
        slug: product?.slug ?? null,
        imageUrl: product?.imageUrl ?? null,
        qty: line.qty,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      };
    }),
    totals: {
      subtotal: sale.subtotal,
      discount: sale.discount,
      merchandise,
      tax: order.taxAmount,
      shipping: order.shippingAmount,
      payable,
      currency: snapshot.settings.currency,
      currencySymbol: snapshot.settings.currencySymbol,
    },
    notes: order.notes,
    createdAt: iso(order.createdAt),
  };
}
