import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Person } from '../people/entities/person.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { CompanySetting } from './company-setting.entity.js';
import { ExportsController } from './exports.controller.js';
import { ExportService } from './export.service.js';
import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CompanySetting, Person, Warehouse])],
  controllers: [SettingsController, ExportsController],
  providers: [SettingsService, ExportService],
  exports: [SettingsService],
})
export class SettingsModule {}
