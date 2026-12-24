import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { iso, round2 } from '../common/money.js';
import { currentTenantId } from '../tenancy/context.js';
import { optionalText, requiredText } from '../common/text.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import type { ReviewDto } from './dto.js';
import {
  StoreAccount,
  StoreBanner,
  StoreBrand,
  StoreCategory,
  StoreCollection,
  StoreCollectionProduct,
  StoreDiscount,
  StoreFeatured,
  StoreListing,
  StoreReview,
  StoreSetting,
  StoreShippingMethod,
} from './entities.js';
import { imagesOf, pageOf, uniqueSlug } from './format.js';

export type CatalogItem = {
  id: string;
  name: string;
  slug: string;
  code: string;
  genericName: string | null;
  unit: string;
  price: number;
  compareAtPrice: number | null;
  category: { name: string; slug: string } | null;
  brand: { name: string; slug: string } | null;
  images: string[];
  imageUrl: string | null;
  description: string | null;
  availableQty: number;
  inStock: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CategoryNode = {
  id: string | null;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  parentId: string | null;
  sortOrder: number;
  productCount: number;
  children: CategoryNode[];
};

export type ProductQuery = {
  q?: string;
  category?: string;
  brand?: string;
  collection?: string;
  minPrice?: string;
  maxPrice?: string;
  inStock?: string;
  featured?: string;
  sort?: string;
  page?: string;
  limit?: string;
};

type Row = {
  item: CatalogItem;
  published: boolean;
  categoryName: string | null;
  brandName: string | null;
  collectionOrder: Record<string, number>;
  featuredSort: number | null;
};

export type CatalogSnapshot = {
  settings: StoreSetting;
  warehouse: Warehouse | null;
  rows: Row[];
  categories: StoreCategory[];
  brands: StoreBrand[];
  collections: StoreCollection[];
};

const sorts = new Set(['newest', 'price_asc', 'price_desc', 'name']);

@Injectable()
export class CatalogService implements OnModuleInit {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Stock)
    private readonly stocks: Repository<Stock>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Bank)
    private readonly banks: Repository<Bank>,
    @InjectRepository(Person)
    private readonly people: Repository<Person>,
    @InjectRepository(StoreSetting)
    private readonly settings: Repository<StoreSetting>,
    @InjectRepository(StoreCategory)
    private readonly categoryRows: Repository<StoreCategory>,
    @InjectRepository(StoreBrand)
    private readonly brandRows: Repository<StoreBrand>,
    @InjectRepository(StoreCollection)
    private readonly collectionRows: Repository<StoreCollection>,
    @InjectRepository(StoreCollectionProduct)
    private readonly memberships: Repository<StoreCollectionProduct>,
    @InjectRepository(StoreDiscount)
    private readonly discounts: Repository<StoreDiscount>,
    @InjectRepository(StoreReview)
    private readonly reviews: Repository<StoreReview>,
    @InjectRepository(StoreFeatured)
    private readonly featuredRows: Repository<StoreFeatured>,
    @InjectRepository(StoreListing)
    private readonly listings: Repository<StoreListing>,
    @InjectRepository(StoreShippingMethod)
    private readonly shipping: Repository<StoreShippingMethod>,
    @InjectRepository(StoreBanner)
    private readonly banners: Repository<StoreBanner>,
  ) {}

  async onModuleInit() {
    await this.ensureSettings();
    const shipping = await this.shipping.count();
    if (shipping > 0) return;
    await this.shipping.save([
      {
        id: randomUUID(),
        name: 'Store pickup',
        description: 'Collect from the shop',
        price: 0,
        active: true,
        minDays: 0,
        maxDays: 0,
        sortOrder: 0,
      },
      {
        id: randomUUID(),
        name: 'Delivery',
        description: 'Deliver to the customer address. Set a price in store admin when you want to charge for it.',
        price: 0,
        active: true,
        minDays: 1,
        maxDays: 3,
        sortOrder: 1,
      },
    ]);
  }

  async openCatalog() {
    return this.load();
  }

  async settingsView() {
    const snapshot = await this.load();
    return this.presentSettings(snapshot.settings, snapshot.warehouse);
  }

  async home() {
    const snapshot = await this.load();
    const published = snapshot.rows.filter((row) => row.published);
    const featured = published
      .filter((row) => row.featuredSort !== null)
      .sort((left, right) => (left.featuredSort ?? 0) - (right.featuredSort ?? 0));
    const newest = [...published].sort(byNewest).slice(0, 8);
    const banners = await this.banners.find({ where: { active: true }, order: { sortOrder: 'ASC' } });
    return {
      settings: this.presentSettings(snapshot.settings, snapshot.warehouse),
      banners: banners.map(presentBanner),
      categories: this.categoryTree(snapshot, 'public'),
      brands: this.brandList(snapshot, 'public'),
      collections: this.collectionList(snapshot),
      featured: {
        source: featured.length ? 'configured' : 'latest',
        items: (featured.length ? featured : published.filter((row) => row.item.inStock).sort(byNewest).slice(0, 8)).map(
          (row) => row.item,
        ),
      },
      newest: newest.map((row) => row.item),
    };
  }

  async filters() {
    const snapshot = await this.load();
    const published = snapshot.rows.filter((row) => row.published);
    const tree = this.categoryTree(snapshot, 'public');
    const prices = published.map((row) => row.item.price);
    const units = new Map<string, number>();
    for (const row of published) units.set(row.item.unit, (units.get(row.item.unit) ?? 0) + 1);
    return {
      categories: flatten(tree).map((node) => ({ name: node.name, slug: node.slug, count: node.productCount })),
      brands: this.brandList(snapshot, 'public').map((brand) => ({
        name: brand.name,
        slug: brand.slug,
        count: brand.productCount,
      })),
      collections: this.collectionList(snapshot).map((collection) => ({
        name: collection.name,
        slug: collection.slug,
        count: collection.productCount,
      })),
      units: [...units].map(([name, count]) => ({ name, count })).sort((left, right) => left.name.localeCompare(right.name)),
      price: prices.length ? { min: round2(Math.min(...prices)), max: round2(Math.max(...prices)) } : { min: null, max: null },
      availability: {
        inStock: published.filter((row) => row.item.inStock).length,
        outOfStock: published.filter((row) => !row.item.inStock).length,
      },
    };
  }

  async listProducts(query: ProductQuery) {
    const snapshot = await this.load();
    return this.pack(snapshot, this.narrow(snapshot, snapshot.rows.filter((row) => row.published), query), query);
  }

  async featured() {
    const snapshot = await this.load();
    const published = snapshot.rows.filter((row) => row.published);
    const configured = published
      .filter((row) => row.featuredSort !== null)
      .sort((left, right) => (left.featuredSort ?? 0) - (right.featuredSort ?? 0));
    const items = configured.length
      ? configured
      : [...published].filter((row) => row.item.inStock).sort(byNewest).slice(0, 8);
    const page = items.length ? items : [...published].sort(byNewest).slice(0, 8);
    return {
      source: configured.length ? 'configured' : 'latest',
      currency: snapshot.settings.currency,
      currencySymbol: snapshot.settings.currencySymbol,
      items: page.map((row) => row.item),
    };
  }

  async product(idOrSlug: string) {
    const snapshot = await this.load();
    const row = this.findRow(snapshot, idOrSlug);
    if (!row?.published) throw new NotFoundException('Product not found');
    const reviews = await this.reviews.find({ where: { productId: row.item.id, published: true } });
    const related = snapshot.rows
      .filter(
        (candidate) =>
          candidate.published &&
          candidate.item.id !== row.item.id &&
          candidate.categoryName &&
          candidate.categoryName.toLowerCase() === row.categoryName?.toLowerCase(),
      )
      .sort((left, right) => Number(right.item.inStock) - Number(left.item.inStock) || byNewest(left, right))
      .slice(0, 8)
      .map((candidate) => candidate.item);
    const average = reviews.length
      ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) * 10) / 10
      : 0;
    return {
      currency: snapshot.settings.currency,
      currencySymbol: snapshot.settings.currencySymbol,
      warehouse: snapshot.warehouse ? { id: snapshot.warehouse.id, name: snapshot.warehouse.name } : null,
      product: {
        ...row.item,
        reviews: { average, count: reviews.length },
        related,
      },
    };
  }

  async categories() {
    const snapshot = await this.load();
    return this.categoryTree(snapshot, 'public');
  }

  async category(slug: string, query: ProductQuery) {
    const snapshot = await this.load();
    const tree = this.categoryTree(snapshot, 'public');
    const node = findNode(tree, slug);
    if (!node) throw new NotFoundException('Category not found');
    const names = namesOf(node);
    const rows = snapshot.rows.filter(
      (row) => row.published && row.categoryName && names.has(row.categoryName.toLowerCase()),
    );
    return { category: node, ...this.pack(snapshot, rows, query) };
  }

  async brands() {
    const snapshot = await this.load();
    return this.brandList(snapshot, 'public');
  }

  async brand(slug: string, query: ProductQuery) {
    const snapshot = await this.load();
    const brand = this.brandList(snapshot, 'public').find((item) => item.slug === slug);
    if (!brand) throw new NotFoundException('Brand not found');
    const rows = snapshot.rows.filter(
      (row) => row.published && row.brandName?.toLowerCase() === brand.name.toLowerCase(),
    );
    return { brand, ...this.pack(snapshot, rows, query) };
  }

  async collections() {
    const snapshot = await this.load();
    return this.collectionList(snapshot);
  }

  async collection(slug: string, query: ProductQuery) {
    const snapshot = await this.load();
    const collection = this.collectionList(snapshot).find((item) => item.slug === slug);
    if (!collection) throw new NotFoundException('Collection not found');
    const rows = snapshot.rows.filter((row) => row.published && row.collectionOrder[slug] !== undefined);
    return {
      collection,
      ...this.pack(snapshot, rows, query, (left, right) => (left.collectionOrder[slug] ?? 0) - (right.collectionOrder[slug] ?? 0)),
    };
  }

  async shippingMethods() {
    const methods = await this.shipping.find({ where: { active: true }, order: { sortOrder: 'ASC' } });
    return methods.map(presentShipping);
  }

  async paymentMethods() {
    const banks = await this.banks.find({ order: { name: 'ASC' } });
    return {
      methods: [
        { method: 'cash', label: 'Cash on delivery' },
        {
          method: 'bank',
          label: 'Bank transfer',
          banks: banks.map((bank) => ({ id: bank.id, name: bank.name, accountNumber: bank.accountNumber })),
        },
      ],
    };
  }

  async promotions() {
    const now = new Date();
    const rows = await this.discounts.find({ where: { listed: true, active: true }, order: { createdAt: 'DESC' } });
    return rows
      .filter((discount) => {
        if (discount.startsAt && discount.startsAt.getTime() > now.getTime()) return false;
        if (discount.endsAt && discount.endsAt.getTime() < now.getTime()) return false;
        if (discount.usageLimit !== null && discount.usedCount >= discount.usageLimit) return false;
        return true;
      })
      .map((discount) => ({
        id: discount.id,
        code: discount.code,
        name: discount.name,
        type: discount.type,
        value: discount.value,
        minSubtotal: discount.minSubtotal,
        endsAt: discount.endsAt ? iso(discount.endsAt) : null,
        category: discount.category,
        productId: discount.productId,
      }));
  }

  async productReviews(idOrSlug: string, page?: string, limit?: string) {
    const snapshot = await this.load();
    const row = this.findRow(snapshot, idOrSlug);
    if (!row?.published) throw new NotFoundException('Product not found');
    const reviews = await this.reviews.find({
      where: { productId: row.item.id, published: true },
      order: { createdAt: 'DESC' },
    });
    return { productId: row.item.id, ...pageOf(reviews.map(presentReview), page, limit) };
  }

  async addReview(idOrSlug: string, account: StoreAccount, body: ReviewDto) {
    const snapshot = await this.load();
    const row = this.findRow(snapshot, idOrSlug);
    if (!row?.published) throw new NotFoundException('Product not found');
    const person = await this.people.findOne({ where: { id: account.personId } });
    if (!person) throw new NotFoundException('Customer not found');
    const title = optionalText(body.title);
    const text = requiredText(body.body, 'Review');
    const existing = await this.reviews.findOne({ where: { productId: row.item.id, personId: person.id } });
    const saved = existing
      ? await this.reviews.save({
          ...existing,
          rating: body.rating,
          title,
          body: text,
          authorName: person.name,
          published: true,
        })
      : await this.reviews.save({
          id: randomUUID(),
          productId: row.item.id,
          personId: person.id,
          authorName: person.name,
          rating: body.rating,
          title,
          body: text,
          published: true,
          createdAt: new Date(),
        });
    return presentReview(saved);
  }

  async assertProducts(ids: string[]) {
    if (!ids.length) return;
    const products = await this.products.find();
    const known = new Set(products.map((product) => product.id));
    if (ids.some((id) => !known.has(id))) throw new BadRequestException('Choose a product that exists');
  }

  private async load(): Promise<CatalogSnapshot> {
    const [settings, products, stocks, warehouses, listings, featured, categories, brands, collections, memberships] =
      await Promise.all([
        this.ensureSettings(),
        this.products.find(),
        this.stocks.find(),
        this.warehouses.find(),
        this.listings.find(),
        this.featuredRows.find({ order: { sortOrder: 'ASC' } }),
        this.categoryRows.find(),
        this.brandRows.find(),
        this.collectionRows.find(),
        this.memberships.find(),
      ]);
    const warehouse = this.pickWarehouse(settings, warehouses);
    const stockQty = new Map<string, number>();
    if (warehouse) {
      for (const stock of stocks) {
        if (stock.warehouseId === warehouse.id) stockQty.set(stock.productId, round2(Number(stock.qty)));
      }
    }
    const listingByProduct = new Map(listings.map((listing) => [listing.productId, listing]));
    const featuredSort = new Map(featured.map((item, index) => [item.productId, index]));
    const categoryByName = new Map(categories.map((category) => [category.name.toLowerCase(), category]));
    const brandByName = new Map(brands.map((brand) => [brand.name.toLowerCase(), brand]));
    const categorySlugs = slugMap(
      categories.map((category) => ({ key: category.name, slug: category.slug })),
      products.map((product) => product.category),
    );
    const brandSlugs = slugMap(
      brands.map((brand) => ({ key: brand.name, slug: brand.slug })),
      products.map((product) => product.brand),
    );
    const productSlugs = new Map<string, string>();
    const taken = new Set<string>();
    for (const product of [...products].sort((left, right) => left.id.localeCompare(right.id))) {
      const slug = uniqueSlug(product.code || product.name, taken);
      taken.add(slug);
      productSlugs.set(product.id, slug);
    }
    const publishedCollections = new Map(collections.filter((collection) => collection.published).map((collection) => [collection.id, collection.slug]));
    const collectionOrder = new Map<string, Record<string, number>>();
    for (const membership of memberships) {
      const slug = publishedCollections.get(membership.collectionId);
      if (!slug) continue;
      const current = collectionOrder.get(membership.productId) ?? {};
      current[slug] = membership.sortOrder;
      collectionOrder.set(membership.productId, current);
    }
    const rows: Row[] = products.map((product) => {
      const listing = listingByProduct.get(product.id) ?? null;
      const categoryName = product.category?.trim() || null;
      const brandName = product.brand?.trim() || null;
      const categoryRow = categoryName ? categoryByName.get(categoryName.toLowerCase()) : undefined;
      const brandRow = brandName ? brandByName.get(brandName.toLowerCase()) : undefined;
      const hiddenCategory = Boolean(categoryRow && !categoryRow.published);
      const hiddenBrand = Boolean(brandRow && !brandRow.published);
      const published = (listing ? listing.published : true) && !hiddenCategory && !hiddenBrand;
      const availableQty = stockQty.get(product.id) ?? 0;
      const images = imagesOf(product);
      const categorySlug = categoryName ? categorySlugs.get(categoryName.toLowerCase()) ?? null : null;
      const brandSlug = brandName ? brandSlugs.get(brandName.toLowerCase()) ?? null : null;
      return {
        published,
        categoryName,
        brandName,
        collectionOrder: collectionOrder.get(product.id) ?? {},
        featuredSort: featuredSort.get(product.id) ?? (product.featured ? 1000 : null),
        item: {
          id: product.id,
          name: product.name,
          slug: productSlugs.get(product.id) ?? product.id,
          code: product.code,
          genericName: product.genericName,
          unit: product.unit,
          price: round2(product.price),
          compareAtPrice: listing?.compareAtPrice ?? null,
          category: categoryName && categorySlug ? { name: categoryName, slug: categorySlug } : null,
          brand: brandName && brandSlug ? { name: brandName, slug: brandSlug } : null,
          images,
          imageUrl: images[0] ?? null,
          description: listing?.description ?? product.note,
          availableQty,
          inStock: availableQty > 0,
          featured: featuredSort.has(product.id) || Boolean(product.featured),
          createdAt: iso(product.createdAt),
          updatedAt: iso(product.updatedAt),
        },
      };
    });
    return { settings, warehouse, rows, categories, brands, collections };
  }

  private async ensureSettings() {
    const [current] = await this.settings.find({ take: 1 });
    if (current) return current;
    const first = {
      id: currentTenantId() ?? 'default',
      storeName: 'Store',
      currency: 'ETB',
      currencySymbol: 'Br',
      supportEmail: null,
      taxPercent: 0,
      onlineWarehouseId: null,
    };
    try {
      return await this.settings.save(first);
    } catch (error) {
      // Two first visits at once: the other one has just saved these.
      const [saved] = await this.settings.find({ take: 1 });
      if (saved) return saved;
      throw error;
    }
  }

  private pickWarehouse(settings: StoreSetting, warehouses: Warehouse[]) {
    const wanted = settings.onlineWarehouseId || process.env.STORE_WAREHOUSE_ID || '';
    if (wanted) {
      const match = warehouses.find((warehouse) => warehouse.id === wanted);
      if (match) return match;
    }
    return warehouses.find((warehouse) => warehouse.name.toLowerCase().includes('store')) ?? warehouses[0] ?? null;
  }

  private presentSettings(settings: StoreSetting, warehouse: Warehouse | null) {
    return {
      storeName: settings.storeName,
      currency: settings.currency,
      currencySymbol: settings.currencySymbol,
      supportEmail: settings.supportEmail,
      taxPercent: settings.taxPercent,
      warehouse: warehouse ? { id: warehouse.id, name: warehouse.name } : null,
    };
  }

  private narrow(snapshot: CatalogSnapshot, rows: Row[], query: ProductQuery) {
    let next = rows;
    if (query.category) {
      const node = findNode(this.categoryTree(snapshot, 'public'), query.category);
      if (!node) return [];
      const names = namesOf(node);
      next = next.filter((row) => row.categoryName && names.has(row.categoryName.toLowerCase()));
    }
    if (query.brand) {
      const brand = this.brandList(snapshot, 'public').find((item) => item.slug === query.brand || item.name.toLowerCase() === query.brand?.toLowerCase());
      if (!brand) return [];
      next = next.filter((row) => row.brandName?.toLowerCase() === brand.name.toLowerCase());
    }
    if (query.collection) {
      const collection = this.collectionList(snapshot).find((item) => item.slug === query.collection);
      if (!collection) return [];
      next = next.filter((row) => row.collectionOrder[collection.slug] !== undefined);
    }
    return next;
  }

  private pack(snapshot: CatalogSnapshot, rows: Row[], query: ProductQuery, fallback?: (left: Row, right: Row) => number) {
    const filtered = this.applyCommon(rows, query);
    const sorted = query.sort ? sortRows(filtered, query.sort) : fallback ? [...filtered].sort(fallback) : sortRows(filtered, 'newest');
    return {
      currency: snapshot.settings.currency,
      currencySymbol: snapshot.settings.currencySymbol,
      warehouse: snapshot.warehouse ? { id: snapshot.warehouse.id, name: snapshot.warehouse.name } : null,
      ...pageOf(
        sorted.map((row) => row.item),
        query.page,
        query.limit,
      ),
    };
  }

  private applyCommon(rows: Row[], query: ProductQuery) {
    let next = rows;
    const needle = query.q?.trim().toLowerCase();
    if (needle) {
      next = next.filter((row) =>
        [row.item.name, row.item.code, row.item.genericName, row.categoryName, row.brandName, row.item.description]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(needle),
      );
    }
    if (query.minPrice !== undefined && query.minPrice !== '') {
      const min = Number(query.minPrice);
      if (!Number.isFinite(min)) throw new BadRequestException('minPrice must be a number');
      next = next.filter((row) => row.item.price + 0.001 >= min);
    }
    if (query.maxPrice !== undefined && query.maxPrice !== '') {
      const max = Number(query.maxPrice);
      if (!Number.isFinite(max)) throw new BadRequestException('maxPrice must be a number');
      next = next.filter((row) => row.item.price - 0.001 <= max);
    }
    if (query.inStock === 'true') next = next.filter((row) => row.item.inStock);
    if (query.inStock === 'false') next = next.filter((row) => !row.item.inStock);
    if (query.featured === 'true') next = next.filter((row) => row.item.featured);
    if (query.featured === 'false') next = next.filter((row) => !row.item.featured);
    return next;
  }

  private findRow(snapshot: CatalogSnapshot, idOrSlug: string) {
    return snapshot.rows.find((row) => row.item.id === idOrSlug || row.item.slug === idOrSlug) ?? null;
  }

  private categoryTree(snapshot: CatalogSnapshot, scope: 'public' | 'admin') {
    const counts = new Map<string, number>();
    for (const row of snapshot.rows) {
      if (!row.categoryName) continue;
      if (scope === 'public' && !row.published) continue;
      const key = row.categoryName.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const stored = snapshot.categories.filter((category) => scope === 'admin' || category.published);
    const taken = new Set(snapshot.categories.map((category) => category.slug));
    const nodes: CategoryNode[] = stored.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      imageUrl: category.imageUrl,
      parentId: category.parentId,
      sortOrder: category.sortOrder,
      productCount: counts.get(category.name.toLowerCase()) ?? 0,
      children: [],
    }));
    const known = new Set(snapshot.categories.map((category) => category.name.toLowerCase()));
    for (const [key, count] of counts) {
      if (known.has(key)) continue;
      const name = snapshot.rows.find((row) => row.categoryName?.toLowerCase() === key)?.categoryName ?? key;
      const slug = uniqueSlug(name, taken);
      taken.add(slug);
      nodes.push({
        id: null,
        name,
        slug,
        description: null,
        imageUrl: null,
        parentId: null,
        sortOrder: 0,
        productCount: count,
        children: [],
      });
    }
    return tree(nodes);
  }

  private brandList(snapshot: CatalogSnapshot, scope: 'public' | 'admin') {
    const counts = new Map<string, number>();
    for (const row of snapshot.rows) {
      if (!row.brandName) continue;
      if (scope === 'public' && !row.published) continue;
      const key = row.brandName.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const stored = snapshot.brands.filter((brand) => scope === 'admin' || brand.published);
    const taken = new Set(snapshot.brands.map((brand) => brand.slug));
    const brands = stored.map((brand) => ({
      id: brand.id as string | null,
      name: brand.name,
      slug: brand.slug,
      description: brand.description,
      imageUrl: brand.imageUrl,
      sortOrder: brand.sortOrder,
      productCount: counts.get(brand.name.toLowerCase()) ?? 0,
    }));
    const known = new Set(snapshot.brands.map((brand) => brand.name.toLowerCase()));
    for (const [key, count] of counts) {
      if (known.has(key)) continue;
      const name = snapshot.rows.find((row) => row.brandName?.toLowerCase() === key)?.brandName ?? key;
      const slug = uniqueSlug(name, taken);
      taken.add(slug);
      brands.push({
        id: null,
        name,
        slug,
        description: null,
        imageUrl: null,
        sortOrder: 0,
        productCount: count,
      });
    }
    return brands.sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name));
  }

  private collectionList(snapshot: CatalogSnapshot) {
    return snapshot.collections
      .filter((collection) => collection.published)
      .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name))
      .map((collection) => ({
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        description: collection.description,
        imageUrl: collection.imageUrl,
        sortOrder: collection.sortOrder,
        displayLimit: collection.displayLimit ?? 10,
        productCount: snapshot.rows.filter((row) => row.published && row.collectionOrder[collection.slug] !== undefined).length,
      }));
  }
}

