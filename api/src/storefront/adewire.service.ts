import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { round2 } from '../common/money.js';
import { optionalText, requiredText } from '../common/text.js';
import { proformaPdf, publicAsset, storePages } from './adewire-format.js';
import { AccountService, shopperEmail } from './account.service.js';
import { CatalogService, type CatalogItem, type CategoryNode, type ProductQuery } from './catalog.service.js';
import { CheckoutService } from './checkout.service.js';
import { StoreAccount, StoreInquiry, StoreWishlist } from './entities.js';

type ShopQuery = {
  q?: string;
  collection?: string;
  category?: string;
  sort?: string;
  min?: string;
  max?: string;
  page?: string;
  per_page?: string;
};

@Injectable()
export class AdewireService {
  constructor(
    private readonly catalog: CatalogService,
    private readonly accounts: AccountService,
    private readonly salesCheckout: CheckoutService,
    @InjectRepository(StoreInquiry)
    private readonly inquiries: Repository<StoreInquiry>,
    @InjectRepository(StoreWishlist)
    private readonly wishlist: Repository<StoreWishlist>,
  ) {}

  async settings() {
    const view = await this.catalog.settingsView();
    const name = view.storeName === 'Store' ? 'Ade Wire' : view.storeName;
    return {
      store_name: name,
      tagline: 'Your Trusted Partner for Technology Solutions',
      currency_code: view.currency,
      currency_symbol: view.currencySymbol || 'Br',
      logo: null,
      favicon: null,
      email: view.supportEmail ?? '',
      phone: '',
      address: '',
      facebook: '',
      instagram: '',
      twitter: '',
      whatsapp: process.env.STORE_WHATSAPP?.trim() ?? '',
      telegram: process.env.STORE_TELEGRAM?.trim() ?? '',
      tiktok: '',
      youtube: '',
      homepage_lineup: [],
      footer_text: 'Prices and stock come from ZemenStock.',
      meta_title: name,
      meta_description: 'Shop products stocked in the Ade Wire online warehouse.',
    };
  }

  async home(origin: string) {
    const settings = await this.settings();
    const snapshot = await this.catalog.openCatalog();
    const banners = (await this.catalog.home()).banners.map((banner) => ({
      id: banner.id,
      title: banner.title,
      position: 'home',
      image: publicAsset(origin, banner.imageUrl),
      link: banner.linkUrl,
    }));
    const latest = [...snapshot.rows.filter((row) => row.published)].sort((left, right) =>
      right.item.updatedAt.localeCompare(left.item.updatedAt),
    );
    return {
      settings,
      banners,
      sections: [
        {
          type: 'collection' as const,
          title: 'Latest Products',
          products: latest.slice(0, 12).map((row) => this.card(row.item, origin, settings.currency_symbol)),
        },
      ],
    };
  }

  async shop(query: ShopQuery, origin: string) {
    const settings = await this.settings();
    const listed = await this.catalog.listProducts(await this.productQuery(query));
    const facets = await this.catalog.filters();
    return {
      data: listed.items.map((item) => this.card(item, origin, settings.currency_symbol)),
      meta: { total: listed.total, page: listed.page, pages: listed.pages, per_page: listed.limit },
      filters: {
        categories: facets.categories.map((category) => ({ id: category.slug, label: category.name })),
        price: {
          min: facets.price.min ?? 0,
          max: facets.price.max ?? 0,
          currency: settings.currency_symbol,
        },
      },
    };
  }

  async product(slug: string, origin: string) {
    const settings = await this.settings();
    const detail = await this.catalog.product(slug);
    const snapshot = await this.catalog.openCatalog();
    const row = snapshot.rows.find((item) => item.item.id === detail.product.id);
    const base = detail.product.compareAtPrice && detail.product.compareAtPrice > detail.product.price
      ? detail.product.compareAtPrice
      : detail.product.price;
    const discount = base > detail.product.price ? Math.round((1 - detail.product.price / base) * 100) : 0;
    const images = detail.product.images.map((url, index) => ({ id: index + 1, url: publicAsset(origin, url) as string }));
    return {
      id: detail.product.id,
      name: detail.product.name,
      slug: detail.product.slug,
      description: detail.product.description ?? '',
      note: detail.product.genericName ?? '',
      price: detail.product.price,
      base_price: base,
      currency: settings.currency_symbol,
      discount,
      discount_method: 'percent',
      tax_rate: settings ? (await this.catalog.settingsView()).taxPercent : 0,
      tax_method: 'exclusive',
      sku: detail.product.code,
      unit: detail.product.unit,
      category: detail.product.category?.name ?? null,
      brand: detail.product.brand ? { name: detail.product.brand.name, slug: detail.product.brand.slug } : null,
      image: publicAsset(origin, detail.product.imageUrl),
      images,
      variants: [],
      collections: Object.keys(row?.collectionOrder ?? {}),
      meta_title: detail.product.name,
      meta_description: (detail.product.description ?? detail.product.name).slice(0, 160),
      related: detail.product.related.map((item) => this.card(item, origin, settings.currency_symbol)),
    };
  }

