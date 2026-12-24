import { Column, Entity, PrimaryColumn, Index } from 'typeorm';
import { nullableNumericColumn, numericColumn } from '../../common/column.js';

@Index('IDX_products_tenant_created', ['tenantId', 'createdAt'])
@Entity('products')
export class Product {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  genericName: string | null;

  @Column()
  code: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  cost: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  price: number;

  @Column()
  unit: string;

  @Column({ type: 'varchar', nullable: true })
  purchaseUnit: string | null;

  @Column({ type: 'varchar', nullable: true })
  salesUnit: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  discount: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  orderTax: number;

  @Column({ type: 'varchar', default: 'exclusive' })
  taxType: 'inclusive' | 'exclusive';

  @Column()
  warehouseId: string;

  @Column({ type: 'varchar', nullable: true })
  category: string | null;

  @Column({ type: 'varchar', nullable: true })
  brand: string | null;

  @Column({ type: 'varchar', nullable: true })
  model: string | null;

  @Column({ type: 'varchar', nullable: true })
  barcodeSymbology: string | null;

  @Column({ default: false })
  featured: boolean;

  @Column({ default: false })
  hasCommission: boolean;

  @Column({ type: 'varchar', nullable: true })
  commissionType: 'percent' | 'fixed' | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: nullableNumericColumn,
  })
  commissionValue: number | null;

  @Column({ type: 'varchar', nullable: true })
  note: string | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: nullableNumericColumn,
  })
  stockAlert: number | null;

  @Column({ type: 'varchar', nullable: true })
  imageUrl: string | null;

  @Column({ type: 'jsonb', nullable: true })
  imageUrls: string[] | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz' })
  updatedAt: Date;
}
