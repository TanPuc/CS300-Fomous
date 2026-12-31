import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentUpgrade: "security",
    authInterrupts: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

if (process.env.FOMOUS_SYSTEM_COVERAGE === "1") {
  nextConfig.distDir = "coverage/next";
  nextConfig.typescript = { tsconfigPath: "tsconfig.coverage.json" };
  nextConfig.webpack = (config) => {
    config.module.rules.push({
      test: /\.tsx?$/,
      include: path.resolve("src"),
      exclude: [/\.d\.ts$/, /\.unit\.test\.tsx?$/, /[\\/]database[\\/]tests[\\/]/],
      enforce: "pre",
      use: path.resolve("scripts/coverage/webpack-loader.cjs"),
    });
    return config;
  };
}

export default nextConfig;
