import { BadRequestException } from '@nestjs/common';
import { round2 } from '../common/money.js';

export type FormulaInput = {
  productId: string;
  qty: number;
  wastePercent: number;
  unitCost: number;
};

export type PlannedIngredient = {
  productId: string;
  baseQty: number;
  wastePercent: number;
  wasteQty: number;
  deductQty: number;
  unitCost: number;
  lineCost: number;
  wasteCost: number;
};

export type ProductionPlan = {
  batches: number;
  plannedQty: number;
  outputWasteQty: number;
  goodQty: number;
  lines: PlannedIngredient[];
  ingredientWasteQty: number;
  wasteCost: number;
  totalCost: number;
  unitCost: number;
  unitPrice: number;
  totalPrice: number;
};

/**
 * One batch yields `yieldQty` of the finished product.
 * Each ingredient's waste percent is extra material: it is deducted from stock and
 * included in the cost, and it does not become finished product.
 * `outputWasteQty` is finished product that was ruined: ingredients for the full
 * batch are still deducted, and only the remaining good quantity is added to stock.
 */
export function planProduction(input: {
  yieldQty: number;
  batches: number;
  outputWasteQty: number;
  unitPrice: number;
  lines: FormulaInput[];
}): ProductionPlan {
  const batches = round2(Number(input.batches));
  const yieldQty = round2(Number(input.yieldQty));
  const outputWasteQty = round2(Number(input.outputWasteQty));
  const unitPrice = round2(Number(input.unitPrice));
  if (!Number.isFinite(batches) || batches <= 0) {
    throw new BadRequestException('Batches must be greater than zero');
  }
  if (!Number.isFinite(yieldQty) || yieldQty <= 0) {
    throw new BadRequestException('Yield per batch must be greater than zero');
  }
  if (!Number.isFinite(outputWasteQty) || outputWasteQty < 0) {
    throw new BadRequestException('Wasted output must be zero or greater');
  }
  const plannedQty = round2(yieldQty * batches);
  if (outputWasteQty - plannedQty > 0.001) {
    throw new BadRequestException('Wasted output cannot be more than the quantity this batch produces');
  }
  if (!input.lines.length) throw new BadRequestException('Add at least one ingredient');

  const lines = input.lines.map((line) => {
    const qty = round2(Number(line.qty));
    const wastePercent = round2(Number(line.wastePercent));
    const unitCost = round2(Number(line.unitCost));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BadRequestException('Ingredient quantity must be greater than zero');
    }
    if (!Number.isFinite(wastePercent) || wastePercent < 0 || wastePercent > 100) {
      throw new BadRequestException('Waste percent must be between 0 and 100');
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      throw new BadRequestException('Ingredient cost must be zero or greater');
    }
    const baseQty = round2(qty * batches);
    const wasteQty = round2((baseQty * wastePercent) / 100);
    const deductQty = round2(baseQty + wasteQty);
    return {
      productId: line.productId,
      baseQty,
      wastePercent,
      wasteQty,
      deductQty,
      unitCost,
      lineCost: round2(deductQty * unitCost),
      wasteCost: round2(wasteQty * unitCost),
    };
  });

  const totalCost = round2(lines.reduce((sum, line) => sum + line.lineCost, 0));
  const wasteCost = round2(lines.reduce((sum, line) => sum + line.wasteCost, 0));
  const ingredientWasteQty = round2(lines.reduce((sum, line) => sum + line.wasteQty, 0));
  const goodQty = round2(plannedQty - outputWasteQty);
  const unitCost = goodQty > 0 ? round2(totalCost / goodQty) : totalCost;
  return {
    batches,
    plannedQty,
    outputWasteQty,
    goodQty,
    lines,
    ingredientWasteQty,
    wasteCost,
    totalCost,
    unitCost,
    unitPrice,
    totalPrice: round2(goodQty * unitPrice),
  };
}
