import { Body, Controller, Get, Put } from '@nestjs/common';
import { SaveSettingsDto } from './dto/save-settings.dto.js';
import { SettingsService } from './settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get() {
    return this.settings.get();
  }

  @Put()
  save(@Body() body: SaveSettingsDto) {
    return this.settings.save(body);
  }
}
