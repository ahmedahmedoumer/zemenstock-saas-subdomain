import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { limitedAccess } from '../access/context.js';
import { allows } from '../access/policy.js';
import { dayRange, madeBetween } from '../common/dates.js';
import { asMap } from '../common/lookup.js';
import { iso } from '../common/money.js';
import { pageResult, resolvePagination, wantsPage } from '../common/pagination.js';
import { Person } from '../people/entities/person.entity.js';
import { currentTenantId } from '../tenancy/context.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { StockMovementsQueryDto } from './dto/stock-movements-query.dto.js';
import { Product } from './entities/product.entity.js';
import { StockMovement } from './entities/stock-movement.entity.js';

type SummaryRow = { productId: string; opening: string; received: string; issued: string; closing: string };

@Injectable()
export class StockMovementsService {
  constructor(
    @InjectRepository(StockMovement)
    private readonly movements: Repository<StockMovement>,
  ) {}

  /** Every change to a balance, newest first, for the warehouses this person works in. */
  async findAll(query: StockMovementsQueryDto) {
    const search = this.movements.createQueryBuilder('movement').orderBy('movement.id', 'DESC');
    const made = madeBetween(query.from, query.to);
    if (made) search.andWhere({ createdAt: made });
    if (query.productId?.trim()) search.andWhere({ productId: query.productId.trim() });
    if (query.kind?.trim()) search.andWhere({ kind: query.kind.trim() });
    const warehouses = this.warehousesFor(query.warehouseId);
    if (warehouses) search.andWhere({ warehouseId: In(warehouses) });
    const access = limitedAccess();
    if (access && !allows(access, 'view-others', 'view')) {
      search.andWhere({ createdById: In([access.personId, access.userId].filter((id): id is string => Boolean(id))) });
    }
    if (!wantsPage(query)) return this.present(await search.getMany());
    const { page, limit, skip } = resolvePagination(query);
    const [rows, total] = await search.skip(skip).take(limit).getManyAndCount();
    return pageResult(await this.present(rows), total, page, limit);
  }

  /**
   * What each product had at the start of the first day, what came in and went out, and what was left at
   * the end of the last day. It counts back from today's balance, so it always ends at the real one. A
   * document that was edited or deleted counts for what is left of it.
   */
  async summary(query: StockMovementsQueryDto) {
    const { from, to } = dayRange(query.from, query.to);
    const warehouses = this.warehousesFor(query.warehouseId);
    const rows: SummaryRow[] = await this.movements.query(
      `with moved as (
         select "productId",
                sum(change) filter (where day > $3) as later,
                sum(change) filter (where day between $2 and $3 and (change > 0) <> undo) as received,
                -sum(change) filter (where day between $2 and $3 and (change > 0) = undo) as issued
         from (
           select "productId", change, undo, to_char("createdAt" at time zone 'UTC' + interval '3 hours', 'YYYY-MM-DD') as day
           from stock_movements
           where "tenantId" = $1 and kind <> 'start' and ($4::varchar[] is null or "warehouseId" = any($4))
         ) as rows
         group by "productId"
       ), held as (
         select "productId", sum(qty) as qty from stocks
         where "tenantId" = $1 and ($4::varchar[] is null or "warehouseId" = any($4))
         group by "productId"
       )
       select p.id as "productId",
              coalesce(held.qty, 0) - coalesce(later, 0) - coalesce(received, 0) + coalesce(issued, 0) as opening,
              coalesce(received, 0) as received, coalesce(issued, 0) as issued,
              coalesce(held.qty, 0) - coalesce(later, 0) as closing
       from products p
       left join held on held."productId" = p.id
       left join moved on moved."productId" = p.id
       where p."tenantId" = $1`,
      [currentTenantId(), from ?? '0001-01-01', to ?? '9999-12-31', warehouses],
    );
    const [started]: Array<{ at: Date | null }> = await this.movements.query(
      `select min("createdAt") as at from stock_movements where "tenantId" = $1 and kind = 'start'`,
      [currentTenantId()],
    );
    return {
      /** Movements before this moment were not recorded. Null when the stock has them all. */
      recordedSince: started?.at ? iso(started.at) : null,
      items: rows.map((row) => ({
        productId: row.productId,
        opening: Number(row.opening),
        received: Number(row.received),
        issued: Number(row.issued),
        closing: Number(row.closing),
      })),
    };
  }

  /** The warehouses to read, or null for all of them. */
  private warehousesFor(asked: string | undefined) {
    const access = limitedAccess();
    const wanted = asked?.trim();
    if (!access || access.allWarehouses) return wanted ? [wanted] : null;
    return wanted ? access.warehouseIds.filter((id) => id === wanted) : access.warehouseIds;
  }

  private async present(rows: StockMovement[]) {
    if (!rows.length) return [];
    const manager = this.movements.manager;
    const ids = (pick: (row: StockMovement) => string | null) => [...new Set(rows.map(pick).filter((id): id is string => Boolean(id)))];
    const [products, warehouses, people] = await Promise.all([
      manager.find(Product, { where: { id: In(ids((row) => row.productId)) }, select: { id: true, name: true, code: true, unit: true } }),
      manager.find(Warehouse),
      manager.find(Person, { where: { id: In(ids((row) => row.createdById)) }, select: { id: true, name: true } }),
    ]);
    const [productOf, warehouseOf, personOf] = [asMap(products), asMap(warehouses), asMap(people)];
    return rows.map((row) => {
      const product = productOf.get(row.productId);
      return {
        id: String(row.id),
        productId: row.productId,
        productName: product?.name ?? 'Deleted product',
        productCode: product?.code ?? '—',
        unit: product?.unit ?? '',
        warehouseId: row.warehouseId,
        warehouseName: warehouseOf.get(row.warehouseId)?.name ?? 'Unknown',
        change: Number(row.change),
        balance: Number(row.balance),
        kind: row.kind,
        undo: row.undo,
        sourceId: row.sourceId,
        reference: row.reference,
        createdById: row.createdById,
        createdByName: personOf.get(row.createdById ?? '')?.name ?? null,
        createdAt: iso(row.createdAt),
      };
    });
  }
}
