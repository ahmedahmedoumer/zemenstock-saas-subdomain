import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';
import type { PaymentMethod, PaymentStatus } from '../../common/enums.js';

export type ReturnKind = 'sale' | 'purchase';

@Index(['tenantId', 'reference'], { unique: true })
@Entity('stock_returns')
export class StockReturn {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column({ type: 'varchar' })
  kind: ReturnKind;

  @Column()
  reference: string;

  @Index()
  @Column()
  sourceId: string;

  @Column()
  sourceReference: string;

  @Index()
  @Column()
  partyId: string;

  @Column()
  warehouseId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn, default: 0 })
  discount: number;

  @Column({ type: 'varchar' })
  paymentStatus: PaymentStatus;

  @Column({ type: 'varchar', nullable: true })
  paymentMethod: PaymentMethod | null;

  @Column({ type: 'varchar', nullable: true })
  bankId: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  paidAmount: number;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;
}
