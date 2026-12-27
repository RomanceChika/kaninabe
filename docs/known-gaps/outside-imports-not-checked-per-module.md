# The outside packages a module imports are not checked against a declaration

No check compares the outside packages that a module under `compiler/` or `packages/` imports with a declaration of that module: a package that the root `package.json` lists with a version can be imported from any module, and `arch check` and lint stay green (a package that it does not list is red, `import-name-unknown`; the check reads the name, not what is installed under it). A module row of `arch/v3/module-tree.json` has no field that declares an outside package.

The unit that builds the check is ST-147: it compares what each module declares with the root `dependencies` and with the packages seen in the imports. Until it lands, a diff that imports an already installed package without such a declaration is watched for in review. The change that closes this gap deletes this file.
