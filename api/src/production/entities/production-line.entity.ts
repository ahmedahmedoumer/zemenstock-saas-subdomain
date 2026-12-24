import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Entity('production_lines')
export class ProductionLine {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Index()
  @Column()
  documentId: string;

  @Index()
  @Column()
  productId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  baseQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  wastePercent: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  wasteQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  deductQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  unitCost: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  lineCost: number;
}
