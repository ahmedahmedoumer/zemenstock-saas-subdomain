import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { round2 } from '../common/money.js';
import { currentTenantId } from '../tenancy/context.js';
import { optionalText, requiredText } from '../common/text.js';
import { Product } from '../products/entities/product.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { CatalogService } from './catalog.service.js';
import type {
  BannerDto,
  BrandDto,
  CategoryDto,
  CollectionDto,
  CollectionProductsDto,
  DiscountDto,
  FeaturedDto,
  ListingDto,
  ModerateReviewDto,
  SettingsDto,
  ShippingDto,
} from './dto.js';
import {
  StoreBanner,
  StoreBrand,
  StoreCategory,
  StoreCollection,
  StoreCollectionProduct,
  StoreDiscount,
  StoreFeatured,
  StoreListing,
  StoreOrder,
  StoreReview,
  StoreSetting,
  StoreShippingMethod,
} from './entities.js';
import { collectionMemberships, collectionSlug, slugify, uniqueSlug } from './format.js';

@Injectable()
export class AdminService {
  constructor(
    private readonly catalog: CatalogService,
    private readonly config: ConfigService,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(StoreCategory)
    private readonly categories: Repository<StoreCategory>,
    @InjectRepository(StoreBrand)
    private readonly brands: Repository<StoreBrand>,
    @InjectRepository(StoreCollection)
    private readonly collections: Repository<StoreCollection>,
    @InjectRepository(StoreCollectionProduct)
    private readonly memberships: Repository<StoreCollectionProduct>,
    @InjectRepository(StoreDiscount)
    private readonly discounts: Repository<StoreDiscount>,
    @InjectRepository(StoreFeatured)
    private readonly featured: Repository<StoreFeatured>,
    @InjectRepository(StoreListing)
    private readonly listings: Repository<StoreListing>,
    @InjectRepository(StoreReview)
    private readonly reviews: Repository<StoreReview>,
    @InjectRepository(StoreBanner)
    private readonly banners: Repository<StoreBanner>,
    @InjectRepository(StoreShippingMethod)
    private readonly shipping: Repository<StoreShippingMethod>,
    @InjectRepository(StoreSetting)
    private readonly settings: Repository<StoreSetting>,
    @InjectRepository(StoreOrder)
    private readonly orders: Repository<StoreOrder>,
  ) {}

  async overview() {
    const snapshot = await this.catalog.openCatalog();
    const [discounts, reviews, orders, banners] = await Promise.all([
      this.discounts.count(),
      this.reviews.count(),
      this.orders.count(),
      this.banners.count(),
    ]);
    return {
      adminProtected: Boolean(this.config.get<string>('STOREFRONT_ADMIN_KEY')?.trim()),
      settings: await this.catalog.settingsView(),
      counts: {
        products: snapshot.rows.length,
        publishedProducts: snapshot.rows.filter((row) => row.published).length,
        categories: snapshot.categories.length,
        brands: snapshot.brands.length,
        collections: snapshot.collections.length,
        discounts,
        reviews,
        orders,
        banners,
      },
    };
  }

  async sync() {
    const products = await this.products.find();
    const categories = await this.categories.find();
    const brands = await this.brands.find();
    let categoriesCreated = 0;
    let brandsCreated = 0;
    const categoryNames = new Set(categories.map((category) => category.name.toLowerCase()));
    const categorySlugs = new Set(categories.map((category) => category.slug));
    for (const name of distinct(products.map((product) => product.category))) {
      if (categoryNames.has(name.toLowerCase())) continue;
      const slug = uniqueSlug(name, categorySlugs);
      categorySlugs.add(slug);
      categoryNames.add(name.toLowerCase());
      await this.categories.save({
        id: randomUUID(),
        name,
        slug,
        description: null,
        imageUrl: null,
        parentId: null,
        sortOrder: 0,
        published: true,
        createdAt: new Date(),
      });
      categoriesCreated += 1;
    }
    const brandNames = new Set(brands.map((brand) => brand.name.toLowerCase()));
    const brandSlugs = new Set(brands.map((brand) => brand.slug));
    for (const name of distinct(products.map((product) => product.brand))) {
      if (brandNames.has(name.toLowerCase())) continue;
      const slug = uniqueSlug(name, brandSlugs);
      brandSlugs.add(slug);
      brandNames.add(name.toLowerCase());
      await this.brands.save({
        id: randomUUID(),
        name,
        slug,
        description: null,
        imageUrl: null,
        sortOrder: 0,
        published: true,
        createdAt: new Date(),
      });
      brandsCreated += 1;
    }
    return { categoriesCreated, brandsCreated };
  }

