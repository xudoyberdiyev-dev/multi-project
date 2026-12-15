import { Locale } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Trim } from '../common/validation/validation';

/** Expo push token: `ExponentPushToken[...]` yoki `ExpoPushToken[...]`. */
export const EXPO_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,180}\]$/;

export const PUSH_PLATFORMS = ['ios', 'android'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** POST /me/push-devices. */
export class PushDeviceInput {
  @Trim()
  @IsString()
  @MaxLength(200)
  @Matches(EXPO_TOKEN_PATTERN, { message: 'expoPushToken must be an Expo push token' })
  expoPushToken: string;

  @IsIn(PUSH_PLATFORMS)
  platform: PushPlatform;

  /** Qurilma ro'yxatdan o'tgandagi ilova tili (ma'lumot uchun; matn — User.locale bo'yicha). */
  @IsOptional()
  @IsEnum(Locale)
  locale?: Locale | null;
}

export interface PushDeviceView {
  id: string;
  expoPushToken: string;
  platform: string;
  locale: Locale | null;
  createdAt: string;
  lastSeenAt: string;
}
