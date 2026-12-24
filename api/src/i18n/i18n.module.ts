import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { I18nController } from './i18n.controller.js';
import { I18nService } from './i18n.service.js';
import { LocaleEntry } from './locale-entry.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([LocaleEntry])],
  controllers: [I18nController],
  providers: [I18nService],
  exports: [I18nService],
})
export class I18nModule {}