function slugMap(stored: { key: string; slug: string }[], values: (string | null)[]) {
  const map = new Map<string, string>();
  const taken = new Set<string>();
  for (const item of stored) {
    map.set(item.key.toLowerCase(), item.slug);
    taken.add(item.slug);
  }
  const names = [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))].sort();
  for (const name of names) {
    const key = name.toLowerCase();
    if (map.has(key)) continue;
    const slug = uniqueSlug(name, taken);
    taken.add(slug);
    map.set(key, slug);
  }
  return map;
}

function tree(nodes: CategoryNode[]) {
  const byId = new Map(nodes.filter((node) => node.id).map((node) => [node.id as string, node]));
  const roots: CategoryNode[] = [];
  const sorted = [...nodes].sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name));
  for (const node of sorted) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  for (const root of roots) rollUp(root);
  return roots;
}

function rollUp(node: CategoryNode): number {
  const children = node.children.reduce((sum, child) => sum + rollUp(child), 0);
  node.productCount += children;
  return node.productCount;
}

function flatten(nodes: CategoryNode[]): CategoryNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

function findNode(nodes: CategoryNode[], slug: string): CategoryNode | null {
  for (const node of nodes) {
    if (node.slug === slug) return node;
    const child = findNode(node.children, slug);
    if (child) return child;
  }
  return null;
}

