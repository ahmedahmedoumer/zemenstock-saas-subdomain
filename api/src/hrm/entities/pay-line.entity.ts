import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Entity('pay_lines')
export class PayLine {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Index()
  @Column()
  runId: string;

  @Column()
  personId: string;

  @Column()
  personName: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  salary: number;

  @Column({ type: 'int' })
  days: number;

  @Column({ type: 'int' })
  presentDays: number;

  @Column({ type: 'int' })
  absentDays: number;

  @Column({ type: 'int' })
  leaveDays: number;

  @Column({ type: 'int' })
  halfDays: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  unpaidDays: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  deduction: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  netPay: number;
}
