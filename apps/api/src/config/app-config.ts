export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  nodeEnv: string;
  port: number;
  jwtAccessSecret: string;
  /** Access token muddati, soniya (ADR-017: 15 daqiqa). */
  accessTokenTtlSec: number;
  /** Refresh token muddati, kun (ADR-017: 30 kun). */
  refreshTokenTtlDays: number;
  bcryptRounds: number;
}

export const MIN_JWT_SECRET_LENGTH = 32;

/**
 * Muhit o'zgaruvchilarini o'qiydi va tekshiradi.
 * Production'da JWT_ACCESS_SECRET bo'lmasa yoki 32 belgidan qisqa bo'lsa ilova ishga tushmaydi.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const secret = env.JWT_ACCESS_SECRET ?? '';

  if (!secret) {
    throw new Error('JWT_ACCESS_SECRET is not set');
  }
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    if (nodeEnv === 'production') {
      throw new Error(`JWT_ACCESS_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters`);
    }
    console.warn(
      `[config] JWT_ACCESS_SECRET is shorter than ${MIN_JWT_SECRET_LENGTH} characters (allowed only outside production)`,
    );
  }

  const rounds = Number(env.BCRYPT_ROUNDS ?? 12);
  if (!Number.isInteger(rounds) || rounds < 4 || rounds > 15) {
    throw new Error('BCRYPT_ROUNDS must be an integer between 4 and 15');
  }
  if (nodeEnv === 'production' && rounds < 10) {
    throw new Error('BCRYPT_ROUNDS must be at least 10 in production');
  }

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('PORT must be a positive integer');
  }

  return {
    nodeEnv,
    port,
    jwtAccessSecret: secret,
    accessTokenTtlSec: 15 * 60,
    refreshTokenTtlDays: 30,
    bcryptRounds: rounds,
  };
}
