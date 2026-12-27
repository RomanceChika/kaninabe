/**
 * The settings of one run of Stryker, every one of them from here: Stryker reads a settings file of the tree only when it is not given one.
 * `folder` is the folder of the run, relative to the root. The types are not switched off, because that writes a comment at the top of the
 * files, and the tests that read a position then fail. No link to `node_modules` is made: the copy is inside the tree and finds the one of the
 * root, and Stryker would look for more of them in the copies of the other runs.
 */
export const strykerSettings = (paths: readonly string[], folder: string) => ({
  testRunner: "vitest",
  plugins: [import.meta.resolve("@stryker-mutator/vitest-runner")],
  vitest: { configFile: "vitest.v3.config.mts" },
  mutate: paths,
  coverageAnalysis: "perTest",
  disableTypeChecks: false,
  checkers: [],
  reporters: ["json"],
  jsonReporter: { fileName: `${folder}/report.json` },
  tempDirName: `${folder}/copy`,
  ignorePatterns: [".build"],
  symlinkNodeModules: false,
});
