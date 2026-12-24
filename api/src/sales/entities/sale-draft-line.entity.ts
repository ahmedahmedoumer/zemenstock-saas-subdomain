import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Entity('sale_draft_lines')
export class SaleDraftLine {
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
  qty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  unitPrice: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn, default: 0 })
  discount: number;

  @Column({ type: 'varchar', nullable: true })
  unit: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn, default: 0 })
  tax: number;

  @Column({ type: 'varchar', default: 'exclusive' })
  taxType: 'inclusive' | 'exclusive';

  @Column({ type: 'int', default: 0 })
  sortOrder: number;
}
