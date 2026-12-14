import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { NotificationListQuery } from './notifications.dto';
import { NotificationsService, NotificationView } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @RequirePermission('notification.view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: NotificationListQuery,
  ): Promise<Page<NotificationView>> {
    return this.notifications.list(user, query);
  }

  @Get('unread-count')
  @RequirePermission('notification.view')
  unreadCount(@CurrentUser() user: AuthUser): Promise<{ count: number }> {
    return this.notifications.unreadCount(user);
  }

  @Post('read-all')
  @HttpCode(200)
  @RequirePermission('notification.view')
  readAll(@CurrentUser() user: AuthUser): Promise<{ updated: number }> {
    return this.notifications.markAllRead(user);
  }

  @Post(':id/read')
  @HttpCode(204)
  @RequirePermission('notification.view')
  read(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<void> {
    return this.notifications.markRead(user, id);
  }
}
