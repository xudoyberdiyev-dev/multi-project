import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page, PageQuery } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { DebtSmsInput, SmsTemplateInput } from './sms.dto';
import { SmsMessageView, SmsService, SmsTemplateView } from './sms.service';

@Controller()
export class SmsController {
  constructor(private readonly sms: SmsService) {}

  @Get('settings/sms-template')
  @RequirePermission('settings.manage')
  getTemplate(@CurrentUser() user: AuthUser): Promise<SmsTemplateView> {
    return this.sms.getTemplate(user);
  }

  @Put('settings/sms-template')
  @RequirePermission('settings.manage')
  putTemplate(
    @CurrentUser() user: AuthUser,
    @Body() body: SmsTemplateInput,
  ): Promise<SmsTemplateView> {
    return this.sms.saveTemplate(user, body.text);
  }

  @Post('customers/:id/sms')
  @RequirePermission('sms.send')
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: DebtSmsInput,
  ): Promise<SmsMessageView[]> {
    return this.sms.sendDebtSms(user, id, body?.currency);
  }

  @Get('customers/:id/sms')
  @RequirePermission('customer.view')
  history(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Query() query: PageQuery,
  ): Promise<Page<SmsMessageView>> {
    return this.sms.listForCustomer(user, id, query);
  }
}
