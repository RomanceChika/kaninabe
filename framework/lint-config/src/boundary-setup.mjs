/**
 * 製品の層の境界(`boundaries/dependencies`)の**設定の入口**。表を渡さないと設定が手に入らない形にする(F20)。
 *
 * 外部の SDK の置き場は製品の生成物 `sdk-homes.json` の表が決める。この表を配線し忘れると、置き場から SDK を値で引く正しい import が
 * 既定の `disallow` で落ちる —— しかも最初の SDK の import が現れた日まで気づけない。そこで、境界の設定の本体(`default` / `checkAllOrigins` /
 * 基盤のポリシー)を**定数として配らず**、生成物の表を受けて組む関数だけを配る。表が無い製品でも、空の表(`{ homes: [], clientUi: [] }`)を
 * 渡す —— 配線が初日から済み、後で SDK を足したときに生成の再実行だけで効く。
 *
 * `checkAllOrigins: true` が要点である: 外すと、コピーで入れた仕組み(外部モジュールとして解決される)は検査の対象に入らない。
 * 製品が自分で組むと落とせてしまうので、ここで 1 か所に固定する。
 */

import { BOUNDARY_POLICIES, NODE_MODULES_WALK_POLICY } from "./policies-boundaries.mjs";
import { sdkHomeBoundaries } from "./policies-sdk-homes.mjs";

/**
 * 表が生成物の形か(欠けた表・形の違う表は投げる。「無い」を空の表と取り違えない)。
 *
 * @param {unknown} table - 生成物 `sdk-homes.json` の中身
 */
function assertTable(table) {
  const shaped = typeof table === "object" && table !== null && Array.isArray(table.homes) && Array.isArray(table.clientUi);
  if (!shaped) {
    throw new TypeError(
      "boundarySetup には、生成物 sdk-homes.json の中身({ homes, clientUi, … })を渡す。SDK の置き場が無い製品でも、生成された空の表を渡す(読み込めない・形が違う表は黙って空にしない)。",
    );
  }
}

/**
 * 層の境界の設定を組む。製品の `eslint.config.mjs` が `boundaries/files` と `boundaries/dependencies` に渡す。
 *
 * @param {{ homes: readonly { owner: string, dir: string, packages: readonly string[] }[], clientUi: readonly { owner: string, file: string, packages: readonly string[] }[] }} sdkHomes - 生成物 `sdk-homes.json` の中身(空の表でもよい。省略は不可)
 * @returns {{ files: { category: string, pattern: string }[], options: { default: "disallow", checkAllOrigins: true, policies: object[] } }} `files` は `boundaries/files` に足す分類、`options` は `boundaries/dependencies` のオプション
 */
export function boundarySetup(sdkHomes) {
  assertTable(sdkHomes);
  const sdk = sdkHomeBoundaries(sdkHomes);
  return {
    files: sdk.categories,
    options: Object.freeze({
      default: "disallow",
      checkAllOrigins: true,
      // `NODE_MODULES_WALK_POLICY` は最後(最後に当たったものが勝つ。SDK の置き場のポリシーより後ろ)。
      policies: [...BOUNDARY_POLICIES, ...sdk.policies, NODE_MODULES_WALK_POLICY],
    }),
  };
}
