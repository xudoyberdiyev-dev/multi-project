import { Controller, Get, Param, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { ReportResult } from './report.types';
import { ReportQuery } from './reports.dto';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get(':name')
  @RequirePermission('report.view')
  run(
    @CurrentUser() user: AuthUser,
    @Param('name') name: string,
    @Query() query: ReportQuery,
  ): Promise<ReportResult> {
    return this.reports.run(user, name, query);
  }
}
