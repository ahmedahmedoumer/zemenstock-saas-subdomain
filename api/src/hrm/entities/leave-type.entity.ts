import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Index(['tenantId', 'name'], { unique: true })
@Entity('leave_types')
export class LeaveType {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column()
  name: string;

  /** Paid leave does not reduce salary. Unpaid leave does. */
  @Column({ default: true })
  paid: boolean;

  /** Maximum days allowed on one leave request of this type. */
  @Column({ type: 'int', default: 30 })
  maxDays: number;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}
