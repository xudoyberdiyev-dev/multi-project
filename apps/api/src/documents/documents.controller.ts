import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import {
  IdempotencyKey,
  IdempotencyRequest,
} from '../common/idempotency/idempotency-key.decorator';
import { Page } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { DocumentSummary, DocumentView } from './document.mapper';
import { CancelInput, DocumentListQuery } from './documents.dto';
import { DocumentsService } from './documents.service';

@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @RequirePermission('document.view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: DocumentListQuery,
  ): Promise<Page<DocumentSummary>> {
    return this.documents.list(user, query);
  }

  @Get(':id')
  @RequirePermission('document.view')
  get(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<DocumentView> {
    return this.documents.get(user, id);
  }

  @Post(':id/cancel')
  @RequirePermission('document.cancel')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: CancelInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.documents.cancel(user, id, body.note, idem);
  }
}
