import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Entity('stock_return_lines')
export class StockReturnLine {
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

  @Column({ type: 'int', default: 0 })
  sortOrder: number;
}
