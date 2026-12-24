import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { BanksController } from './banks.controller.js';
import { BanksService } from './banks.service.js';
import { Bank } from './entities/bank.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Bank, Transaction])],
  controllers: [BanksController],
  providers: [BanksService],
  exports: [BanksService],
})
export class BanksModule {}
