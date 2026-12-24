import { Column, Entity, PrimaryColumn, Index } from 'typeorm';
import { numericColumn } from '../../common/column.js';
import type { ExpenseSchedule, PaymentMethod } from '../../common/enums.js';

@Index(['tenantId', 'reference'], { unique: true })
@Entity('expenses')
export class Expense {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  reference: string;

  @Column()
  categoryId: string;

  @Column()
  warehouseId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  amount: number;

  @Column({ type: 'varchar' })
  paymentMethod: PaymentMethod;

  @Column({ type: 'varchar', nullable: true })
  bankId: string | null;

  @Column({ type: 'text', nullable: true })
  details: string | null;

  @Column({ type: 'varchar' })
  schedule: ExpenseSchedule;

  @Column({ type: 'date', nullable: true })
  date: string | null;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
