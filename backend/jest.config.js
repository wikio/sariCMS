/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: { allowJs: true } }],
  },
  // @nestjs/cache-manager|config|jwt|passport|schedule sont ESM-only (type:module)
  // sans entrée CJS : jest (CJS) doit les transformer, les autres restent ignorés.
  transformIgnorePatterns: [
    'node_modules/(?!(@nestjs/cache-manager|@nestjs/config|@nestjs/jwt|@nestjs/passport|@nestjs/schedule)/)',
  ],
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
