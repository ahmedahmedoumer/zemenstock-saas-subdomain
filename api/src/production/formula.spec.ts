import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { planProduction } from './formula.js';

describe('planProduction', () => {
  it('deducts ingredients including waste and prices only the good output', () => {
    const plan = planProduction({
      yieldQty: 10,
      batches: 2,
      outputWasteQty: 3,
      unitPrice: 25,
      lines: [
        { productId: 'flour', qty: 5, wastePercent: 10, unitCost: 4 },
        { productId: 'sugar', qty: 1, wastePercent: 0, unitCost: 2 },
      ],
    });

    expect(plan.lines[0]).toMatchObject({ baseQty: 10, wasteQty: 1, deductQty: 11, lineCost: 44, wasteCost: 4 });
    expect(plan.lines[1]).toMatchObject({ baseQty: 2, wasteQty: 0, deductQty: 2, lineCost: 4, wasteCost: 0 });
    expect(plan.plannedQty).toBe(20);
    expect(plan.goodQty).toBe(17);
    expect(plan.ingredientWasteQty).toBe(1);
    expect(plan.totalCost).toBe(48);
    expect(plan.wasteCost).toBe(4);
    expect(plan.unitCost).toBe(2.82);
    expect(plan.unitPrice).toBe(25);
    expect(plan.totalPrice).toBe(425);
  });

  it('keeps the full cost when every finished unit is wasted and adds nothing', () => {
    const plan = planProduction({
      yieldQty: 4,
      batches: 1,
      outputWasteQty: 4,
      unitPrice: 10,
      lines: [{ productId: 'flour', qty: 2, wastePercent: 0, unitCost: 3 }],
    });
    expect(plan.goodQty).toBe(0);
    expect(plan.totalCost).toBe(6);
    expect(plan.totalPrice).toBe(0);
    expect(plan.lines[0].deductQty).toBe(2);
  });

  it('refuses wasted output above the batch yield', () => {
    expect(() =>
      planProduction({
        yieldQty: 10,
        batches: 1,
        outputWasteQty: 11,
        unitPrice: 1,
        lines: [{ productId: 'flour', qty: 1, wastePercent: 0, unitCost: 1 }],
      }),
    ).toThrow(BadRequestException);
  });
});
