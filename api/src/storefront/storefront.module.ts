import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { SalesModule } from '../sales/sales.module.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { AccountService } from './account.service.js';
import { AdewireController } from './adewire.controller.js';
import { AdewireService } from './adewire.service.js';
import { AdminService } from './admin.service.js';
import { CartService } from './cart.service.js';
import { CatalogService } from './catalog.service.js';
import { CheckoutService } from './checkout.service.js';
import {
  StoreAccount,
  StoreAddress,
  StoreBanner,
  StoreBrand,
  StoreCart,
  StoreCartItem,
  StoreCategory,
  StoreCollection,
  StoreCollectionProduct,
  StoreDiscount,
  StoreFeatured,
  StoreInquiry,
  StoreListing,
  StoreOrder,
  StoreReview,
  StoreSession,
  StoreSetting,
  StoreShippingMethod,
  StoreWishlist,
} from './entities.js';
import { OptionalCustomerGuard, StoreAdminGuard, StoreAuthService, StoreCustomerGuard } from './guards.js';
import { ProductOptionsController } from './product-options.controller.js';
import { StorefrontAdminController } from './storefront-admin.controller.js';
import { StorefrontController } from './storefront.controller.js';

const entities = [
  StoreAccount,
  StoreSession,
  StoreAddress,
  StoreCategory,
  StoreBrand,
  StoreCollection,
  StoreCollectionProduct,
  StoreDiscount,
  StoreReview,
  StoreFeatured,
  StoreInquiry,
  StoreListing,
  StoreCart,
  StoreCartItem,
  StoreWishlist,
  StoreShippingMethod,
  StoreBanner,
  StoreSetting,
  StoreOrder,
  Product,
  Stock,
  Warehouse,
  Bank,
  Person,
];

@Module({
  imports: [TypeOrmModule.forFeature(entities), SalesModule],
  controllers: [ProductOptionsController, StorefrontController, StorefrontAdminController, AdewireController],
  providers: [
    CatalogService,
    CartService,
    AccountService,
    CheckoutService,
    AdminService,
    AdewireService,
    StoreAuthService,
    StoreCustomerGuard,
    OptionalCustomerGuard,
    StoreAdminGuard,
  ],
})
export class StorefrontModule {}
