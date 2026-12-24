import { Column, Entity, PrimaryColumn, Index } from 'typeorm';
import { numericColumn } from '../../common/column.js';
import type { PaymentMethod, PaymentStatus } from '../../common/enums.js';

export type SaleDraftStatus = 'pending' | 'approved' | 'rejected';

@Index(['tenantId', 'reference'], { unique: true })
@Entity('sale_drafts')
export class SaleDraft {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  reference: string;

  @Column()
  partyId: string;

  @Column()
  warehouseId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  discount: number;

  @Column({ type: 'varchar' })
  paymentStatus: PaymentStatus;

  @Column({ type: 'varchar', nullable: true })
  paymentMethod: PaymentMethod | null;

  @Column({ type: 'varchar', nullable: true })
  bankId: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  paidAmount: number;

  @Column({ type: 'varchar', default: 'delivered' })
  fulfillmentStatus: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', nullable: true })
  date: string | null;

  @Column({ type: 'varchar', default: 'pending' })
  status: SaleDraftStatus;

  @Column({ type: 'varchar', nullable: true })
  saleId: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;

  @Column({ type: 'varchar', nullable: true })
  approvedById: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null;
}
