import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

/** Written by a trigger on `stocks`, never by the API. See the stock-movements migration. */
@Index('IDX_stock_movements_tenant_created', ['tenantId', 'createdAt'])
@Index('IDX_stock_movements_tenant_product', ['tenantId', 'productId', 'createdAt'])
@Entity('stock_movements')
export class StockMovement {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: string;

  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column()
  productId: string;

  @Column()
  warehouseId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  change: number;

  /** What the warehouse held afterwards. */
  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  balance: number;

  /** The kind of document behind it, `opening`, or `start` for what was held before movements were recorded. */
  @Column({ type: 'varchar' })
  kind: string;

  /** True when a document was edited or deleted and its earlier effect was taken back. */
  @Column({ default: false })
  undo: boolean;

  @Column({ type: 'varchar', nullable: true })
  sourceId: string | null;

  @Column({ type: 'varchar', nullable: true })
  reference: string | null;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;

  @Column({ type: 'timestamptz', default: () => 'clock_timestamp()' })
  createdAt: Date;
}
