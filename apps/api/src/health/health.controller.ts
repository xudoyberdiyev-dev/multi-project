import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/auth/decorators';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
