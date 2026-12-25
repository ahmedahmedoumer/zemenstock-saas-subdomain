import { Module } from '@nestjs/common';
import { I18nModule } from '../i18n/i18n.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AssistantController } from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';

@Module({
  imports: [SettingsModule, I18nModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
