/* eslint-disable @typescript-eslint/no-require-imports -- Webpack loads this as a CommonJS module. */
const instrument = require("./instrument.cjs");

module.exports = function coverageLoader(source) {
  return instrument(source, this.resourcePath).code;
};
