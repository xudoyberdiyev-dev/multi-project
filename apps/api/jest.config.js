/** @type {import('jest').Config} */
const tsJest = ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json', isolatedModules: false }];

module.exports = {
  // e2e testlar bitta test bazasini ishlatadi, shuning uchun fayllar ketma-ket bajariladi.
  maxWorkers: 1,
  testTimeout: 30000,
  projects: [
    {
      displayName: 'unit',
      testEnvironment: 'node',
      rootDir: __dirname,
      roots: ['<rootDir>/src'],
      testRegex: '.*\\.spec\\.ts$',
      setupFiles: ['reflect-metadata'],
      transform: { '^.+\\.ts$': tsJest },
      moduleFileExtensions: ['ts', 'js', 'json'],
    },
    {
      displayName: 'e2e',
      testEnvironment: 'node',
      rootDir: __dirname,
      roots: ['<rootDir>/test'],
      testRegex: '.*\\.e2e-spec\\.ts$',
      transform: { '^.+\\.ts$': tsJest },
      moduleFileExtensions: ['ts', 'js', 'json'],
      globalSetup: '<rootDir>/test/global-setup.ts',
      setupFiles: ['reflect-metadata', '<rootDir>/test/load-env.ts'],
      setupFilesAfterEnv: ['<rootDir>/test/reset-db.ts'],
    },
  ],
};
