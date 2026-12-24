import { Column, Entity, Index, PrimaryColumn, Unique } from 'typeorm';
import { nullableNumericColumn, numericColumn } from '../../common/column.js';

@Entity('stocks')
@Unique(['productId', 'warehouseId'])
export class Stock {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Index()
  @Column()
  productId: string;

  @Column()
  warehouseId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  qty: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: nullableNumericColumn,
  })
  stockAlert: number | null;
}