  async search(q: string | undefined, limit: string | undefined, origin: string) {
    const needle = q?.trim() ?? '';
    if (!needle) return { suggestions: [] };
    const listed = await this.catalog.listProducts({ q: needle, limit: String(Math.min(20, Number(limit) || 8)), page: '1' });
    const collections = (await this.catalog.collections()).filter((collection) =>
      collection.name.toLowerCase().includes(needle.toLowerCase()),
    );
    const suggestions = [
      ...listed.items.map((item) => ({
        id: item.id,
        name: item.name,
        slug: item.slug,
        image: publicAsset(origin, item.imageUrl),
        price: item.price,
        type: 'product' as const,
      })),
      ...collections.map((collection) => ({
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        image: publicAsset(origin, collection.imageUrl),
        type: 'collection' as const,
      })),
    ];
    return { suggestions: suggestions.slice(0, Math.min(20, Number(limit) || 8)) };
  }

  async categories() {
    const tree = await this.catalog.categories();
    return { data: flatten(tree).map((category) => ({
      id: category.slug,
      name: category.name,
      slug: category.slug,
      icon: null,
      image: category.imageUrl,
      products_count: category.productCount,
    })) };
  }

  async collections() {
    const rows = await this.catalog.collections();
    return {
      data: rows.map((collection) => ({
        id: collection.id,
        title: collection.name,
        slug: collection.slug,
        description: collection.description ?? '',
        order: collection.sortOrder,
        limit: collection.displayLimit ?? 10,
        products_count: collection.productCount,
      })),
    };
  }

  async collection(slug: string, query: ShopQuery, origin: string) {
    const settings = await this.settings();
    const result = await this.catalog.collection(slug, await this.productQuery({ ...query, collection: undefined }));
    return {
      collection: {
        id: result.collection.id,
        title: result.collection.name,
        slug: result.collection.slug,
        description: result.collection.description ?? '',
        order: result.collection.sortOrder,
        limit: result.collection.displayLimit ?? 10,
      },
      data: result.items.map((item) => this.card(item, origin, settings.currency_symbol)),
      meta: { total: result.total, page: result.page, pages: result.pages, per_page: result.limit },
    };
  }

  async cartStock(items: { product_id?: string; product_variant_id?: string | null }[]) {
    const snapshot = await this.catalog.openCatalog();
    return {
      data: (items ?? []).map((item) => {
        const id = String(item.product_id ?? '');
        const row = snapshot.rows.find((candidate) => candidate.published && (candidate.item.id === id || candidate.item.slug === id));
        return {
          product_id: item.product_id,
          product_variant_id: item.product_variant_id ?? null,
          in_stock: Boolean(row?.item.inStock),
          qty: row?.item.availableQty ?? 0,
        };
      }),
    };
  }

  async shippingMethods() {
    const methods = await this.catalog.shippingMethods();
    return {
      data: methods.map((method) => ({
        id: method.id,
        name: method.name,
        description: method.description ?? '',
        price: method.price,
        free_above: null,
        estimated: method.minDays === method.maxDays ? `${method.minDays} day${method.minDays === 1 ? '' : 's'}` : `${method.minDays}–${method.maxDays} days`,
      })),
    };
  }

  page(slug: string) {
    const page = storePages[slug];
    if (!page) throw new NotFoundException('Page not found');
    return { id: slug, title: page.title, slug, content: page.content, created_at: '2026-01-01T00:00:00.000Z' };
  }

  async contact(body: { name?: string; email?: string; phone?: string; subject?: string; message?: string }) {
    const name = requiredText(body.name, 'Name');
    const message = requiredText(body.message, 'Message');
    await this.inquiries.save({
      id: randomUUID(),
      kind: 'contact',
      name,
      email: optionalText(body.email),
      phone: optionalText(body.phone),
      subject: optionalText(body.subject),
      message,
      createdAt: new Date(),
    });
    return { ok: true, message: 'Message sent' };
  }

