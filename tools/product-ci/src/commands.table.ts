import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "classify",
    summary:
      "Names the checks that the changed paths of a product need, from the `roots` of its `product.md`: one of verify, fresh, typecheck, lint and unit per line (all five for a path in none of the three known shapes, nothing for a document outside every root other than the `product.md` of the product root), exits 2 and answers nothing for roots that cannot be read, for a path that is not a normal relative path, and for an empty list.",
    args: [
      { name: "root", summary: "Path of the root of the product (the folder that holds `product.md`)" },
      { name: "path", summary: "A changed path, relative to the product root (a rename gives both sides, a deletion the deleted path)", optional: true, repeat: true },
    ],
    when: ["product"],
  },
  {
    name: "copies",
    summary:
      "Compares each copied workflow of a product with its template in the framework mount `kaninabe/`, byte for byte: exits 1 and names every copy that differs or is missing, exits 2 when a template or a copy cannot be judged (missing mount, not a plain file, a link, unreadable), and otherwise exits 0 without reading `product.md`.",
    args: [{ name: "root", summary: "Path of the root of the product" }],
    when: ["product"],
  },
] as const satisfies readonly CommandRow[];
