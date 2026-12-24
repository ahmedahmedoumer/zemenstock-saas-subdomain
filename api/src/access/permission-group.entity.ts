import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import type { PermissionMap } from './catalog.js';

@Entity('permission_groups')
export class PermissionGroup {
  @PrimaryColumn()
  tenantId: string;

  /** Unique inside the stock only: every stock has a `cashier`. */
  @PrimaryColumn()
  id: string;

  @Column()
  name: string;

  @Column({ type: 'varchar', default: '' })
  description: string;

  @Column({ type: 'jsonb' })
  permissions: PermissionMap;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
