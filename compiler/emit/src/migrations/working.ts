import { sha256Of, type FileArtifact, type WorkingMigrations } from "@kaninabe/base/artifact";
import type { Finding } from "@kaninabe/base/findings";
import type { Placed } from "./place.ts";
import { ONCE_GENERATED, report, unsupported } from "./report.ts";

/** The generated files of the working tree must be made again byte for byte. Where there is none, this is the first generation. */
export function compareWithWorking(files: readonly FileArtifact[], placed: readonly Placed[], working: WorkingMigrations): readonly Finding[] {
  const kept = working.files.filter(({ generated }) => generated);
  if (kept.length === 0) return [];
  const atOf = (file: string) => placed.find(({ name }) => name.file === file)?.name.at;
  return [
    ...files.flatMap(({ key: file, text }): Finding[] => {
      const same = kept.find(({ name }) => name === file);
      if (same === undefined) return [unsupported("MG9", { file, at: atOf(file), message: "The working tree has generated migrations, and this one is not among them." })];
      return same.sha256 === sha256Of(text) ? [] : [unsupported("MG3", { file, at: atOf(file), message: "The generated text differs from the file of this name in the working tree." })];
    }),
    ...kept.filter(({ name }) => !files.some(({ key }) => key === name)).map(({ name }) => unsupported("MG9", { file: name, message: "This generated migration is in the working tree, and nothing makes it any more." })),
    ...kept.flatMap(({ name: file, objects }) => objects.flatMap((id): Finding[] => {
      const now = placed.find(({ object }) => object.id === id)?.name.file;
      if (now === file) return [];
      const moved = unsupported("MG9", { file, at: atOf(file), message: `${id} is in this file of the working tree, and ${now === undefined ? "nothing makes it any more" : `${now} makes it now`}.` });
      const isAgain = now !== undefined && now < file && kept.some(({ name, objects: others }) => name === now && others.includes(id));
      return isAgain ? [moved, report("MG10", { file, at: atOf(file), message: `${now} makes ${id}, and this later file makes it again: a database that got both has the later one.`, fix: ONCE_GENERATED })] : [moved];
    })),
  ];
}
