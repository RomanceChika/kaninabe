/**
 * 題材の「キー無し」の出力の目録(生成した file の相対パス → 内容の sha256)を作り、固定の目録と比べる道具。
 *
 * 「実装の範囲(`implemented`)のキーが無ければ、出力は 1 byte も変わらない」を **この PR より前の出力**に対して固定するための物差しである。
 * 比べる 2 つが同じ版の生成器から出ていると(同じ変更で両方が動くと)、変わったことに気づけない。だから目録は **コミットして置く**
 * (`__tests__/fixtures/generated-manifests/{題材}.sha256`。`sha256sum` と同じ「hash 2 つの空白 パス」の行で、パス順)。生成の出力を変える変更は、この目録の更新で宣言する(basis の変更)。
 *
 * 更新の道: `UPDATE_GENERATED_MANIFEST=1` を付けて `generated-manifest.test.ts` を回すと、目録を書き直す(手で編集しない)。**旗を付けた回は書いたあとで必ず失敗する**(旗だけでは緑にならない。旗を外して回し直して緑を確かめる)。`CI` が設定されていれば旗を拒む。
 */

import { createHash } from 'node:crypto';

/** 目録(件数と、パス順に並べた file → sha256)。 */
export interface GeneratedManifest {
  readonly count: number;
  readonly files: Readonly<Record<string, string>>;
}

/**
 * 生成した file の内容から目録を作る(パスの並びは辞書順で固定する)。
 *
 * @param files 相対パス → 内容
 */
export function manifestOf(files: ReadonlyMap<string, string>): GeneratedManifest {
  const sorted = [...files.keys()].sort();
  const entries = sorted.map((file) => [file, createHash('sha256').update(files.get(file) ?? '').digest('hex')] as const);
  return { count: entries.length, files: Object.fromEntries(entries) };
}

/**
 * 目録の書き出し(1 行 = 「sha256 の 16 進 2 つの空白 パス」。パス順。末尾に改行 1 つ)。
 * hash を先に置くのは、鍵らしい語(`api` ・`access` など)を含むパスの直後に長い 16 進が並ぶ形が、秘密の走査に誤検知されるため(`sha256sum` の出力と同じ形)。
 */
export function manifestText(manifest: GeneratedManifest): string {
  return Object.entries(manifest.files)
    .map(([file, hash]) => `${hash}  ${file}\n`)
    .join('');
}

/** 目録の読み込み(`manifestText` の逆。件数は行数)。 */
export function parseManifest(text: string): GeneratedManifest {
  const entries = text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const match = /^([0-9a-f]{64}) {2}(.+)$/u.exec(line);
      if (match === null) throw new Error(`目録の行の形が違います: ${line}`);
      return [match[2] ?? '', match[1] ?? ''] as const;
    });
  return { count: entries.length, files: Object.fromEntries(entries) };
}

/** 目録の差(追加・消えた・内容が変わった file の相対パス)。 */
export function manifestDiff(expected: GeneratedManifest, actual: GeneratedManifest): { readonly added: string[]; readonly removed: string[]; readonly changed: string[] } {
  const added = Object.keys(actual.files).filter((file) => !(file in expected.files));
  const removed = Object.keys(expected.files).filter((file) => !(file in actual.files));
  const changed = Object.keys(actual.files).filter((file) => file in expected.files && expected.files[file] !== actual.files[file]);
  return { added, removed, changed };
}
