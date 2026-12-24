import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Index('IDX_sync_changes_tenant_id', ['tenantId', 'id'])
@Entity('sync_changes')
export class SyncChange {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column({ type: 'varchar' })
  entityType: string;

  @Column({ type: 'varchar' })
  entityId: string;

  @Column({ type: 'varchar' })
  operation: 'upsert' | 'delete';

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}
