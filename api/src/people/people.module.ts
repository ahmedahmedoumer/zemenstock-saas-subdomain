import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { PurchasesModule } from '../purchases/purchases.module.js';
import { ReturnsModule } from '../returns/returns.module.js';
import { SalesModule } from '../sales/sales.module.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { Person } from './entities/person.entity.js';
import { PeopleController } from './people.controller.js';
import { PeopleService } from './people.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Person, Warehouse, Bank]), PurchasesModule, SalesModule, ReturnsModule],
  controllers: [PeopleController],
  providers: [PeopleService],
  exports: [PeopleService],
})
export class PeopleModule {}
