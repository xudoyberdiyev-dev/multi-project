import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Public } from '../common/auth/decorators';
import { AuthService } from './auth.service';
import {
  LoginRequest,
  RefreshRequest,
  ResetConfirm,
  ResetRequest,
  TokenPair,
} from './dto/auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: LoginRequest): Promise<TokenPair> {
    return this.auth.login(body);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: RefreshRequest): Promise<TokenPair> {
    return this.auth.refresh(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthUser, @Body() body: RefreshRequest): Promise<void> {
    await this.auth.logout(user.userId, body.refreshToken);
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(204)
  async requestReset(@Body() body: ResetRequest): Promise<void> {
    await this.auth.requestPasswordReset(body.phone);
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(204)
  async confirmReset(@Body() body: ResetConfirm): Promise<void> {
    await this.auth.confirmPasswordReset(body);
  }
}
