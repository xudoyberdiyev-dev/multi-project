import { fetch as expoFetch } from 'expo/fetch';
import { createContext, useContext, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { createApiClient, type ApiClient, type FetchFn } from './api/client';
import { createEndpoints, type Endpoints } from './api/endpoints';
import { createTokenStore } from './api/token-store';
import { API_URL } from './config';
import { secureStorage } from './lib/secure-storage';
import { deviceBiometrics, type Biometrics } from './lock/biometrics';
import { createPinStore, type PinStore } from './lock/pin';
import { expoPushNative, installForegroundHandler } from './push/native';
import { createPushService, type PushService } from './push/push';

/** Ilova bo'ylab yagona obyektlar; testlarda soxtalari beriladi. */
export interface Services {
  api: ApiClient;
  endpoints: Endpoints;
  pins: PinStore;
  biometrics: Biometrics;
  /** Expo push bildirishnomalar (Sprint 6). */
  push: PushService;
  apiUrl: string;
  deviceName: string;
  /** Refresh rad etilganda (sessiya tugadi) chaqiriladi; obunani bekor qilish funksiyasini qaytaradi. */
  onSessionExpired(listener: () => void): () => void;
}

export function createServices(): Services {
  const listeners = new Set<() => void>();
  const api = createApiClient({
    baseUrl: API_URL,
    fetch: expoFetch as unknown as FetchFn,
    tokens: createTokenStore(secureStorage),
    onSessionExpired: () => listeners.forEach((l) => l()),
  });
  const endpoints = createEndpoints(api);
  installForegroundHandler();
  return {
    api,
    endpoints,
    pins: createPinStore(secureStorage),
    biometrics: deviceBiometrics,
    push: createPushService({ storage: secureStorage, endpoints, native: expoPushNative }),
    apiUrl: API_URL,
    deviceName: `Multishop ${Platform.OS}`,
    onSessionExpired(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider({
  services,
  children,
}: {
  services: Services;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const ctx = useContext(ServicesContext);
  if (!ctx) throw new Error('useServices must be used inside ServicesProvider');
  return ctx;
}

export const useEndpoints = (): Endpoints => useServices().endpoints;