function namesOf(node: CategoryNode, into = new Set<string>()) {
  into.add(node.name.toLowerCase());
  for (const child of node.children) namesOf(child, into);
  return into;
}

function byNewest(left: Row, right: Row) {
  return right.item.updatedAt.localeCompare(left.item.updatedAt);
}

function sortRows(rows: Row[], sort: string | undefined) {
  const key = sort || 'newest';
  if (!sorts.has(key)) throw new BadRequestException('Sort must be newest, price_asc, price_desc, or name');
  const copy = [...rows];
  if (key === 'price_asc') copy.sort((left, right) => left.item.price - right.item.price);
  else if (key === 'price_desc') copy.sort((left, right) => right.item.price - left.item.price);
  else if (key === 'name') copy.sort((left, right) => left.item.name.localeCompare(right.item.name));
  else copy.sort(byNewest);
  return copy;
}

function presentReview(review: StoreReview) {
  return {
    id: review.id,
    productId: review.productId,
    authorName: review.authorName,
    rating: review.rating,
    title: review.title,
    body: review.body,
    createdAt: iso(review.createdAt),
  };
}

function presentBanner(banner: StoreBanner) {
  return {
    id: banner.id,
    title: banner.title,
    subtitle: banner.subtitle,
    imageUrl: banner.imageUrl,
    linkUrl: banner.linkUrl,
    sortOrder: banner.sortOrder,
  };
}

function presentShipping(method: StoreShippingMethod) {
  return {
    id: method.id,
    name: method.name,
    description: method.description,
    price: method.price,
    minDays: method.minDays,
    maxDays: method.maxDays,
  };
}
