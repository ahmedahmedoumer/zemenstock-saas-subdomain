import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Index(['tenantId', 'month'], { unique: true })
@Entity('pay_runs')
export class PayRun {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column({ type: 'varchar', length: 7 })
  month: string;

  @Column({ type: 'varchar' })
  status: 'draft' | 'paid';

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
