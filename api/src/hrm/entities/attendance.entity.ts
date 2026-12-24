import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Index(['tenantId', 'personId', 'day'], { unique: true })
@Entity('attendance')
export class Attendance {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column()
  personId: string;

  @Column({ type: 'varchar', length: 10 })
  day: string;

  @Column({ type: 'varchar' })
  status: 'present' | 'absent' | 'leave' | 'half';

  @Column({ type: 'varchar', length: 5, nullable: true })
  time: string | null;

  @Column({ type: 'varchar', length: 5, nullable: true })
  clockIn: string | null;

  @Column({ type: 'varchar', length: 5, nullable: true })
  clockOut: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
