import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { TransferLine } from './entities/transfer-line.entity.js';
import { Transfer } from './entities/transfer.entity.js';
import { TransfersController } from './transfers.controller.js';
import { TransfersService } from './transfers.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Transfer, TransferLine, Warehouse, Person, Product, Stock])],
  controllers: [TransfersController],
  providers: [TransfersService],
  exports: [TransfersService],
})
export class TransfersModule {}
