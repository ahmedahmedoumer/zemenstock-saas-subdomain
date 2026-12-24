import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { ProductionLine } from './entities/production-line.entity.js';
import { ProductionRun } from './entities/production.entity.js';
import { RecipeLine } from './entities/recipe-line.entity.js';
import { Recipe } from './entities/recipe.entity.js';
import { ProductionController } from './production.controller.js';
import { ProductionService } from './production.service.js';
import { RecipesController } from './recipes.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([Recipe, RecipeLine, ProductionRun, ProductionLine, Warehouse, Product, Stock])],
  controllers: [RecipesController, ProductionController],
  providers: [ProductionService],
  exports: [ProductionService],
})
export class ProductionModule {}
