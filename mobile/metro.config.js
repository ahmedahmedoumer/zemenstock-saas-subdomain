const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("wasm");
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    middleware(req, res, next);
  };
};

// The Windows app is this same app with its records in a real file. `npm run build:desktop` sets this.
if (process.env.EXPO_PUBLIC_DESKTOP === "1") {
  config.resolver.resolveRequest = (context, moduleName, platform) =>
    moduleName === "expo-sqlite"
      ? { type: "sourceFile", filePath: path.join(__dirname, "lib/desktop/sqlite.ts") }
      : context.resolveRequest(context, moduleName, platform);
}

module.exports = withNativeWind(config, { input: "./global.css" });
