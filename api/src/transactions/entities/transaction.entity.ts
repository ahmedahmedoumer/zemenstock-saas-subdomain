import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';
import type { MoneyDirection, PaymentMethod, TransactionSource } from '../../common/enums.js';

@Index('IDX_transactions_tenant_created', ['tenantId', 'createdAt'])
@Index('IDX_transactions_tenant_bank', ['tenantId', 'bankId'])
@Entity('transactions')
export class Transaction {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column({ type: 'varchar' })
  source: TransactionSource;

  @Index()
  @Column()
  sourceId: string;

  @Column()
  reference: string;

  @Column()
  partyName: string;

  @Column({ type: 'varchar' })
  method: PaymentMethod;

  @Column({ type: 'varchar', nullable: true })
  bankId: string | null;

  @Column({ type: 'varchar', nullable: true })
  payslipUrl: string | null;

  @Column({ type: 'varchar' })
  direction: MoneyDirection;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  amount: number;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  warehouseId: string | null;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
