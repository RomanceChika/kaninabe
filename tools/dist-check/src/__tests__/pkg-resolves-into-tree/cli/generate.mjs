// Not a file of this package: it is the file of the development tree that serves `generate` in pkg-ok, reached by a path that leaves the package. The route is run on a copy of the package, where that path leads to nothing, so the route is not served (an absolute path to a file of the development tree is stopped by node: see node-io.test.ts).
await import("../../pkg-ok/cli/generate.mjs");
