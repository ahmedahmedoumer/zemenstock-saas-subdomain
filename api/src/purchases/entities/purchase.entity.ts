import { Column, Entity, PrimaryColumn, Index } from 'typeorm';
import { numericColumn } from '../../common/column.js';
import type { PaymentMethod, PaymentStatus } from '../../common/enums.js';

@Index(['tenantId', 'reference'], { unique: true })
@Index('IDX_purchases_tenant_created', ['tenantId', 'createdAt'])
@Index('IDX_purchases_tenant_date', ['tenantId', 'date'])
@Index('IDX_purchases_tenant_party', ['tenantId', 'partyId'])
@Entity('purchases')
export class Purchase {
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

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;

  @Column({ type: 'varchar', default: 'received' })
  fulfillmentStatus: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', nullable: true })
  date: string | null;
}
