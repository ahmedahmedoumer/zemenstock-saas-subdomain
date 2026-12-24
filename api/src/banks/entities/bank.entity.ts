import { Column, CreateDateColumn, Entity, PrimaryColumn, Index } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Entity('banks')
export class Bank {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  accountNumber: string | null;

  @Column({ type: 'varchar', default: 'bank' })
  kind: 'bank' | 'cash';

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  openingBalance: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
