import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Index(['tenantId', 'reference'], { unique: true })
@Entity('productions')
export class ProductionRun {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column()
  reference: string;

  @Column()
  recipeId: string;

  @Column()
  recipeName: string;

  @Column()
  warehouseId: string;

  @Column()
  productId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  batches: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  yieldQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  plannedQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  outputWasteQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  goodQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  totalCost: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  unitCost: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  unitPrice: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  totalPrice: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  wasteCost: number;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
