import { Controller, Get } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { DashboardService, DashboardView } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @RequirePermission('dashboard.view')
  get(@CurrentUser() user: AuthUser): Promise<DashboardView> {
    return this.dashboard.get(user);
  }
}
