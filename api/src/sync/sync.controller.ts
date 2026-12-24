import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { SyncPushDto } from './dto/sync.dto.js';
import { SyncService } from './sync.service.js';
import { AnyStaff } from '../access/access.decorators.js';

@AnyStaff()
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('push')
  push(@Body() body: SyncPushDto) {
    return this.sync.push(body);
  }

  @Get('pull')
  pull(@Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.sync.pull(cursor, limit);
  }
}
