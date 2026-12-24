import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('memberships')
@Index(['userId', 'tenantId'], { unique: true })
export class Membership {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column()
  userId: string;

  @Index()
  @Column()
  tenantId: string;

  @Column({ type: 'varchar' })
  role: 'owner' | 'staff';

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