  async listProducts() {
    const snapshot = await this.catalog.openCatalog();
    return snapshot.rows.map((row) => ({ ...row.item, published: row.published }));
  }

  async updateListing(productId: string, body: ListingDto) {
    await this.catalog.assertProducts([productId]);
    const current =
      (await this.listings.findOne({ where: { productId } })) ??
      this.listings.create({ productId, published: true, description: null, compareAtPrice: null });
    if (body.published !== undefined) current.published = body.published;
    if (body.description !== undefined) current.description = optionalText(body.description);
    if (body.compareAtPrice !== undefined) {
      current.compareAtPrice = body.compareAtPrice === null ? null : round2(body.compareAtPrice);
    }
    return this.listings.save(current);
  }

  async listCategories() {
    const [stored, products] = await Promise.all([
      this.categories.find({ order: { sortOrder: 'ASC', name: 'ASC' } }),
      this.products.find(),
    ]);
    const virtual = distinct(products.map((product) => product.category)).filter(
      (name) => !stored.some((category) => category.name.toLowerCase() === name.toLowerCase()),
    );
    return { categories: stored, virtual };
  }

  async createCategory(body: CategoryDto) {
    const name = requiredText(body.name, 'Name');
    const existing = await this.categories.find();
    if (existing.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('A category with this name already exists');
    }
    await this.assertParent(body.parentId, null, existing);
    return this.categories.save({
      id: randomUUID(),
      name,
      slug: uniqueSlug(name, new Set(existing.map((category) => category.slug))),
      description: optionalText(body.description),
      imageUrl: optionalText(body.imageUrl),
      parentId: body.parentId || null,
      sortOrder: body.sortOrder ?? 0,
      published: body.published ?? true,
      createdAt: new Date(),
    });
  }

