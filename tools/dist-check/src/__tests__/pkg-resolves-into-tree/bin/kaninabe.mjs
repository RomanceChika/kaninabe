// A stand-in `bin` that serves the routes of stage 1, but the target of `generate` is a file of the development tree, outside this package.
const targets = { verify: "../cli/verify.mjs", generate: "../cli/generate.mjs" };
const target = targets[process.argv[2]];
if (target === undefined) {
  console.error(`unknown command: ${process.argv[2]}`);
  process.exit(2);
}
await import(target);