  async newsletter(email: string | undefined) {
    const address = requiredText(email, 'Email').toLowerCase();
    if (!address.includes('@')) throw new BadRequestException('Enter a valid email');
    await this.inquiries.save({
      id: randomUUID(),
      kind: 'newsletter',
      name: null,
      email: address,
      phone: null,
      subject: null,
      message: null,
      createdAt: new Date(),
    });
    return { ok: true, message: 'Subscribed' };
  }

  async register(body: { name?: string; email?: string; phone?: string; password?: string; password_confirmation?: string }) {
    if ((body.password ?? '') !== (body.password_confirmation ?? '')) {
      throw new BadRequestException('Passwords do not match');
    }
    const session = await this.accounts.registerShopper(body);
    return { token: session.token, customer: this.customer(session.customer) };
  }

  async login(body: { login?: string; password?: string }) {
    const session = await this.accounts.loginShopper(body.login, body.password);
    return { token: session.token, customer: this.customer(session.customer) };
  }

  async me(account: StoreAccount) {
    return { customer: this.customer(await this.accounts.me(account)) };
  }

  async account(account: StoreAccount) {
    const customer = this.customer(await this.accounts.me(account));
    return { ...customer, address: '' };
  }

  async updateAccount(account: StoreAccount, body: { name?: string; email?: string; password?: string; password_confirmation?: string }) {
    if (body.password && body.password !== (body.password_confirmation ?? '')) {
      throw new BadRequestException('Passwords do not match');
    }
    await this.accounts.updateShopper(account, {
      name: body.name,
      email: body.email?.trim() ? body.email : undefined,
      password: body.password?.trim() ? body.password : undefined,
    });
    return { ok: true, message: 'Account updated' };
  }

  async orders(account: StoreAccount, query: { page?: string; per_page?: string; q?: string; status?: string }) {
    const rows = await this.salesCheckout.mine(account);
    const needle = query.q?.trim().toLowerCase();
    const filtered = rows.filter((order) => {
      const status = shopStatus(order.status);
      if (query.status && status !== query.status) return false;
      if (!needle) return true;
      return order.reference.toLowerCase().includes(needle);
    });
    const page = Math.max(1, Number(query.page) || 1);
    const perPage = Math.min(100, Math.max(1, Number(query.per_page) || 20));
    const slice = filtered.slice((page - 1) * perPage, page * perPage);
    return {
      data: slice.map((order) => ({
        id: order.id,
        ref: order.reference,
        status: shopStatus(order.status),
        total: order.totals.payable,
        date: order.createdAt.slice(0, 10),
        created_at: order.createdAt,
      })),
      meta: { total: filtered.length, page, pages: Math.max(1, Math.ceil(filtered.length / perPage) || 1) },
    };
  }

  async order(account: StoreAccount, id: string) {
    const rows = await this.salesCheckout.mine(account);
    const order = rows.find((item) => item.id === id || item.reference === id);
    if (!order) throw new NotFoundException('Order not found');
    return {
      id: order.id,
      ref: order.reference,
      status: shopStatus(order.status),
      total: order.totals.payable,
      date: order.createdAt.slice(0, 10),
      created_at: order.createdAt,
      warehouse: null,
      subtotal: order.totals.subtotal,
      shipping: order.totals.shipping,
      discount: order.totals.discount,
      items: order.lines.map((line) => ({
        id: line.productId,
        name: line.name,
        variant: null,
        qty: line.qty,
        price: line.unitPrice,
        subtotal: line.lineTotal,
      })),
    };
  }

  async placeCheckout(account: StoreAccount, body: { items?: { product_id?: string; qty?: number }[]; shipping_method_id?: string; order_notes?: string }) {
    const placed = await this.salesCheckout.placeLines(account, {
      items: (body.items ?? []).map((item) => ({ productId: String(item.product_id ?? ''), qty: Number(item.qty) })),
      shippingMethodId: body.shipping_method_id ? String(body.shipping_method_id) : null,
      notes: body.order_notes,
    });
    return {
      id: placed.id,
      ref: placed.reference,
      status: shopStatus(placed.status),
      total: placed.totals.payable,
      subtotal: placed.totals.subtotal,
      shipping: placed.totals.shipping,
    };
  }

