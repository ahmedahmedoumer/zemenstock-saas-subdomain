import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Entity('adjustment_lines')
export class AdjustmentLine {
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
  systemQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  actualQty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  difference: number;
}
