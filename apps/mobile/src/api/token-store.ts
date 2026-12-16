import type { KeyValueStore } from '../lib/secure-storage';
import type { StoredTokens, TokenStore } from './client';

/** Tokenlar faqat xavfsiz xotirada (AsyncStorage emas). */
export const ACCESS_KEY = 'ms.accessToken';
export const REFRESH_KEY = 'ms.refreshToken';

export function createTokenStore(storage: KeyValueStore): TokenStore {
  return {
    async load(): Promise<StoredTokens | null> {
      const [accessToken, refreshToken] = await Promise.all([
        storage.getItem(ACCESS_KEY),
        storage.getItem(REFRESH_KEY),
      ]);
      return refreshToken ? { accessToken: accessToken ?? '', refreshToken } : null;
    },
    async save(tokens) {
      await storage.setItem(REFRESH_KEY, tokens.refreshToken);
      await storage.setItem(ACCESS_KEY, tokens.accessToken);
    },
    async clear() {
      await Promise.all([storage.deleteItem(ACCESS_KEY), storage.deleteItem(REFRESH_KEY)]);
    },
  };
}
