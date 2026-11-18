const { getDefaultConfig } = require('expo/metro-config');
// This is an independent native application, not a Next.js static export.
module.exports = getDefaultConfig(__dirname);
