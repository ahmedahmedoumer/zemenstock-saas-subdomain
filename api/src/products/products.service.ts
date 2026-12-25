import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, extname, join } from 'node:path';
import { type EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { assertWarehouse } from '../access/policy.js';
import { contains, groupBy } from '../common/lookup.js';
import { iso, round2 } from '../common/money.js';
import { inOneTransaction } from '../common/one-transaction.js';
import { headerKey, readTabular } from '../common/sheet.js';
import { nameStockSource, stockTotal } from '../common/stock.js';
import { pageResult, resolvePagination, wantsPage } from '../common/pagination.js';
import { optionalText, requiredText } from '../common/text.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { AdjustmentLine } from '../adjustments/entities/adjustment-line.entity.js';
import { PurchaseLine } from '../purchases/entities/purchase-line.entity.js';
import { QuotationLine } from '../quotations/entities/quotation-line.entity.js';
import { SaleLine } from '../sales/entities/sale-line.entity.js';
import { currentTenantId } from '../tenancy/context.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { ProductFormDto } from './dto/product-form.dto.js';
import { ProductsQueryDto } from './dto/products-query.dto.js';
import { Product } from './entities/product.entity.js';
import { Stock } from './entities/stock.entity.js';

export type UploadedImage = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

/** A product nobody sorted goes here. Every stock starts with both. */
export const GENERAL_CATEGORY = 'General Category';
export const GENERAL_BRAND = 'General Brand';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Stock)
    private readonly stocks: Repository<Stock>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(PurchaseLine)
    private readonly purchaseLines: Repository<PurchaseLine>,
    @InjectRepository(SaleLine)
    private readonly saleLines: Repository<SaleLine>,
    @InjectRepository(AdjustmentLine)
    private readonly adjustmentLines: Repository<AdjustmentLine>,
    @InjectRepository(QuotationLine)
    private readonly quotationLines: Repository<QuotationLine>,
    private readonly entitlements: EntitlementsService,
  ) {}

  listViews(warehouseId?: string) {
    return this.list({ warehouseId });
  }

  async findAll(query: ProductsQueryDto = {}) {
    if (!wantsPage(query)) return this.list(query);
    const { page, limit, skip } = resolvePagination(query);
    const [products, total] = await this.search(query).skip(skip).take(limit).getManyAndCount();
    return pageResult(await this.views(products), total, page, limit);
  }

  private async list(query: ProductsQueryDto) {
    return this.views(await this.search(query).getMany());
  }

  private search(query: ProductsQueryDto) {
    const search = this.products.createQueryBuilder('product').orderBy('product.createdAt', 'DESC').addOrderBy('product.id', 'ASC');
    const code = query.code?.trim();
    const name = query.product?.trim();
    const productId = query.productId?.trim();
    const category = query.category?.trim();
    const brand = query.brand?.trim();
    const words = query.search?.trim();
    if (words) {
      const columns = ['name', 'genericName', 'code', 'category', 'brand'];
      search.andWhere(`(${columns.map((column) => `product.${column} ILIKE :words`).join(' OR ')})`, { words: contains(words) });
    }
    if (code) search.andWhere('product.code ILIKE :code', { code: contains(code) });
    if (productId) search.andWhere('product.id = :productId', { productId });
    else if (name) search.andWhere('product.name ILIKE :name', { name: contains(name) });
    if (category)
      search.andWhere('LOWER(product.category) = LOWER(:category)', {
        category,
      });
    if (brand) search.andWhere('LOWER(product.brand) = LOWER(:brand)', { brand });
    if (query.warehouseId) {
      const held = this.stocks
        .createQueryBuilder('held')
        .select('1')
        .where('held.productId = product.id')
        .andWhere('held.warehouseId = :warehouseId');
      search.andWhere(`EXISTS (${held.getQuery()})`).setParameters({
        ...held.getParameters(),
        warehouseId: query.warehouseId,
      });
    }
    return search;
  }

  private async views(products: Product[]) {
    if (!products.length) return [];
    // A page asks for its own products. A long list reads the stock table once.
    const ids = products.length > 400 ? undefined : products.map((product) => product.id);
    const [stocks, warehouses] = await Promise.all([
      this.stocks.find(ids ? { where: { productId: In(ids) } } : {}),
      this.warehouses.find(),
    ]);
    const held = groupBy(stocks, (line) => line.productId);
    return products.map((product) => this.toView(product, held.get(product.id) ?? [], warehouses));
  }

  async findSome(ids: string[]) {
    return this.views(await this.products.find({ where: { id: In(ids) } }));
  }

  /** Products at or below their alert. A warehouse with an alert of its own is judged by that one, not by the total. */
  async lowStock() {
    const [lines, single] = await Promise.all([
      this.stocks.find({ where: { stockAlert: Not(IsNull()) }, select: { productId: true } }),
      this.products.find({ where: { stockAlert: Not(IsNull()) }, select: { id: true } }),
    ]);
    const ids = new Set([...lines.map((line) => line.productId), ...single.map((product) => product.id)]);
    if (!ids.size) return [];
    return (await this.findSome([...ids])).flatMap((product) => {
      const watched = product.stocks.filter((stock) => stock.stockAlert !== null);
      const low = watched.find((stock) => stock.tracked && stock.qty <= stock.stockAlert!);
      const own = !watched.length && product.stockAlert !== null && product.totalQty <= product.stockAlert;
      if (!low && !own) return [];
      return [
        {
          id: product.id,
          name: product.name,
          warehouseId: low?.warehouseId ?? null,
          warehouseName: low?.warehouseName ?? null,
          qty: low ? Number(low.qty) : product.totalQty,
          alert: low ? low.stockAlert : product.stockAlert,
          updatedAt: product.updatedAt,
        },
      ];
    });
  }

  async findOne(id: string) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');
    const [stocks, warehouses] = await Promise.all([this.stocks.find({ where: { productId: id } }), this.warehouses.find()]);
    return this.toView(product, stocks, warehouses);
  }

  async create(body: ProductFormDto, files?: UploadedImage[]) {
    const warehouses = await this.warehouses.find({ order: { createdAt: 'ASC' } });
    const input = this.parse(body, warehouses, true);
    for (const line of input.lines) if (line.qty > 0) assertWarehouse(line.warehouseId);
    await this.assertFreeCode(input.catalog.code);
    await this.entitlements.assertRoom('products', await this.products.count());
    const now = new Date();
    const id = randomUUID();
    const imageUrls = this.applyImages([], body, files);
    try {
      // A product without the opening stock that was typed in would be wrong, so both are saved or neither.
      return await inOneTransaction(this.products.manager.dataSource, async (runner) => {
        await this.keepGenerals(runner.manager, [input.catalog]);
        const product = await this.products.save({
          id,
          ...input.catalog,
          warehouseId: input.lines[0].warehouseId,
          imageUrls,
          imageUrl: imageUrls[0] ?? null,
          createdAt: now,
          updatedAt: now,
        });
        await nameStockSource(runner.manager, { kind: 'opening', id, reference: product.code });
        const stock = await this.stocks.save(
          input.lines.map((line) => ({
            id: randomUUID(),
            productId: id,
            warehouseId: line.warehouseId,
            qty: line.qty,
            stockAlert: line.stockAlert,
          })),
        );
        return this.toView(product, stock, warehouses);
      });
    } catch (error) {
      for (const url of imageUrls) this.deleteImage(url);
      throw error;
    }
  }

  /** The general category and brand are listed with the others, even if someone removed them before. */
  private async keepGenerals(manager: EntityManager, products: { category: string | null; brand: string | null }[]) {
    const tenantId = currentTenantId();
    for (const [table, name, used] of [
      ['store_categories', GENERAL_CATEGORY, products.some((product) => product.category === GENERAL_CATEGORY)],
      ['store_brands', GENERAL_BRAND, products.some((product) => product.brand === GENERAL_BRAND)],
    ] as const) {
      if (!used || !tenantId) continue;
      await manager.query(
        `insert into ${table} (id, name, slug, "sortOrder", published, "tenantId", "createdAt")
         select $1::varchar, $2::varchar, $3::varchar, 0, true, $4::varchar, now()
         where not exists (select 1 from ${table} where "tenantId" = $4 and (lower(name) = lower($2) or slug = $3))
         on conflict do nothing`,
        [randomUUID(), name, name.toLowerCase().replace(' ', '-'), tenantId],
      );
    }
  }

  async update(id: string, body: ProductFormDto, files?: UploadedImage[]) {
    const current = await this.products.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Product not found');
    const warehouses = await this.warehouses.find();
    const input = this.parse(body, warehouses, false);
    await this.assertFreeCode(input.catalog.code, id);
    await this.keepGenerals(this.products.manager, [input.catalog]);
    const imageUrls = this.applyImages(this.imageList(current), body, files);

    if (body.alerts === undefined && body.stockAlert === undefined) input.catalog.stockAlert = current.stockAlert;
    const product = await this.products.save({
      ...current,
      ...input.catalog,
      warehouseId: current.warehouseId,
      imageUrls,
      imageUrl: imageUrls[0] ?? null,
      updatedAt: new Date(),
    });
    const stocks =
      body.alerts !== undefined ? await this.applyAlerts(id, input.alerts) : await this.stocks.find({ where: { productId: id } });
    return this.toView(product, stocks, warehouses);
  }

  async remove(id: string) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');
    const [usedPurchase, usedSale, usedAdjustment, usedQuotation] = await Promise.all([
      this.purchaseLines.exists({ where: { productId: id } }),
      this.saleLines.exists({ where: { productId: id } }),
      this.adjustmentLines.exists({ where: { productId: id } }),
      this.quotationLines.exists({ where: { productId: id } }),
    ]);
    if (usedPurchase || usedSale || usedAdjustment || usedQuotation) {
      throw new BadRequestException('This product is used on a purchase, sale, adjustment, or quotation');
    }
    await inOneTransaction(this.products.manager.dataSource, async (runner) => {
      await nameStockSource(runner.manager, { kind: 'product-removed', id, reference: product.code });
      await this.stocks.delete({ productId: id });
      await this.products.delete({ id });
    });
    for (const url of this.imageList(product)) this.deleteImage(url);
    return { deleted: true };
  }

  async exportCsv() {
    const header = ['name', 'genericName', 'code', 'cost', 'price', 'unit', 'initialQty', 'warehouse', 'category', 'brand', 'stockAlert'];
    const lines = [header.join(',')];
    for (const product of await this.listViews()) {
      lines.push(
        [
          product.name,
          product.genericName,
          product.code,
          product.cost,
          product.price,
          product.unit,
          product.initialQty,
          product.warehouseName,
          product.category,
          product.brand,
          product.stockAlert,
        ]
          .map(csvCell)
          .join(','),
      );
    }
    return `${lines.join('\n')}\n`;
  }

  async importFile(buffer: Buffer, filename: string) {
    const rows = readTabular(buffer, filename);
    if (rows.length < 2) {
      throw new BadRequestException('The CSV file needs a header and at least one product');
    }
    const header = rows[0].map((cell) => headerKey(cell));
    const columns = {
      name: pickHeader(header, ['name']),
      code: pickHeader(header, ['code', 'codeproduct']),
      cost: pickHeader(header, ['cost', 'productcost']),
      price: pickHeader(header, ['price', 'productprice']),
      unit: pickHeader(header, ['unit', 'productunit']),
    };
    for (const [label, column] of Object.entries(columns)) {
      if (!column) throw new BadRequestException(`CSV must include a ${label} column`);
    }
    const warehouses = await this.warehouses.find();
    if (!warehouses.length) throw new BadRequestException('Add a warehouse before importing products');
    const products = await this.products.find();
    const errors: string[] = [];
    const created: Product[] = [];
    const createdStocks: Stock[] = [];
    rows.slice(1).forEach((row, index) => {
      const cell = (...names: string[]) => {
        const column = pickHeader(header, names);
        if (!column) return '';
        const position = header.indexOf(column);
        return position < 0 ? '' : (row[position] ?? '').trim();
      };
      const warehouseName = cell('warehouse');
      const warehouse = warehouseName ? warehouses.find((item) => item.name.toLowerCase() === warehouseName.toLowerCase()) : warehouses[0];
      try {
        if (!warehouse) throw new BadRequestException(`Unknown warehouse "${warehouseName}"`);
        const openingQty = cell('initialqty', 'quantity', 'qty');
        const input = this.parse(
          {
            name: cell('name'),
            code: cell('code', 'codeproduct'),
            cost: cell('cost', 'productcost'),
            price: cell('price', 'productprice'),
            unit: cell('unit', 'productunit'),
            purchaseUnit: cell('purchaseunit'),
            salesUnit: cell('salesunit'),
            discount: cell('discount'),
            orderTax: cell('ordertax'),
            taxType: cell('taxtype'),
            initialQty: openingQty || '0',
            warehouseId: warehouse.id,
            genericName: cell('genericname'),
            category: cell('category'),
            brand: cell('brand'),
            stockAlert: cell('stockalert'),
          },
          warehouses,
          true,
        );
        this.assertUniqueCode([...products, ...created], input.catalog.code);
        const now = new Date();
        const id = randomUUID();
        created.push(
          this.products.create({
            id,
            ...input.catalog,
            note: optionalText(cell('note')),
            warehouseId: input.lines[0].warehouseId,
            imageUrl: null,
            imageUrls: null,
            createdAt: now,
            updatedAt: now,
          }),
        );
        createdStocks.push(
          ...input.lines.map((line) =>
            this.stocks.create({
              id: randomUUID(),
              productId: id,
              warehouseId: line.warehouseId,
              qty: line.qty,
              stockAlert: line.stockAlert,
            }),
          ),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid row';
        errors.push(`Row ${index + 2}: ${message}`);
      }
    });
    if (created.length) {
      await this.entitlements.assertRoom('products', products.length, created.length);
      await inOneTransaction(this.products.manager.dataSource, async (runner) => {
        await this.keepGenerals(runner.manager, created);
        await this.products.save(created);
        await nameStockSource(runner.manager, { kind: 'opening' });
        await this.stocks.save(createdStocks);
      });
    }
    return { created: created.length, errors };
  }

  private toView(product: Product, stocks: Stock[], warehouses: Warehouse[]) {
    const own = stocks.filter((line) => line.productId === product.id);
    const named = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse.name]));
    const viewStocks = warehouses.map((warehouse) => {
      const line = own.find((item) => item.warehouseId === warehouse.id);
      return {
        warehouseId: warehouse.id,
        warehouseName: warehouse.name,
        qty: line?.qty ?? 0,
        tracked: Boolean(line),
        stockAlert: line?.stockAlert == null ? null : Number(line.stockAlert),
      };
    });
    for (const line of own) {
      if (!named.has(line.warehouseId)) {
        viewStocks.push({
          warehouseId: line.warehouseId,
          warehouseName: 'Unknown',
          qty: Number(line.qty),
          tracked: true,
          stockAlert: line.stockAlert == null ? null : Number(line.stockAlert),
        });
      }
    }
    const total = stockTotal(own);
    return {
      id: product.id,
      name: product.name,
      genericName: product.genericName ?? null,
      code: product.code,
      cost: Number(product.cost),
      price: Number(product.price),
      unit: product.unit,
      purchaseUnit: product.purchaseUnit || product.unit,
      salesUnit: product.salesUnit || product.unit,
      discount: Number(product.discount ?? 0),
      orderTax: Number(product.orderTax ?? 0),
      taxType: product.taxType === 'inclusive' ? 'inclusive' : 'exclusive',
      initialQty: total,
      warehouseId: product.warehouseId,
      category: product.category,
      brand: product.brand,
      model: product.model ?? null,
      barcodeSymbology: product.barcodeSymbology ?? null,
      featured: Boolean(product.featured),
      hasCommission: Boolean(product.hasCommission),
      commissionType: product.commissionType ?? null,
      commissionValue: product.commissionValue == null ? null : Number(product.commissionValue),
      note: product.note ?? null,
      stockAlert: product.stockAlert === null ? null : Number(product.stockAlert),
      imageUrls: this.imageList(product),
      imageUrl: this.imageList(product)[0] ?? null,
      createdAt: iso(product.createdAt),
      updatedAt: iso(product.updatedAt),
      warehouseName: named.get(product.warehouseId) ?? 'Unknown',
      totalQty: total,
      stocks: viewStocks,
    };
  }

  private parse(body: ProductFormDto, warehouses: Warehouse[], withOpening: boolean) {
    const commission = this.commission(body);
    const catalog = {
      name: requiredText(body.name, 'Name'),
      code: requiredText(body.code, 'Code'),
      unit: requiredText(body.unit, 'Product unit'),
      purchaseUnit: optionalText(body.purchaseUnit) || requiredText(body.unit, 'Product unit'),
      salesUnit: optionalText(body.salesUnit) || requiredText(body.unit, 'Product unit'),
      discount: round2(optionalNumber(body.discount, 'Discount') ?? 0),
      orderTax: round2(optionalNumber(body.orderTax, 'Order tax') ?? 0),
      taxType: body.taxType === 'inclusive' ? ('inclusive' as const) : ('exclusive' as const),
      cost: round2(requiredNumber(body.cost, 'Cost')),
      price: round2(requiredNumber(body.price, 'Price')),
      genericName: optionalText(body.genericName),
      category: optionalText(body.category) ?? GENERAL_CATEGORY,
      brand: optionalText(body.brand) ?? GENERAL_BRAND,
      model: optionalText(body.model),
      barcodeSymbology: this.barcode(body.barcodeSymbology),
      featured: flag(body.featured),
      hasCommission: commission.hasCommission,
      commissionType: commission.commissionType,
      commissionValue: commission.commissionValue,
      note: optionalText(body.note),
      stockAlert: null as number | null,
    };
    const openings = withOpening ? this.openings(body, warehouses) : [];
    const alerts = this.alerts(body, warehouses);
    const legacyAlert = optionalNumber(body.stockAlert, 'Stock alert');
    const alertRows =
      alerts.length > 0
        ? alerts
        : legacyAlert != null && openings[0]
          ? [{ warehouseId: openings[0].warehouseId, stockAlert: legacyAlert }]
          : [];
    catalog.stockAlert = alertRows[0]?.stockAlert ?? legacyAlert;
    const lines = new Map<string, { warehouseId: string; qty: number; stockAlert: number | null }>();
    for (const row of openings) lines.set(row.warehouseId, { ...row, stockAlert: null });
    for (const row of alertRows) {
      const current = lines.get(row.warehouseId);
      if (current) current.stockAlert = row.stockAlert;
      else if (withOpening)
        lines.set(row.warehouseId, {
          warehouseId: row.warehouseId,
          qty: 0,
          stockAlert: row.stockAlert,
        });
    }
    return { catalog, lines: [...lines.values()], alerts: alertRows };
  }

  private async applyAlerts(productId: string, alerts: { warehouseId: string; stockAlert: number }[]) {
    const existing = await this.stocks.find({ where: { productId } });
    const wanted = new Map(alerts.map((row) => [row.warehouseId, row.stockAlert]));
    for (const line of existing) {
      line.stockAlert = wanted.get(line.warehouseId) ?? null;
      wanted.delete(line.warehouseId);
    }
    if (existing.length) await this.stocks.save(existing);
    const added = [...wanted.entries()].map(([warehouseId, stockAlert]) =>
      this.stocks.create({
        id: randomUUID(),
        productId,
        warehouseId,
        qty: 0,
        stockAlert,
      }),
    );
    if (added.length) await this.stocks.save(added);
    return [...existing, ...added];
  }

  private openings(body: ProductFormDto, warehouses: Warehouse[]) {
    const parsed = readPairs(body.openings, 'Opening quantity');
    if (parsed?.length) return uniquePairs(parsed.map((row) => this.pair(row, warehouses, 'Opening quantity')));
    if (!body.warehouseId?.trim()) {
      // Nothing to put anywhere yet. The product is listed in the first warehouse with none in stock.
      if (Number(body.initialQty || 0) !== 0 || !warehouses.length) throw new BadRequestException('Choose a warehouse');
      return [{ warehouseId: warehouses[0].id, qty: 0 }];
    }
    const warehouseId = requiredText(body.warehouseId, 'Warehouse');
    if (!warehouses.some((warehouse) => warehouse.id === warehouseId)) throw new BadRequestException('Choose a warehouse');
    return [
      {
        warehouseId,
        qty: round2(optionalNumber(body.initialQty, 'Initial quantity') ?? 0),
      },
    ];
  }

  private alerts(body: ProductFormDto, warehouses: Warehouse[]) {
    const parsed = readPairs(body.alerts, 'Stock alert');
    if (!parsed) return [];
    return uniquePairs(
      parsed.map((row) => {
        const pair = this.pair(row, warehouses, 'Stock alert');
        return { warehouseId: pair.warehouseId, stockAlert: pair.qty };
      }),
    );
  }

  private pair(row: { warehouseId?: string; qty?: number }, warehouses: Warehouse[], label: string) {
    const warehouseId = requiredText(row.warehouseId, 'Warehouse');
    if (!warehouses.some((warehouse) => warehouse.id === warehouseId)) throw new BadRequestException('Choose a warehouse');
    const qty = Number(row.qty);
    if (!Number.isFinite(qty) || qty < 0) throw new BadRequestException(`${label} must be a number zero or greater`);
    return { warehouseId, qty: round2(qty) };
  }

  private barcode(value: string | undefined) {
    const text = optionalText(value);
    if (!text) return null;
    if (!barcodeSymbologies.has(text)) throw new BadRequestException('Choose a barcode symbology');
    return text;
  }

  private commission(body: ProductFormDto) {
    if (!flag(body.hasCommission))
      return {
        hasCommission: false,
        commissionType: null,
        commissionValue: null,
      };
    const type = body.commissionType?.trim();
    if (type !== 'percent' && type !== 'fixed') throw new BadRequestException('Choose a commission type');
    const value = requiredNumber(body.commissionValue, 'Commission value');
    if (type === 'percent' && value > 100) throw new BadRequestException('Percentage commission must be from 0 to 100');
    return {
      hasCommission: true,
      commissionType: type as 'percent' | 'fixed',
      commissionValue: round2(value),
    };
  }

  private async assertFreeCode(code: string, ignoreId = '') {
    const taken = await this.products
      .createQueryBuilder('product')
      .where('LOWER(product.code) = LOWER(:code)', { code })
      .andWhere('product.id != :ignoreId', { ignoreId })
      .getExists();
    if (taken) throw new BadRequestException(`A product with code "${code}" already exists`);
  }

  private assertUniqueCode(products: { id: string; code: string }[], code: string, ignoreId?: string) {
    const taken = products.some((product) => product.id !== ignoreId && product.code.toLowerCase() === code.toLowerCase());
    if (taken) throw new BadRequestException(`A product with code "${code}" already exists`);
  }

  private imageList(product: Pick<Product, 'imageUrl' | 'imageUrls'>) {
    const stored = Array.isArray(product.imageUrls) ? product.imageUrls.filter((url) => url.trim()) : [];
    if (stored.length) return stored.slice(0, 3);
    return product.imageUrl ? [product.imageUrl] : [];
  }

  private applyImages(current: string[], body: ProductFormDto, files?: UploadedImage[]) {
    if (body.imageOrder === undefined) {
      const file = files?.find((item) => item.size > 0);
      if (file) {
        const saved = this.saveImage(file);
        for (const url of current) this.deleteImage(url);
        return [saved];
      }
      if (body.removeImage === 'true') {
        for (const url of current) this.deleteImage(url);
        return [];
      }
      return current;
    }
    let order: unknown;
    try {
      order = JSON.parse(body.imageOrder);
    } catch {
      throw new BadRequestException('Image order is invalid');
    }
    if (!Array.isArray(order)) throw new BadRequestException('Image order is invalid');
    if (order.length > 3) throw new BadRequestException('A product can have up to 3 images');
    const uploads = (files ?? []).filter((file) => file.size > 0);
    let nextFile = 0;
    const next: string[] = [];
    const saved: string[] = [];
    try {
      for (const item of order) {
        if (!item || typeof item !== 'object') throw new BadRequestException('Image order is invalid');
        const kind = (item as { kind?: string }).kind;
        if (kind === 'existing') {
          const url = String((item as { url?: string }).url ?? '');
          if (!current.includes(url) || next.includes(url)) {
            throw new BadRequestException('Choose images that belong to this product');
          }
          next.push(url);
        } else if (kind === 'new') {
          const file = uploads[nextFile++];
          if (!file) throw new BadRequestException('Choose an image file');
          const url = this.saveImage(file);
          saved.push(url);
          next.push(url);
        } else {
          throw new BadRequestException('Image order is invalid');
        }
      }
      if (nextFile !== uploads.length) throw new BadRequestException('Image order does not match the uploaded files');
    } catch (error) {
      for (const url of saved) this.deleteImage(url);
      throw error;
    }
    for (const url of current) {
      if (!next.includes(url)) this.deleteImage(url);
    }
    return next;
  }

  private saveImage(file: UploadedImage) {
    if (!IMAGE_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Use a PNG, JPG, WEBP, or GIF image');
    }
    const ext = extname(file.originalname).toLowerCase();
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? (ext === '.jpeg' ? '.jpg' : ext) : '.img';
    const filename = `${randomUUID()}${safeExt}`;
    const dir = join(process.cwd(), 'uploads');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, filename), file.buffer);
    return `/uploads/${filename}`;
  }

  private deleteImage(imageUrl: string | null) {
    if (!imageUrl?.startsWith('/uploads/')) return;
    const filePath = join(process.cwd(), 'uploads', basename(imageUrl));
    if (existsSync(filePath)) unlinkSync(filePath);
  }
}

