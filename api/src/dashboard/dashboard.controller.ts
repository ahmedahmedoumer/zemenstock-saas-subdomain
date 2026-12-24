import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service.js';
import { DashboardQueryDto } from './dto/dashboard-query.dto.js';
import { RequiresPermission } from '../access/access.decorators.js';
import { enforcedReportScope } from '../access/policy.js';

@RequiresPermission(['dashboard', 'reports'])
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  report(@Query() query: DashboardQueryDto) {
    return this.dashboard.report({ ...query, ...enforcedReportScope() });
  }
}
