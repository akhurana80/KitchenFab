const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Expo auto-detects the npm workspace and sets server root to the workspace root.
// The bundle URL path then becomes /apps/mobile-react/index.bundle — which is correct.
// Do NOT override watchFolders or unstable_serverRoot here.

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules/react-native/node_modules'),
];

// @sentry/react-native requires 'promise' which npm nests under react-native.
// extraNodeModules aliases it so Metro can find it regardless of server root.
config.resolver.extraNodeModules = {
  promise: path.resolve(workspaceRoot, 'node_modules/react-native/node_modules/promise'),
};


module.exports = config;
