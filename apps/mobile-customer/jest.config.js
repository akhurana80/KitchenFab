/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  moduleNameMapper: {
    // stub native modules that can't run in Node
    '^react-native$': '<rootDir>/__tests__/__mocks__/react-native.ts',
    '^expo-secure-store$': '<rootDir>/__tests__/__mocks__/expo-secure-store.ts',
    '^expo-haptics$': '<rootDir>/__tests__/__mocks__/expo-haptics.ts',
    '^expo-constants$': '<rootDir>/__tests__/__mocks__/expo-constants.ts',
  },
  globals: {
    'ts-jest': { tsconfig: { jsx: 'react' } },
  },
};
