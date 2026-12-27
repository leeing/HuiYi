const fs = require("fs");
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Support pnpm's isolated node_modules layout (e.g. @babel/runtime injected by babel-preset-expo)
// while remaining a no-op for npm, yarn, or hoisted installs.
const pnpmHoistedDir = path.resolve(__dirname, "node_modules", ".pnpm", "node_modules");
if (fs.existsSync(pnpmHoistedDir)) {
  config.resolver.nodeModulesPaths = [
    ...(config.resolver.nodeModulesPaths || []),
    path.resolve(__dirname, "node_modules"),
    pnpmHoistedDir,
  ];
}

module.exports = config;
