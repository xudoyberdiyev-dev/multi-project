import { IsIn, IsOptional } from 'class-validator';
import { PageQuery } from '../common/pagination/cursor';

export class NotificationListQuery extends PageQuery {
  @IsOptional()
  @IsIn(['true', 'false'])
  unreadOnly?: 'true' | 'false';
}
