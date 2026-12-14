import { Controller, Get, Query } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page, PageQuery } from '../common/pagination/cursor';
import { AuditLogsService, AuditLogView } from './audit-logs.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** GET /audit-logs filtrlari (FR-TIZ-06, S-91). */
export class AuditLogQuery extends PageQuery {
  @IsOptional()
  @Matches(DATE, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @Matches(DATE, { message: 'to must be YYYY-MM-DD' })
  to?: string;

  /** Aniq amal (`document.cancel`) yoki prefiks (`document.`). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  entityType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  entityId?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;
}

@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly logs: AuditLogsService) {}

  @Get()
  @RequirePermission('audit.view')
  list(@CurrentUser() user: AuthUser, @Query() query: AuditLogQuery): Promise<Page<AuditLogView>> {
    return this.logs.list(user, query);
  }
}
