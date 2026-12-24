import { Column, Entity, Index, PrimaryColumn, Unique } from 'typeorm';
import { nullableNumericColumn, numericColumn } from '../common/column.js';

export type StoreAddressSnapshot = {
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  country: string;
  postalCode: string | null;
};

export type StoreOrderStatus = 'placed' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';

@Index(['tenantId', 'personId'], { unique: true })
@Index(['tenantId', 'email'], { unique: true })
@Entity('store_accounts')
export class StoreAccount {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  personId: string;

  @Column()
  email: string;

  @Column()
  passwordHash: string;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('store_sessions')
export class StoreSession {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Index()
  @Column()
  accountId: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('store_addresses')
export class StoreAddress {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Index()
  @Column()
  personId: string;

  @Column({ type: 'varchar', nullable: true })
  label: string | null;

  @Column()
  fullName: string;

  @Column()
  phone: string;

  @Column()
  line1: string;

  @Column({ type: 'varchar', nullable: true })
  line2: string | null;

  @Column()
  city: string;

  @Column({ type: 'varchar', nullable: true })
  region: string | null;

  @Column()
  country: string;

  @Column({ type: 'varchar', nullable: true })
  postalCode: string | null;

  @Column({ default: false })
  isDefault: boolean;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Index(['tenantId', 'slug'], { unique: true })
@Entity('store_categories')
export class StoreCategory {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  name: string;

  @Column()
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', nullable: true })
  imageUrl: string | null;

  @Column({ type: 'varchar', nullable: true })
  parentId: string | null;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Column({ default: true })
  published: boolean;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('store_brands')
export class StoreBrand {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  name: string;

  @Column()
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', nullable: true })
  imageUrl: string | null;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Column({ default: true })
  published: boolean;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('store_collections')
export class StoreCollection {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  name: string;

  @Column()
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', nullable: true })
  imageUrl: string | null;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Column({ type: 'int', default: 10 })
  displayLimit: number;

  @Column({ default: true })
  published: boolean;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('store_collection_products')
@Unique(['collectionId', 'productId'])
export class StoreCollectionProduct {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Index()
  @Column()
  collectionId: string;

  @Index()
  @Column()
  productId: string;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;
}

@Index(['tenantId', 'code'], { unique: true })
@Entity('store_discounts')
export class StoreDiscount {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  code: string;

  @Column()
  name: string;

  @Column({ type: 'varchar' })
  type: 'percent' | 'fixed';

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  value: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true, transformer: nullableNumericColumn })
  minSubtotal: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  startsAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  @Column({ default: true })
  active: boolean;

  @Column({ default: false })
  listed: boolean;

  @Column({ type: 'int', nullable: true })
  usageLimit: number | null;

  @Column({ type: 'int', default: 0 })
  usedCount: number;

  @Column({ type: 'varchar', nullable: true })
  productId: string | null;

  @Column({ type: 'varchar', nullable: true })
  category: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('store_reviews')
export class StoreReview {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Index()
  @Column()
  productId: string;

  @Index()
  @Column()
  personId: string;

  @Column()
  authorName: string;

  @Column({ type: 'int' })
  rating: number;

  @Column({ type: 'varchar', nullable: true })
  title: string | null;

  @Column({ type: 'text' })
  body: string;

  @Column({ default: true })
  published: boolean;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Index(['tenantId', 'productId'], { unique: true })
@Entity('store_featured')
export class StoreFeatured {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  productId: string;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;
}

@Entity('store_listings')
export class StoreListing {
  @PrimaryColumn()
  productId: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column({ default: true })
  published: boolean;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true, transformer: nullableNumericColumn })
  compareAtPrice: number | null;
}

@Entity('store_carts')
export class StoreCart {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column({ type: 'varchar', nullable: true })
  personId: string | null;

  @Column({ type: 'varchar', nullable: true })
  couponCode: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('store_cart_items')
@Unique(['cartId', 'productId'])
export class StoreCartItem {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Index()
  @Column()
  cartId: string;

  @Column()
  productId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  qty: number;
}

@Entity('store_wishlist')
@Unique(['personId', 'productId'])
export class StoreWishlist {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Index()
  @Column()
  personId: string;

  @Column()
  productId: string;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('store_shipping_methods')
export class StoreShippingMethod {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  price: number;

  @Column({ default: true })
  active: boolean;

  @Column({ type: 'int', default: 0 })
  minDays: number;

  @Column({ type: 'int', default: 0 })
  maxDays: number;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;
}

@Entity('store_banners')
export class StoreBanner {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  title: string;

  @Column({ type: 'varchar', nullable: true })
  subtitle: string | null;

  @Column({ type: 'varchar', nullable: true })
  imageUrl: string | null;

  @Column({ type: 'varchar', nullable: true })
  linkUrl: string | null;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Column({ default: true })
  active: boolean;
}

@Entity('store_settings')
export class StoreSetting {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  storeName: string;

  @Column()
  currency: string;

  @Column()
  currencySymbol: string;

  @Column({ type: 'varchar', nullable: true })
  supportEmail: string | null;

  @Column({ type: 'numeric', precision: 8, scale: 2, transformer: numericColumn })
  taxPercent: number;

  @Column({ type: 'varchar', nullable: true })
  onlineWarehouseId: string | null;
}

@Entity('store_inquiries')
export class StoreInquiry {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  kind: 'contact' | 'newsletter';

  @Column({ type: 'varchar', nullable: true })
  name: string | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', nullable: true })
  subject: string | null;

  @Column({ type: 'text', nullable: true })
  message: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;
}

@Index(['tenantId', 'saleId'], { unique: true })
@Index(['tenantId', 'reference'], { unique: true })
@Entity('store_orders')
export class StoreOrder {
  @PrimaryColumn()
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  tenantId: string | null;


  @Column()
  saleId: string;

  @Column()
  reference: string;

  @Index()
  @Column()
  personId: string;

  @Column()
  email: string;

  @Column({ type: 'varchar', nullable: true })
  shippingMethodId: string | null;

  @Column()
  shippingName: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  shippingAmount: number;

  @Column({ type: 'varchar', nullable: true })
  discountCode: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  discountAmount: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  taxAmount: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericColumn })
  payable: number;

  @Column({ type: 'varchar', nullable: true })
  paymentMethod: 'cash' | 'bank' | null;

  @Column({ type: 'varchar' })
  paymentStatus: 'pending' | 'paid';

  @Column({ type: 'varchar' })
  status: StoreOrderStatus;

  @Column({ type: 'jsonb' })
  address: StoreAddressSnapshot;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz' })
  updatedAt: Date;
}
