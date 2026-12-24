import { Column, Entity, PrimaryColumn, Index } from 'typeorm';
import { numericColumn } from '../../common/column.js';

export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'cancelled';

@Index(['tenantId', 'reference'], { unique: true })
@Entity('quotations')
export class Quotation {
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

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'date', nullable: true })
  validUntil: string | null;

  @Column({ type: 'varchar' })
  status: QuotationStatus;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
