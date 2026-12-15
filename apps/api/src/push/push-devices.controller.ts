import { Body, Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser } from '../common/auth/decorators';
import { PushDeviceInput, PushDeviceView } from './push.dto';
import { PushService } from './push.service';

/**
 * Joriy foydalanuvchining push qurilmalari (docs/sprint-6.md). Faqat kirgan bo'lish kifoya —
 * qaysi eslatmalar kelishi `notification.view` huquqi bilan yuborishda tekshiriladi.
 */
@Controller('me/push-devices')
export class PushDevicesController {
  constructor(private readonly push: PushService) {}

  /** Idempotent: bir xil token qayta yuborilsa yozuv yangilanadi (Idempotency-Key shart emas). */
  @Post()
  @HttpCode(200)
  register(@CurrentUser() user: AuthUser, @Body() body: PushDeviceInput): Promise<PushDeviceView> {
    return this.push.register(user, body);
  }

  /** Chiqishda yoki bildirishnomalar o'chirilganda; token topilmasa ham 204. */
  @Delete(':token')
  @HttpCode(204)
  unregister(@CurrentUser() user: AuthUser, @Param('token') token: string): Promise<void> {
    return this.push.unregister(user, token);
  }
}
