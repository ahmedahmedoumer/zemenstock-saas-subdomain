import { Column, Entity, PrimaryColumn, Index } from 'typeorm';

@Index(['tenantId', 'reference'], { unique: true })
@Entity('adjustments')
export class Adjustment {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  reference: string;

  @Column()
  warehouseId: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', nullable: true })
  createdById: string | null;
}
