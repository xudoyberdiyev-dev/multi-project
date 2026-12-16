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
