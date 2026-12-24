import { Column, Entity, Index, PrimaryColumn, Unique } from 'typeorm';

@Entity('locale_entries')
@Unique(['tenantId', 'locale', 'key'])
export class LocaleEntry {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Index()
  @Column({ type: 'varchar', length: 16 })
  locale: string;

  @Column({ type: 'varchar', length: 190 })
  key: string;

  @Column({ type: 'text' })
  value: string;
}
