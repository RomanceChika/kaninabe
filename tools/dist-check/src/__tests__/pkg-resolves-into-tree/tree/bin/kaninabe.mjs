// A stand-in `bin` that serves the two routes of stage 1: each command runs the file of the same name in the module `cli`, which the module tree puts in compiler/cli.
const served = ["verify", "generate"];
if (!served.includes(process.argv[2])) {
  console.error(`unknown command: ${process.argv[2]}`);
  process.exit(2);
}
await import(`../compiler/cli/${process.argv[2]}.mjs`);
