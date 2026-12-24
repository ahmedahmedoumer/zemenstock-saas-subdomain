import { Controller, Get, Header, Query } from '@nestjs/common';
import { RequiresPermission } from '../access/access.decorators.js';
import { AuditQueryDto } from './audit-query.dto.js';
import { AuditService } from './audit.service.js';

@RequiresPermission('user-role', { action: 'view' })
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  findAll(@Query() query: AuditQueryDto) {
    return this.audit.findAll(query);
  }
}
