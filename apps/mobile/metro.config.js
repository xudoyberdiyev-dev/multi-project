// Expo monorepo'ni o'zi taniydi: ildiz `node_modules` va `packages/shared` kuzatiladi.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
