import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Index(['tenantId', 'day'], { unique: true })
@Entity('holidays')
export class Holiday {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column({ type: 'varchar', length: 10 })
  day: string;

  @Column()
  name: string;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}
