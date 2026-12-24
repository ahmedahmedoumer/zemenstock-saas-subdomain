import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('leave_requests')
export class LeaveRequest {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column()
  personId: string;

  @Column({ type: 'varchar', length: 10 })
  startDay: string;

  @Column({ type: 'varchar', length: 10 })
  endDay: string;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'varchar', nullable: true })
  leaveTypeId: string | null;

  @Column({ type: 'varchar', nullable: true })
  leaveTypeName: string | null;

  /** Snapshot of the leave type. Older requests without a type stay paid. */
  @Column({ default: true })
  paid: boolean;

  @Column({ type: 'varchar' })
  status: 'pending' | 'approved' | 'rejected';

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
