import { Column, CreateDateColumn, Entity, PrimaryColumn, Index } from 'typeorm';
import type { PersonRole } from '../../common/enums.js';

@Index('IDX_people_tenant_role', ['tenantId', 'role'])
@Entity('people')
export class Person {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column({ type: 'varchar' })
  role: PersonRole;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @Column({ type: 'varchar', nullable: true })
  telegramUsername: string | null;

  @Column({ type: 'varchar', nullable: true })
  warehouseId: string | null;

  @Column({ type: 'simple-array', nullable: true })
  warehouseIds: string[] | null;

  @Column({ default: false })
  allWarehouses: boolean;

  @Column({ type: 'varchar', nullable: true })
  permissionGroupId: string | null;

  @Column({ default: false })
  owner: boolean;

  /** Set while the person's login is switched off for this stock. */
  @Column({ type: 'timestamptz', nullable: true })
  disabledAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
