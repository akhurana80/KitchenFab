// Workspace-root Metro config — used when Expo CLI detects the monorepo and
// starts Metro from the workspace root instead of the individual app directory.
// This proxies to apps/mobile-react/metro.config.js while also fixing the
// promise/setimmediate resolution needed by @sentry/react-native.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const workspaceRoot = __dirname;
const projectRoot = path.resolve(workspaceRoot, 'apps/mobile-react');

const config = getDefaultConfig(projectRoot);

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules/react-native/node_modules'),
];

config.resolver.extraNodeModules = {
  promise: path.resolve(workspaceRoot, 'node_modules/react-native/node_modules/promise'),
};

module.exports = config;
