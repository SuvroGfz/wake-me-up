// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Only matters for HTML; quotes are fine inside React Native <Text>
    rules: { 'react/no-unescaped-entities': 'off' },
  },
]);
