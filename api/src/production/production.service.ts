import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import { assertWarehouse, visibleRows } from '../access/policy.js';
import { currentActor } from '../common/actor.js';
import { instantOnDay, dayRange } from '../common/dates.js';
import { asDay, iso, round2 } from '../common/money.js';
import { nextReference, takeReference } from '../common/reference.js';
import { applyStock } from '../common/stock.js';
import { optionalText, requiredText } from '../common/text.js';
import { Product } from '../products/entities/product.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { SaveProductionDto } from './dto/save-production.dto.js';
import { SaveRecipeDto } from './dto/save-recipe.dto.js';
import { ProductionLine } from './entities/production-line.entity.js';
import { ProductionRun } from './entities/production.entity.js';
import { RecipeLine } from './entities/recipe-line.entity.js';
import { Recipe } from './entities/recipe.entity.js';
import { planProduction, type ProductionPlan } from './formula.js';

@Injectable()
export class ProductionService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Recipe)
    private readonly recipes: Repository<Recipe>,
    @InjectRepository(RecipeLine)
    private readonly recipeLines: Repository<RecipeLine>,
    @InjectRepository(ProductionRun)
    private readonly runs: Repository<ProductionRun>,
    @InjectRepository(ProductionLine)
    private readonly runLines: Repository<ProductionLine>,
  ) {}

  async findRecipes() {
    const [rows, lines, products] = await Promise.all([
      this.recipes.find({ order: { name: 'ASC' } }),
      this.recipeLines.find(),
      this.dataSource.getRepository(Product).find(),
    ]);
    return rows.map((row) => this.presentRecipe(row, lines, products));
  }

  async findRecipe(id: string) {
    const row = await this.recipes.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Recipe formula not found');
    const [lines, products] = await Promise.all([this.recipeLines.find({ where: { recipeId: id } }), this.dataSource.getRepository(Product).find()]);
    return this.presentRecipe(row, lines, products);
  }

  async createRecipe(body: SaveRecipeDto) {
    return this.dataSource.transaction(async (manager) => {
      const prepared = await this.prepareRecipe(manager, body);
      const now = new Date();
      const id = randomUUID();
      const recipe = await manager.save(Recipe, {
        id,
        name: prepared.name,
        productId: prepared.productId,
        yieldQty: prepared.yieldQty,
        notes: prepared.notes,
        createdAt: now,
        updatedAt: now,
        createdById: currentActor(),
      });
      const lines = await manager.save(
        RecipeLine,
        prepared.lines.map((line) => ({
          id: randomUUID(),
          recipeId: id,
          productId: line.productId,
          qty: line.qty,
          wastePercent: line.wastePercent,
        })),
      );
      const products = await manager.find(Product);
      return this.presentRecipe(recipe, lines, products);
    });
  }

  async updateRecipe(id: string, body: SaveRecipeDto) {
    return this.dataSource.transaction(async (manager) => {
      const recipe = await manager.findOne(Recipe, { where: { id } });
      if (!recipe) throw new NotFoundException('Recipe formula not found');
      const prepared = await this.prepareRecipe(manager, body);
      recipe.name = prepared.name;
      recipe.productId = prepared.productId;
      recipe.yieldQty = prepared.yieldQty;
      recipe.notes = prepared.notes;
      recipe.updatedAt = new Date();
      await manager.save(recipe);
      await manager.delete(RecipeLine, { recipeId: id });
      const lines = await manager.save(
        RecipeLine,
        prepared.lines.map((line) => ({
          id: randomUUID(),
          recipeId: id,
          productId: line.productId,
          qty: line.qty,
          wastePercent: line.wastePercent,
        })),
      );
      const products = await manager.find(Product);
      return this.presentRecipe(recipe, lines, products);
    });
  }

  async removeRecipe(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const recipe = await manager.findOne(Recipe, { where: { id } });
      if (!recipe) throw new NotFoundException('Recipe formula not found');
      const used = await manager.count(ProductionRun, {
        where: { recipeId: id },
      });
      if (used) throw new BadRequestException('This formula is used by production records');
      await manager.delete(RecipeLine, { recipeId: id });
      await manager.delete(Recipe, { id });
      return { deleted: true };
    });
  }

  async findAll(query: ListQueryDto = {}) {
    const [rows, lines, recipes, warehouses, products] = await Promise.all([
      this.runs.find({ order: { createdAt: 'DESC' } }),
      this.runLines.find(),
      this.recipes.find(),
      this.dataSource.getRepository(Warehouse).find(),
      this.dataSource.getRepository(Product).find(),
    ]);
    const warehouseId = query.warehouseId?.trim();
    const { from, to } = dayRange(query.from, query.to);
    return rows
      .filter((row) => {
        if (warehouseId && row.warehouseId !== warehouseId) return false;
        const day = asDay(row.createdAt);
        if (from && day && day < from) return false;
        if (to && day && day > to) return false;
        return true;
      })
      .map((row) => this.presentRun(row, lines, recipes, warehouses, products));
  }

  async findOne(id: string) {
    const row = await this.runs.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Production not found');
    const [lines, recipes, warehouses, products] = await Promise.all([
      this.runLines.find({ where: { documentId: id } }),
      this.recipes.find(),
      this.dataSource.getRepository(Warehouse).find(),
      this.dataSource.getRepository(Product).find(),
    ]);
    return this.presentRun(row, lines, recipes, warehouses, products);
  }

  async nextReference() {
    return {
      reference: await nextReference(this.runs.manager, ProductionRun, 'PD'),
    };
  }

  async report(query: { from?: string; to?: string; warehouseId?: string }) {
    const from = this.dayFilter(query.from, 'From');
    const to = this.dayFilter(query.to, 'To');
    if (from && to && from > to) throw new BadRequestException('From date must be on or before the to date');
    const rows = visibleRows('production', await this.findAll());
    const filtered = rows.filter((row) => {
      if (query.warehouseId && row.warehouseId !== query.warehouseId) return false;
      if (from && row.date < from) return false;
      if (to && row.date > to) return false;
      return true;
    });
    const totals = filtered.reduce(
      (sum, row) => ({
        goodQty: round2(sum.goodQty + row.goodQty),
        outputWasteQty: round2(sum.outputWasteQty + row.outputWasteQty),
        ingredientWasteQty: round2(sum.ingredientWasteQty + row.ingredientWasteQty),
        totalCost: round2(sum.totalCost + row.totalCost),
        totalPrice: round2(sum.totalPrice + row.totalPrice),
        wasteCost: round2(sum.wasteCost + row.wasteCost),
      }),
      {
        goodQty: 0,
        outputWasteQty: 0,
        ingredientWasteQty: 0,
        totalCost: 0,
        totalPrice: 0,
        wasteCost: 0,
      },
    );
    return {
      rows: filtered,
      totals: {
        ...totals,
        margin: round2(totals.totalPrice - totals.totalCost),
      },
    };
  }

  async create(body: SaveProductionDto) {
    return this.dataSource.transaction(async (manager) => {
      const { warehouse, recipe, plan } = await this.prepareRun(manager, body);
      const now = instantOnDay(body.date);
      const id = randomUUID();
      const reference = await takeReference(manager, ProductionRun, 'PD');
      await this.moveStock(manager, warehouse.id, recipe.productId, plan, 1, { id, reference });
      const run = await manager.save(ProductionRun, {
        ...this.runRecord(id, reference, recipe, warehouse.id, plan, now, body.notes),
        createdById: currentActor(),
      });
      const lines = await this.saveLines(manager, id, plan);
      const products = await manager.find(Product);
      return this.presentRun(run, lines, [recipe], [warehouse], products);
    });
  }

  async update(id: string, body: SaveProductionDto) {
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOne(ProductionRun, { where: { id } });
      if (!run) throw new NotFoundException('Production not found');
      const existing = await manager.find(ProductionLine, {
        where: { documentId: id },
      });
      await this.moveStock(manager, run.warehouseId, run.productId, this.storedPlan(run, existing), -1, run);
      const { warehouse, recipe, plan } = await this.prepareRun(manager, body);
      await this.moveStock(manager, warehouse.id, recipe.productId, plan, 1, run);
      const now = body.date ? instantOnDay(body.date) : run.createdAt;
      Object.assign(run, this.runRecord(id, run.reference, recipe, warehouse.id, plan, now, body.notes));
      await manager.save(run);
      await manager.delete(ProductionLine, { documentId: id });
      const lines = await this.saveLines(manager, id, plan);
      const products = await manager.find(Product);
      return this.presentRun(run, lines, [recipe], [warehouse], products);
    });
  }

  async remove(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOne(ProductionRun, { where: { id } });
      if (!run) throw new NotFoundException('Production not found');
      const lines = await manager.find(ProductionLine, {
        where: { documentId: id },
      });
      await this.moveStock(manager, run.warehouseId, run.productId, this.storedPlan(run, lines), -1, run);
      await manager.delete(ProductionLine, { documentId: id });
      await manager.delete(ProductionRun, { id });
      return { deleted: true };
    });
  }

  private async prepareRecipe(manager: DataSource['manager'], body: SaveRecipeDto) {
    const name = requiredText(body.name, 'Formula name');
    const productId = requiredText(body.productId, 'Finished product');
    const yieldQty = round2(Number(body.yieldQty));
    if (!Number.isFinite(yieldQty) || yieldQty <= 0) {
      throw new BadRequestException('Yield per batch must be greater than zero');
    }
    const input = Array.isArray(body.lines) ? body.lines : [];
    if (!input.length) throw new BadRequestException('Add at least one ingredient');
    const ids = [...new Set(input.map((line) => line.productId).filter((id): id is string => Boolean(id)))];
    if (ids.includes(productId)) {
      throw new BadRequestException('The finished product cannot also be an ingredient');
    }
    const products = await manager.find(Product, {
      where: { id: In([productId, ...ids]) },
    });
    if (!products.some((product) => product.id === productId)) {
      throw new BadRequestException('Choose a finished product');
    }
    const seen = new Set<string>();
    const lines = input.map((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (!product) throw new BadRequestException('Choose an ingredient');
      if (seen.has(product.id)) throw new BadRequestException(`${product.name} is already on this formula`);
      seen.add(product.id);
      const qty = round2(Number(line.qty));
      const wastePercent = round2(Number(line.wastePercent ?? 0));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestException(`Quantity for ${product.name} must be greater than zero`);
      }
      if (!Number.isFinite(wastePercent) || wastePercent < 0 || wastePercent > 100) {
        throw new BadRequestException(`Waste percent for ${product.name} must be between 0 and 100`);
      }
      return { productId: product.id, qty, wastePercent };
    });
    return {
      name,
      productId,
      yieldQty,
      notes: optionalText(body.notes),
      lines,
    };
  }

  private async prepareRun(manager: DataSource['manager'], body: SaveProductionDto) {
    const recipe = await manager.findOne(Recipe, {
      where: { id: body.recipeId ?? '' },
    });
    if (!recipe) throw new BadRequestException('Choose a recipe formula');
    const warehouse = await manager.findOne(Warehouse, {
      where: { id: body.warehouseId ?? '' },
    });
    if (!warehouse) throw new BadRequestException('Choose a warehouse');
    assertWarehouse(warehouse.id);
    const recipeLines = await manager.find(RecipeLine, {
      where: { recipeId: recipe.id },
    });
    if (!recipeLines.length) throw new BadRequestException('This formula has no ingredients');
    const ids = [recipe.productId, ...recipeLines.map((line) => line.productId)];
    const products = await manager.find(Product, { where: { id: In(ids) } });
    const output = products.find((product) => product.id === recipe.productId);
    if (!output) throw new BadRequestException('The finished product on this formula no longer exists');
    const lines = recipeLines.map((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (!product) throw new BadRequestException('An ingredient on this formula no longer exists');
      return {
        productId: product.id,
        qty: Number(line.qty),
        wastePercent: Number(line.wastePercent),
        unitCost: Number(product.cost),
      };
    });
    const plan = planProduction({
      yieldQty: Number(recipe.yieldQty),
      batches: Number(body.batches),
      outputWasteQty: Number(body.outputWasteQty ?? 0),
      unitPrice: Number(output.price),
      lines,
    });
    return { warehouse, recipe, plan };
  }

  private storedPlan(run: ProductionRun, lines: ProductionLine[]): ProductionPlan {
    const planned = lines.map((line) => ({
      productId: line.productId,
      baseQty: Number(line.baseQty),
      wastePercent: Number(line.wastePercent),
      wasteQty: Number(line.wasteQty),
      deductQty: Number(line.deductQty),
      unitCost: Number(line.unitCost),
      lineCost: Number(line.lineCost),
      wasteCost: round2(Number(line.wasteQty) * Number(line.unitCost)),
    }));
    return {
      batches: Number(run.batches),
      plannedQty: Number(run.plannedQty),
      outputWasteQty: Number(run.outputWasteQty),
      goodQty: Number(run.goodQty),
      lines: planned,
      ingredientWasteQty: round2(planned.reduce((sum, line) => sum + line.wasteQty, 0)),
      wasteCost: Number(run.wasteCost),
      totalCost: Number(run.totalCost),
      unitCost: Number(run.unitCost),
      unitPrice: Number(run.unitPrice),
      totalPrice: Number(run.totalPrice),
    };
  }

  private async moveStock(manager: DataSource['manager'], warehouseId: string, productId: string, plan: ProductionPlan, direction: 1 | -1, run: { id: string; reference: string }) {
    const source = { kind: 'production' as const, id: run.id, reference: run.reference, undo: direction < 0 };
    const ingredients = plan.lines.map((line) => ({
      productId: line.productId,
      qty: line.deductQty,
    }));
    const output = plan.goodQty > 0 ? [{ productId, qty: plan.goodQty }] : [];
    if (direction === 1) {
      await applyStock(manager, warehouseId, ingredients, -1, source);
      if (output.length) await applyStock(manager, warehouseId, output, 1, source);
      return;
    }
    if (output.length) await applyStock(manager, warehouseId, output, -1, source);
    await applyStock(manager, warehouseId, ingredients, 1, source);
  }

  private runRecord(
    id: string,
    reference: string,
    recipe: Recipe,
    warehouseId: string,
    plan: ProductionPlan,
    createdAt: Date,
    notes: string | null | undefined,
  ) {
    return {
      id,
      reference,
      recipeId: recipe.id,
      recipeName: recipe.name,
      warehouseId,
      productId: recipe.productId,
      batches: plan.batches,
      yieldQty: Number(recipe.yieldQty),
      plannedQty: plan.plannedQty,
      outputWasteQty: plan.outputWasteQty,
      goodQty: plan.goodQty,
      totalCost: plan.totalCost,
      unitCost: plan.unitCost,
      unitPrice: plan.unitPrice,
      totalPrice: plan.totalPrice,
      wasteCost: plan.wasteCost,
      notes: optionalText(notes),
      createdAt,
    };
  }

  private saveLines(manager: DataSource['manager'], documentId: string, plan: ProductionPlan) {
    return manager.save(
      ProductionLine,
      plan.lines.map((line) => ({
        id: randomUUID(),
        documentId,
        productId: line.productId,
        baseQty: line.baseQty,
        wastePercent: line.wastePercent,
        wasteQty: line.wasteQty,
        deductQty: line.deductQty,
        unitCost: line.unitCost,
        lineCost: line.lineCost,
      })),
    );
  }

  private dayFilter(value: string | undefined, label: string) {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException(`${label} date is not valid`);
    return value;
  }

  private presentRecipe(row: Recipe, lines: RecipeLine[], products: Product[]) {
    const own = lines.filter((line) => line.recipeId === row.id);
    const product = products.find((item) => item.id === row.productId);
    return {
      id: row.id,
      name: row.name,
      productId: row.productId,
      productName: product?.name ?? 'Deleted product',
      productCode: product?.code ?? '—',
      unit: product?.unit ?? '',
      yieldQty: Number(row.yieldQty),
      price: Number(product?.price ?? 0),
      notes: row.notes,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      createdById: row.createdById ?? null,
      lines: own.map((line) => {
        const ingredient = products.find((item) => item.id === line.productId);
        return {
          productId: line.productId,
          productName: ingredient?.name ?? 'Deleted product',
          productCode: ingredient?.code ?? '—',
          unit: ingredient?.unit ?? '',
          qty: Number(line.qty),
          wastePercent: Number(line.wastePercent),
          unitCost: Number(ingredient?.cost ?? 0),
        };
      }),
    };
  }

  private presentRun(row: ProductionRun, lines: ProductionLine[], recipes: Recipe[], warehouses: Warehouse[], products: Product[]) {
    const own = lines.filter((line) => line.documentId === row.id);
    const product = products.find((item) => item.id === row.productId);
    const ingredientWasteQty = round2(own.reduce((sum, line) => sum + Number(line.wasteQty), 0));
    return {
      id: row.id,
      reference: row.reference,
      recipeId: row.recipeId,
      recipeName: recipes.find((recipe) => recipe.id === row.recipeId)?.name ?? row.recipeName,
      warehouseId: row.warehouseId,
      warehouseName: warehouses.find((warehouse) => warehouse.id === row.warehouseId)?.name ?? 'Unknown',
      productId: row.productId,
      productName: product?.name ?? 'Deleted product',
      productCode: product?.code ?? '—',
      batches: Number(row.batches),
      yieldQty: Number(row.yieldQty),
      plannedQty: Number(row.plannedQty),
      outputWasteQty: Number(row.outputWasteQty),
      goodQty: Number(row.goodQty),
      ingredientWasteQty,
      totalCost: Number(row.totalCost),
      unitCost: Number(row.unitCost),
      unitPrice: Number(row.unitPrice),
      totalPrice: Number(row.totalPrice),
      wasteCost: Number(row.wasteCost),
      margin: round2(Number(row.totalPrice) - Number(row.totalCost)),
      notes: row.notes,
      date: asDay(row.createdAt) ?? '',
      createdAt: iso(row.createdAt),
      createdById: row.createdById ?? null,
      lines: own.map((line) => {
        const ingredient = products.find((item) => item.id === line.productId);
        return {
          productId: line.productId,
          productName: ingredient?.name ?? 'Deleted product',
          productCode: ingredient?.code ?? '—',
          unit: ingredient?.unit ?? '',
          baseQty: Number(line.baseQty),
          wastePercent: Number(line.wastePercent),
          wasteQty: Number(line.wasteQty),
          deductQty: Number(line.deductQty),
          unitCost: Number(line.unitCost),
          lineCost: Number(line.lineCost),
        };
      }),
    };
  }
}
