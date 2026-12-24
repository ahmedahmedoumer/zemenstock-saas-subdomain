import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('sync_id_map')
@Index(['tenantId', 'entityType', 'clientId'], { unique: true })
export class SyncIdMap {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column()
  entityType: string;

  @Column()
  clientId: string;

  @Column()
  serverId: string;
}
