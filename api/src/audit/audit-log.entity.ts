import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/** Who changed which account, and when. Rows are only ever added. */
@Index('IDX_audit_logs_tenant_created', ['tenantId', 'createdAt'])
@Entity('audit_logs')
export class AuditLog {
  @PrimaryColumn()
  id: string;

  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column({ type: 'varchar', nullable: true })
  actorId: string | null;

  /** Kept as it was, so the log still reads well after the person is renamed or removed. */
  @Column({ type: 'varchar', nullable: true })
  actorName: string | null;

  @Column()
  action: string;

  @Column()
  entityType: string;

  @Column()
  entityId: string;

  @Column({ type: 'varchar', nullable: true })
  entityName: string | null;

  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, unknown> | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}