  async updateCategory(id: string, body: CategoryDto) {
    const current = await this.requireCategory(id);
    const existing = await this.categories.find();
    const name = requiredText(body.name, 'Name');
    if (existing.some((category) => category.id !== id && category.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('A category with this name already exists');
    }
    await this.assertParent(body.parentId, id, existing);
    if (name.toLowerCase() !== current.name.toLowerCase()) {
      await this.renameProducts('category', current.name, name);
      current.slug = uniqueSlug(name, new Set(existing.filter((category) => category.id !== id).map((category) => category.slug)));
    }
    current.name = name;
    if (body.description !== undefined) current.description = optionalText(body.description);
    if (body.imageUrl !== undefined) current.imageUrl = optionalText(body.imageUrl);
    if (body.parentId !== undefined) current.parentId = body.parentId || null;
    if (body.sortOrder !== undefined) current.sortOrder = body.sortOrder;
    if (body.published !== undefined) current.published = body.published;
    return this.categories.save(current);
  }

  async removeCategory(id: string) {
    const current = await this.requireCategory(id);
    const products = await this.products.find();
    if (products.some((product) => product.category?.toLowerCase() === current.name.toLowerCase())) {
      throw new BadRequestException('Products still use this category. Change those products first.');
    }
    const child = await this.categories.findOne({ where: { parentId: id } });
    if (child) throw new BadRequestException('Remove child categories first');
    await this.categories.delete({ id });
    return { deleted: true };
  }

  async listBrands() {
    const [stored, products] = await Promise.all([
      this.brands.find({ order: { sortOrder: 'ASC', name: 'ASC' } }),
      this.products.find(),
    ]);
    const virtual = distinct(products.map((product) => product.brand)).filter(
      (name) => !stored.some((brand) => brand.name.toLowerCase() === name.toLowerCase()),
    );
    return { brands: stored, virtual };
  }

  async createBrand(body: BrandDto) {
    const name = requiredText(body.name, 'Name');
    const existing = await this.brands.find();
    if (existing.some((brand) => brand.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('A brand with this name already exists');
    }
    return this.brands.save({
      id: randomUUID(),
      name,
      slug: uniqueSlug(name, new Set(existing.map((brand) => brand.slug))),
      description: optionalText(body.description),
      imageUrl: optionalText(body.imageUrl),
      sortOrder: body.sortOrder ?? 0,
      published: body.published ?? true,
      createdAt: new Date(),
    });
  }

  async updateBrand(id: string, body: BrandDto) {
    const current = await this.requireBrand(id);
    const existing = await this.brands.find();
    const name = requiredText(body.name, 'Name');
    if (existing.some((brand) => brand.id !== id && brand.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('A brand with this name already exists');
    }
    if (name.toLowerCase() !== current.name.toLowerCase()) {
      await this.renameProducts('brand', current.name, name);
      current.slug = uniqueSlug(name, new Set(existing.filter((brand) => brand.id !== id).map((brand) => brand.slug)));
    }
    current.name = name;
    if (body.description !== undefined) current.description = optionalText(body.description);
    if (body.imageUrl !== undefined) current.imageUrl = optionalText(body.imageUrl);
    if (body.sortOrder !== undefined) current.sortOrder = body.sortOrder;
    if (body.published !== undefined) current.published = body.published;
    return this.brands.save(current);
  }

  async removeBrand(id: string) {
    const current = await this.requireBrand(id);
    const products = await this.products.find();
    if (products.some((product) => product.brand?.toLowerCase() === current.name.toLowerCase())) {
      throw new BadRequestException('Products still use this brand. Change those products first.');
    }
    await this.brands.delete({ id });
    return { deleted: true };
  }

  async listCollections() {
    const [collections, memberships] = await Promise.all([
      this.collections.find({ order: { sortOrder: 'ASC', name: 'ASC' } }),
      this.memberships.find(),
    ]);
    return collections.map((collection) => {
      const products = memberships
        .filter((item) => item.collectionId === collection.id)
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map((item) => ({ productId: item.productId, sortOrder: item.sortOrder }));
      return {
        ...collection,
        displayLimit: collection.displayLimit ?? 10,
        products,
        productIds: products.map((item) => item.productId),
      };
    });
  }

  async createCollection(body: CollectionDto) {
    const name = requiredText(body.name, 'Title');
    const existing = await this.collections.find();
    if (existing.some((collection) => collection.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('A collection with this title already exists');
    }
    const taken = new Set(existing.map((collection) => collection.slug));
    const slug = collectionSlug(optionalText(body.slug), name, taken);
    if (!slug) throw new ConflictException('A collection with this slug already exists');
    const saved = await this.collections.save({
      id: randomUUID(),
      name,
      slug,
      description: optionalText(body.description),
      imageUrl: optionalText(body.imageUrl),
      sortOrder: body.sortOrder ?? 0,
      displayLimit: this.collectionLimit(body.displayLimit),
      published: body.published ?? true,
      createdAt: new Date(),
    });
    const products = this.membershipInput(body);
    if (products) await this.replaceProducts(saved.id, products);
    return this.oneCollection(saved.id);
  }

  async updateCollection(id: string, body: CollectionDto) {
    const current = await this.requireCollection(id);
    const existing = await this.collections.find();
    const name = requiredText(body.name, 'Title');
    if (existing.some((collection) => collection.id !== id && collection.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('A collection with this title already exists');
    }
    const taken = new Set(existing.filter((collection) => collection.id !== id).map((collection) => collection.slug));
    if (body.slug !== undefined) {
      const slug = collectionSlug(optionalText(body.slug), name, taken);
      if (!slug) throw new ConflictException('A collection with this slug already exists');
      current.slug = slug;
    }
    current.name = name;
    if (body.description !== undefined) current.description = optionalText(body.description);
    if (body.imageUrl !== undefined) current.imageUrl = optionalText(body.imageUrl);
    if (body.sortOrder !== undefined) current.sortOrder = body.sortOrder;
    if (body.displayLimit !== undefined) current.displayLimit = this.collectionLimit(body.displayLimit);
    if (body.published !== undefined) current.published = body.published;
    await this.collections.save(current);
    const products = this.membershipInput(body);
    if (products) await this.replaceProducts(id, products);
    return this.oneCollection(id);
  }

  async replaceCollectionProducts(id: string, body: CollectionProductsDto) {
    await this.requireCollection(id);
    await this.replaceProducts(
      id,
      collectionMemberships(body.productIds.map((productId, index) => ({ productId, sortOrder: index + 1 }))),
    );
    return this.oneCollection(id);
  }

  async removeCollection(id: string) {
    await this.requireCollection(id);
    await this.memberships.delete({ collectionId: id });
    await this.collections.delete({ id });
    return { deleted: true };
  }

  async listDiscounts() {
    return this.discounts.find({ order: { createdAt: 'DESC' } });
  }

  async createDiscount(body: DiscountDto) {
    const parsed = await this.parseDiscount(body);
    return this.discounts.save({ id: randomUUID(), ...parsed, usedCount: 0, createdAt: new Date() });
  }

  async updateDiscount(id: string, body: DiscountDto) {
    const current = await this.discounts.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Discount not found');
    const parsed = await this.parseDiscount(body, current);
    Object.assign(current, parsed);
    return this.discounts.save(current);
  }

  async removeDiscount(id: string) {
    const current = await this.discounts.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Discount not found');
    await this.discounts.delete({ id });
    return { deleted: true };
  }

  async featuredList() {
    return this.featured.find({ order: { sortOrder: 'ASC' } });
  }

  async setFeatured(body: FeaturedDto) {
    const ids = [...new Set(body.items.map((item) => item.productId))];
    await this.catalog.assertProducts(ids);
    await this.featured.clear();
    if (body.items.length) {
      await this.featured.save(
        body.items.map((item, index) => ({
          id: randomUUID(),
          productId: item.productId,
          sortOrder: item.sortOrder ?? index,
        })),
      );
    }
    return this.featuredList();
  }

  async listReviews(productId?: string) {
    const rows = await this.reviews.find({
      where: productId ? { productId } : {},
      order: { createdAt: 'DESC' },
    });
    return rows.map((review) => ({
      id: review.id,
      productId: review.productId,
      personId: review.personId,
      authorName: review.authorName,
      rating: review.rating,
      title: review.title,
      body: review.body,
      published: review.published,
      createdAt: review.createdAt,
    }));
  }

  async moderateReview(id: string, body: ModerateReviewDto) {
    const review = await this.reviews.findOne({ where: { id } });
    if (!review) throw new NotFoundException('Review not found');
    review.published = body.published;
    return this.reviews.save(review);
  }

  async removeReview(id: string) {
    const review = await this.reviews.findOne({ where: { id } });
    if (!review) throw new NotFoundException('Review not found');
    await this.reviews.delete({ id });
    return { deleted: true };
  }

  async listBanners() {
    return this.banners.find({ order: { sortOrder: 'ASC' } });
  }

  async createBanner(body: BannerDto) {
    return this.banners.save({
      id: randomUUID(),
      title: requiredText(body.title, 'Title'),
      subtitle: optionalText(body.subtitle),
      imageUrl: optionalText(body.imageUrl),
      linkUrl: optionalText(body.linkUrl),
      sortOrder: body.sortOrder ?? 0,
      active: body.active ?? true,
    });
  }

  async updateBanner(id: string, body: BannerDto) {
    const current = await this.banners.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Banner not found');
    current.title = requiredText(body.title, 'Title');
    if (body.subtitle !== undefined) current.subtitle = optionalText(body.subtitle);
    if (body.imageUrl !== undefined) current.imageUrl = optionalText(body.imageUrl);
    if (body.linkUrl !== undefined) current.linkUrl = optionalText(body.linkUrl);
    if (body.sortOrder !== undefined) current.sortOrder = body.sortOrder;
    if (body.active !== undefined) current.active = body.active;
    return this.banners.save(current);
  }

  async removeBanner(id: string) {
    const current = await this.banners.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Banner not found');
    await this.banners.delete({ id });
    return { deleted: true };
  }

  async shippingMethods() {
    return this.shipping.find({ order: { sortOrder: 'ASC' } });
  }

  async createShipping(body: ShippingDto) {
    return this.shipping.save({
      id: randomUUID(),
      name: requiredText(body.name, 'Name'),
      description: optionalText(body.description),
      price: round2(body.price),
      active: body.active ?? true,
      minDays: body.minDays ?? 0,
      maxDays: body.maxDays ?? 0,
      sortOrder: body.sortOrder ?? 0,
    });
  }

  async updateShipping(id: string, body: ShippingDto) {
    const current = await this.shipping.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Shipping method not found');
    current.name = requiredText(body.name, 'Name');
    if (body.description !== undefined) current.description = optionalText(body.description);
    current.price = round2(body.price);
    if (body.active !== undefined) current.active = body.active;
    if (body.minDays !== undefined) current.minDays = body.minDays;
    if (body.maxDays !== undefined) current.maxDays = body.maxDays;
    if (body.sortOrder !== undefined) current.sortOrder = body.sortOrder;
    return this.shipping.save(current);
  }

  async removeShipping(id: string) {
    const current = await this.shipping.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Shipping method not found');
    await this.shipping.delete({ id });
    return { deleted: true };
  }

  async updateSettings(body: SettingsDto) {
    const settings = (await this.settings.find({ take: 1 }))[0] ?? await this.settings.save({
      id: currentTenantId() ?? randomUUID(),
      storeName: 'Store',
      currency: 'ETB',
      currencySymbol: 'Br',
      supportEmail: null,
      taxPercent: 0,
      onlineWarehouseId: null,
    });
    if (body.storeName !== undefined) settings.storeName = requiredText(body.storeName, 'Store name');
    if (body.currency !== undefined) settings.currency = requiredText(body.currency, 'Currency');
    if (body.currencySymbol !== undefined) settings.currencySymbol = requiredText(body.currencySymbol, 'Currency symbol');
    if (body.supportEmail !== undefined) settings.supportEmail = optionalText(body.supportEmail);
    if (body.taxPercent !== undefined) settings.taxPercent = round2(body.taxPercent);
    if (body.onlineWarehouseId !== undefined) {
      if (!body.onlineWarehouseId) settings.onlineWarehouseId = null;
      else {
        const warehouse = await this.warehouses.findOne({ where: { id: body.onlineWarehouseId ?? '' } });
        if (!warehouse) throw new BadRequestException('Choose a warehouse');
        settings.onlineWarehouseId = warehouse.id;
      }
    }
    await this.settings.save(settings);
    return this.catalog.settingsView();
  }

  private async parseDiscount(body: DiscountDto, current?: StoreDiscount) {
    const code = requiredText(body.code, 'Code').toUpperCase();
    const name = requiredText(body.name, 'Name');
    if (body.type === 'percent' && body.value > 100) {
      throw new BadRequestException('Percent discount cannot be more than 100');
    }
    const productId = body.productId === undefined ? (current?.productId ?? null) : optionalText(body.productId);
    const categoryInput = body.category === undefined ? current?.category : optionalText(body.category);
    if (productId && categoryInput) throw new BadRequestException('Choose a product or a category, not both');
    if (productId) await this.catalog.assertProducts([productId]);
    const category = categoryInput ? await this.resolveCategory(categoryInput) : null;
    const startsAt = body.startsAt === undefined ? current?.startsAt : parseWhen(body.startsAt, 'Start date');
    const endsAt = body.endsAt === undefined ? current?.endsAt : parseWhen(body.endsAt, 'End date');
    if (startsAt && endsAt && startsAt.getTime() > endsAt.getTime()) {
      throw new BadRequestException('The end date must be after the start date');
    }
    const existing = await this.discounts.find();
    if (existing.some((discount) => discount.id !== current?.id && discount.code.toLowerCase() === code.toLowerCase())) {
      throw new ConflictException('A discount with this code already exists');
    }
    return {
      code,
      name,
      type: body.type,
      value: round2(body.value),
      minSubtotal:
        body.minSubtotal === undefined
          ? (current?.minSubtotal ?? null)
          : body.minSubtotal === null
            ? null
            : round2(body.minSubtotal),
      startsAt: startsAt ?? null,
      endsAt: endsAt ?? null,
      active: body.active === undefined ? (current?.active ?? true) : body.active,
      listed: body.listed === undefined ? (current?.listed ?? false) : body.listed,
      usageLimit: body.usageLimit === undefined ? (current?.usageLimit ?? null) : body.usageLimit,
      productId,
      category,
    };
  }

  private async resolveCategory(value: string) {
    const [categories, products] = await Promise.all([this.categories.find(), this.products.find()]);
    const stored = categories.find((category) => category.slug === value || category.name.toLowerCase() === value.toLowerCase());
    if (stored) return stored.name;
    const names = distinct(products.map((product) => product.category));
    const match = names.find((name) => name.toLowerCase() === value.toLowerCase() || slugify(name) === slugify(value));
    if (!match) throw new BadRequestException('Choose a category that exists');
    return match;
  }

  private collectionLimit(value: number | undefined) {
    const limit = value ?? 10;
    if (!Number.isInteger(limit) || limit < 1 || limit > 48) {
      throw new BadRequestException('Limit must be a whole number from 1 to 48');
    }
    return limit;
  }

  private membershipInput(body: CollectionDto) {
    if (body.products) return collectionMemberships(body.products);
    if (body.productIds) {
      return collectionMemberships(body.productIds.map((productId, index) => ({ productId, sortOrder: index + 1 })));
    }
    return null;
  }

  private async replaceProducts(collectionId: string, items: { productId: string; sortOrder: number }[]) {
    await this.catalog.assertProducts(items.map((item) => item.productId));
    await this.memberships.delete({ collectionId });
    if (!items.length) return;
    await this.memberships.save(
      items.map((item) => ({
        id: randomUUID(),
        collectionId,
        productId: item.productId,
        sortOrder: item.sortOrder,
      })),
    );
  }

  private async oneCollection(id: string) {
    const collections = await this.listCollections();
    const collection = collections.find((item) => item.id === id);
    if (!collection) throw new NotFoundException('Collection not found');
    return collection;
  }

  private async renameProducts(field: 'category' | 'brand', from: string, to: string) {
    const products = await this.products.find();
    const now = new Date();
    for (const product of products) {
      if (product[field]?.toLowerCase() !== from.toLowerCase()) continue;
      product[field] = to;
      product.updatedAt = now;
      await this.products.save(product);
    }
  }

  private async assertParent(parentId: string | null | undefined, id: string | null, existing: StoreCategory[]) {
    if (!parentId) return;
    if (parentId === id) throw new BadRequestException('A category cannot be its own parent');
    if (!existing.some((category) => category.id === parentId)) {
      throw new BadRequestException('Choose a parent category');
    }
  }

  private async requireCategory(id: string) {
    const category = await this.categories.findOne({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  private async requireBrand(id: string) {
    const brand = await this.brands.findOne({ where: { id } });
    if (!brand) throw new NotFoundException('Brand not found');
    return brand;
  }

  private async requireCollection(id: string) {
    const collection = await this.collections.findOne({ where: { id } });
    if (!collection) throw new NotFoundException('Collection not found');
    return collection;
  }
}

function distinct(values: (string | null | undefined)[]) {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const value of values) {
    const name = value?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

function parseWhen(value: string | null | undefined, label: string) {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestException(`${label} must be a date`);
  return date;
}