  async wishlistFor(account: StoreAccount, origin: string) {
    const items = await this.accounts.listWishlist(account);
    return {
      data: items.map((item) => ({
        product_id: item.id,
        name: item.name,
        slug: item.slug,
        price: item.price,
        image: publicAsset(origin, item.imageUrl),
      })),
    };
  }

  async toggleWishlist(account: StoreAccount, productId: string | undefined) {
    const id = String(productId ?? '');
    if (!id) throw new BadRequestException('Choose a product');
    const current = await this.wishlist.find({ where: { personId: account.personId } });
    const snapshot = await this.catalog.openCatalog();
    const row = snapshot.rows.find((item) => item.published && (item.item.id === id || item.item.slug === id));
    if (!row) throw new NotFoundException('Product not found');
    const existing = current.find((item) => item.productId === row.item.id);
    if (existing) {
      await this.accounts.removeWishlist(account, row.item.id);
      return { added: false, product_id: row.item.id };
    }
    await this.accounts.addWishlist(account, { productId: row.item.id });
    return { added: true, product_id: row.item.id };
  }

  async proforma(body: { items?: { product_id?: string; qty?: number }[]; customer_name?: string; customer_phone?: string; customer_email?: string; notes?: string }) {
    const snapshot = await this.catalog.openCatalog();
    const settings = await this.settings();
    const lines = (body.items ?? []).map((item) => {
      const id = String(item.product_id ?? '');
      const row = snapshot.rows.find((candidate) => candidate.item.id === id || candidate.item.slug === id);
      if (!row) throw new NotFoundException('Product not found');
      const qty = round2(Number(item.qty));
      if (!Number.isFinite(qty) || qty <= 0) throw new BadRequestException('Quantity must be greater than zero');
      return { name: row.item.name, qty, price: row.item.price, total: round2(qty * row.item.price) };
    });
    if (!lines.length) throw new BadRequestException('Add at least one product');
    const subtotal = round2(lines.reduce((sum, line) => sum + line.total, 0));
    const text = [
      `${settings.store_name} proforma`,
      body.customer_name ? `Customer: ${body.customer_name}` : '',
      body.customer_phone ? `Phone: ${body.customer_phone}` : '',
      body.customer_email ? `Email: ${body.customer_email}` : '',
      '',
      ...lines.map((line) => `${line.name}  x${line.qty}  ${settings.currency_symbol} ${line.total.toFixed(2)}`),
      '',
      `Total ${settings.currency_symbol} ${subtotal.toFixed(2)}`,
      body.notes ? `Notes: ${body.notes}` : '',
      'This proforma is not a tax invoice.',
    ].filter((line) => line !== undefined);
    return proformaPdf(text);
  }

  private async productQuery(query: ShopQuery): Promise<ProductQuery> {
    const categories = flatten(await this.catalog.categories());
    const raw = query.category?.trim();
    const match = raw
      ? categories.find(
          (category) =>
            category.slug === raw ||
            category.name.toLowerCase() === raw.toLowerCase() ||
            category.id === raw,
        )
      : undefined;
    const sortMap: Record<string, string> = {
      latest: 'newest',
      newest: 'newest',
      price_asc: 'price_asc',
      price_desc: 'price_desc',
      name: 'name',
      name_asc: 'name',
    };
    return {
      q: query.q,
      collection: query.collection,
      category: raw ? (match?.slug ?? '__missing__') : undefined,
      minPrice: query.min,
      maxPrice: query.max,
      sort: query.sort ? sortMap[query.sort] ?? 'newest' : undefined,
      page: query.page,
      limit: query.per_page,
    };
  }

  private card(item: CatalogItem, origin: string, currency: string) {
    return {
      id: item.id,
      name: item.name,
      slug: item.slug,
      price: item.price,
      original_price: item.compareAtPrice && item.compareAtPrice > item.price ? item.compareAtPrice : undefined,
      image: publicAsset(origin, item.imageUrl),
      currency,
      in_stock: item.inStock,
      rating: 0,
      badges: item.featured ? ['Featured'] : [],
    };
  }

  private customer(customer: { id: string; name: string; email: string | null; phone: string | null }) {
    return {
      id: customer.id,
      name: customer.name,
      email: shopperEmail(customer.email),
      phone: customer.phone ?? '',
      status: 1,
    };
  }
}

function shopStatus(status: string) {
  if (status === 'cancelled') return 'cancelled';
  if (status === 'placed') return 'pending';
  return 'confirmed';
}

function flatten(nodes: CategoryNode[]): CategoryNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}
