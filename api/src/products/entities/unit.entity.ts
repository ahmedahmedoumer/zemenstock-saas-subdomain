import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('units')
export class Unit {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column()
  name: string;

  @Column()
  shortName: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
