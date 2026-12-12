import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  PHONE_PATTERN,
  Trim,
} from '../../common/validation/validation';

const PHONE_MESSAGE = 'phone must be in international format, e.g. +998901234567';

export class LoginRequest {
  @Trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX)
  password: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  deviceName?: string;
}

export class RefreshRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  refreshToken: string;
}

export class ResetRequest {
  @Trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone: string;
}

export class ResetConfirm {
  @Trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code: string;

  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  newPassword: string;
}

export class PasswordChange {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX)
  oldPassword: string;

  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  newPassword: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Access token muddati, soniya. */
  expiresIn: number;
}