const barcodeSymbologies = new Set(['CODE128', 'CODE39', 'EAN13', 'EAN8', 'UPC', 'QR']);

function flag(value: string | undefined) {
  return value === 'true' || value === 'on' || value === '1';
}

function readPairs(value: string | undefined, label: string) {
  if (value === undefined || value.trim() === '') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new BadRequestException(`${label} is invalid`);
  }
  if (!Array.isArray(parsed)) throw new BadRequestException(`${label} is invalid`);
  return parsed as { warehouseId?: string; qty?: number }[];
}

function uniquePairs<T extends { warehouseId: string }>(rows: T[]) {
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.warehouseId)) throw new BadRequestException('Each warehouse can be added once');
    seen.add(row.warehouseId);
  }
  return rows;
}

function requiredNumber(value: string | undefined, label: string) {
  if (value === undefined || value.trim() === '') throw new BadRequestException(`${label} is required`);
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new BadRequestException(`${label} must be a number zero or greater`);
  }
  return number;
}

function optionalNumber(value: string | undefined, label: string) {
  if (value === undefined || value.trim() === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new BadRequestException(`${label} must be a number zero or greater`);
  }
  return round2(number);
}

function pickHeader(header: string[], names: string[]) {
  return names.find((name) => header.includes(name)) ?? '';
}

function csvCell(value: string | number | null) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}
