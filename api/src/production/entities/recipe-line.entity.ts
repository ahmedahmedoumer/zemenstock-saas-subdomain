import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { numericColumn } from '../../common/column.js';

@Entity('recipe_lines')
export class RecipeLine {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;

  @Index()
  @Column()
  recipeId: string;

  @Index()
  @Column()
  productId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  qty: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericColumn })
  wastePercent: number;
}
