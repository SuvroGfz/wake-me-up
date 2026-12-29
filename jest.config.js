const androidPreset = require('jest-expo/android/jest-preset');
const { resolveBabelConfig } = require('jest-expo/src/resolveBabelConfig');

// jest-expo's Android preset leaves out Expo's default Babel config when a project has none of its own.
const transform = { ...androidPreset.transform };
const [babelJest, babelOptions] = transform['\\.[jt]sx?$'];
transform['\\.[jt]sx?$'] = [babelJest, { ...babelOptions, configFile: resolveBabelConfig(process.cwd()) }];

module.exports = {
    ...androidPreset,
    transform,
    moduleNameMapper: { ...androidPreset.moduleNameMapper, '^@/(.*)$': '<rootDir>/$1' },
    setupFilesAfterEnv: [...(androidPreset.setupFilesAfterEnv ?? []), '<rootDir>/test-utils/setup.tsx'],
    testPathIgnorePatterns: ['/node_modules/', '/android/', '/backups/'],
    // The first render loads the whole app
    testTimeout: 30_000,
};
