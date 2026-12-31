/* eslint-disable @typescript-eslint/no-require-imports -- Shared with the CommonJS Webpack loader. */
const { transformSync } = require("@babel/core");
const typescript = require("@babel/plugin-transform-typescript").default;
const { programVisitor } = require("istanbul-lib-instrument");

module.exports = function instrument(source, filename) {
  let coverage;
  const { code } = transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: filename.endsWith(".tsx") ? ["jsx"] : [] },
    plugins: [
      [typescript, { allowNamespaces: true }],
      ({ types }) => ({
        visitor: {
          Program: {
            exit(path) {
              const visitor = programVisitor(types, filename, {
                coverageGlobalScope: "globalThis",
                coverageGlobalScopeFunc: false,
              });
              visitor.enter(path);
              coverage = visitor.exit(path).fileCoverage;
            },
          },
        },
      }),
    ],
  });
  return { code, coverage };
};
