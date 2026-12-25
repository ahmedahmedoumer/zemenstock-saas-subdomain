import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('company_settings')
export class CompanySetting {
  @PrimaryColumn()
  tenantId: string;

  @Column({ type: 'varchar', default: '' })
  company: string;

  @Column({ type: 'varchar', default: '' })
  phone: string;

  @Column({ type: 'varchar', default: '' })
  email: string;

  @Column({ type: 'varchar', default: '' })
  address: string;

  @Column({ default: true })
  taxDiscountEnabled: boolean;

  @Column({ default: false })
  allowNegativeSale: boolean;

  /** Off until somebody in the stock turns it on. The package has to include it as well. */
  @Column({ default: false })
  assistantEnabled: boolean;

  @Column({ type: 'varchar', nullable: true })
  defaultCustomerId: string | null;

  @Column({ type: 'varchar', nullable: true })
  defaultWarehouseId: string | null;

  /** What people see before they choose a language for themselves. */
  @Column({ type: 'varchar', default: 'en' })
  language: string;
}
