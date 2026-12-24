import { Column, Entity, PrimaryColumn, Index } from 'typeorm';
import { numericColumn } from '../../common/column.js';
import type { TransferStatus } from '../../common/enums.js';

@Index(['tenantId', 'reference'], { unique: true })
@Entity('transfers')
export class Transfer {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  reference: string;

  @Column()
  fromWarehouseId: string;

  @Column()
  toWarehouseId: string;

  @Column({ type: 'varchar', nullable: true })
  receiverId: string | null;

  @Column({ type: 'varchar' })
  status: TransferStatus;

  @Column({ type: 'varchar', nullable: true })
  approvedBy: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  discount: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  orderTax: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  shipping: number;
}
