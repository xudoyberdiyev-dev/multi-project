// Testlarda tashqi tarmoqqa so'rov yo'q: har test fetch'ni o'zi beradi (mock).
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

beforeEach(() => {
  globalThis.fetch = jest.fn(() => {
    throw new Error('Real network calls are not allowed in tests');
  }) as unknown as typeof fetch;
});

// Push (Sprint 6): native modul testlarda chaqirilmaydi; push testlari o'z mock'ini beradi.
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
  getExpoPushTokenAsync: jest.fn(async () => {
    throw new Error('no push in tests');
  }),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
}));
