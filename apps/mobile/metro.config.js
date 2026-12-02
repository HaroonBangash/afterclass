// Metro configuration for the AfterClass monorepo.
//
// Expo's default config already watches the workspace root. On top of that, the shared
// workspace packages are resolved straight to their TypeScript source instead of through
// the node_modules junctions npm creates. That matters on Windows: a junction created from
// a shell whose drive letter was lower-case (d:\) resolves to a path Metro treats as a
// different file from D:\, and the import fails. Resolving by path avoids the junction.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");
const config = getDefaultConfig(projectRoot);

/** Packages that are safe on a device: no Node.js APIs, no secrets. */
const SHARED_PACKAGES = {
  "@afterclass/core": path.join(workspaceRoot, "packages", "core", "src", "index.ts"),
  "@afterclass/design-tokens": path.join(workspaceRoot, "packages", "design-tokens", "src", "index.ts"),
  "@afterclass/api-client": path.join(workspaceRoot, "packages", "api-client", "src", "index.ts"),
};

const upstreamResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "@afterclass/server" || moduleName.startsWith("@afterclass/server/")) {
    // The backend package holds database access and secrets handling. It must never be bundled into an app.
    throw new Error("@afterclass/server is server-only and cannot be imported from the mobile app. Use @afterclass/api-client.");
  }
  const sharedSource = SHARED_PACKAGES[moduleName];
  if (sharedSource) return { type: "sourceFile", filePath: sharedSource };
  return (upstreamResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
