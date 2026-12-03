/**
 * **製品の ESLint が、生成物の表のとおりに配線されているか**を、実効の設定から見る(F20)。
 *
 * 製品の `eslint.config.mjs` は、生成物の表(`sdk-homes.json` / `lint-exceptions.json` / `framework-structure.json`)を手で読んで配線する。
 * 配線を外す・古い表を渡すと、型は通り lint も黙って緑のまま、検査だけが緩む。そこで、設定のコードではなく**ESLint が実際に解いた設定**
 * (`calculateConfigForFile`)を、表の行ごとに代表のファイルで引いて、表が言うとおりになっているかを突き合わせる。
 * 製品が生成する見張りテスト(`lint-wiring.unit.test.ts`)が呼ぶ。このファイルにアプリの語彙は 1 語も無い。
 *
 * 見るもの(代表のファイルを `calculateConfigForFile` で引く。**引く先は、宣言した置き場だけでなく層のフォルダ全部**):
 *   1. 層の境界: 層のフォルダ(`framework-structure.json` の `layers` が宣言する層ごとに `src/{層}/wiring-probe.ts`)と SDK の置き場・クライアント UI の
 *      ファイルで、`boundaries/dependencies` が効き、`checkAllOrigins: true`・既定 `disallow`・ポリシーが `boundarySetup(sdk-homes.json).options.policies` と
 *      **完全に一致**(足し引きしない。許可を 1 つ足しても外しても赤)。SDK の置き場の分類(`boundaries/files`)が載っている
 *   2. 外へ送る口: `layer/outbound-primitive-home` のオプションが `outbound` の表と同じ・各置き場の下(直下の代表と、下にある SDK の置き場・クライアント UI のファイルの代表のどれでも)で `layer/no-external-network` が止まり、
 *      `outbound.homes` の外(層のフォルダ全部・SDK の置き場・クライアント UI のファイルの代表のどれでも)では効いている(生成した表では SDK の置き場は全部 `outbound.homes` の中にあるので、効くのは主にクライアント UI のファイル。手で組んだ表・将来の分離にも備えて全部の代表で見る)
 *   3. 免除: `lint-exceptions.json` の行(ファイル × 規則)が実効の設定で off
 *   4. 構造: `layer/operation-naming` が操作の本体の置き場で効いている(`layer` プラグインが載っている)
 *   5. 引けないファイル(`ignores` や設定の当たらない代表)は赤にする
 *
 * 見ないもの: `layer/operation-naming` が受け取る構造の中身(`createLayerPlugin(frameworkStructure)` の閉包)は実効の設定に出ないので、載っていることと
 * 効いていることだけを見る(表の取り違えは、その規則自身のテストが見る)。代表のファイルの外(層のフォルダの下のさらに深い置き場・`generated` や
 * `__tests__` の下)だけを狙った緩めは見えない。置き場の表の外へ出た SDK の import が実際に落ちるかは、各規則のテストが見る。
 */

import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { boundarySetup } from "./boundary-setup.mjs";

/** 規則の重さが「効いている」か(`off` / `0` でない)。 */
function isOn(entry) {
  const level = Array.isArray(entry) ? entry[0] : entry;
  return level !== undefined && level !== "off" && level !== 0;
}

/** 外へ送ってよい置き場の下で、外へ送る口の規則が効いているときの文。 */
const INSIDE_ON = "layer/no-external-network が置き場の下でも効いている(outbound.homes の免除が配線されていない)";

/** 規則のオプション(重さの後ろの 1 つ目)。 */
function optionOf(entry) {
  return Array.isArray(entry) ? entry[1] : undefined;
}

/**
 * 実効の設定を表ごとに突き合わせて、食い違いを文で返す(空 = 配線は表のとおり)。
 *
 * @param {{ eslint: { calculateConfigForFile(file: string): Promise<any> }, root: string, sdkHomes: any, lintExceptions: Record<string, Record<string, string>>, frameworkStructure: { layers?: readonly { name: string }[], baseDirs?: readonly { root: string, path: string }[] } }} input - ESLint(製品の設定を読んだもの)・製品の根(絶対パス)・生成物 3 つの中身
 * @returns {Promise<string[]>} 食い違い
 */
export async function lintWiringProblems(input) {
  const { eslint, root, sdkHomes, lintExceptions, frameworkStructure } = input;
  const expected = boundarySetup(sdkHomes);
  const problems = [];
  const configOf = async (rel) => {
    const config = await eslint.calculateConfigForFile(path.join(root, rel));
    if (config === undefined) problems.push(`${rel}: ESLint の設定が解けない(無視されているか、どの設定にも当たらない)`);
    return config;
  };

  const outbound = sdkHomes.outbound;
  const outboundHomes = outbound?.homes ?? [];
  const layerProbes = (frameworkStructure.layers ?? []).map((layer) => ({ rel: `src/${layer.name}/wiring-probe.ts`, categories: [], label: `src/${layer.name}` }));
  if (layerProbes.length === 0) problems.push("framework-structure.json に layers が無い(層のフォルダを引けない。生成物をそのまま渡す)");
  const homeProbes = [
    ...sdkHomes.homes.map((home) => ({ rel: `${home.dir}/wiring-probe.ts`, categories: [{ category: `sdk-home:${home.owner}`, pattern: `${home.dir}/**` }], label: `${home.dir}(${home.owner})` })),
    ...sdkHomes.clientUi.map((row) => ({ rel: row.file, categories: [{ category: `sdk-client-ui:${row.file}`, pattern: row.file }], label: `${row.file}(${row.owner})` })),
  ];
  const judged = new Set();
  for (const probe of [...layerProbes, ...homeProbes]) {
    const config = await configOf(probe.rel);
    if (config === undefined) continue;
    const dependencies = config.rules?.["boundaries/dependencies"];
    const options = optionOf(dependencies);
    if (!isOn(dependencies) || options === undefined) {
      problems.push(`${probe.label}: boundaries/dependencies が効いていない(boundarySetup(sdk-homes.json).options を渡す)`);
    } else {
      if (options.checkAllOrigins !== true) problems.push(`${probe.label}: boundaries/dependencies の checkAllOrigins が true でない(コピーで入れた仕組みが検査から外れる)`);
      if (options.default !== "disallow") problems.push(`${probe.label}: boundaries/dependencies の default が disallow でない`);
      if (!isDeepStrictEqual(options.policies, expected.options.policies)) {
        problems.push(`${probe.label}: boundaries/dependencies のポリシーが boundarySetup(sdk-homes.json).options.policies と違う(足し引きしない)`);
      }
    }
    const files = config.settings?.["boundaries/files"] ?? [];
    for (const category of probe.categories) {
      if (!files.some((have) => isDeepStrictEqual(have, category))) problems.push(`${probe.label}: boundaries/files に分類 ${category.category} が無い(boundarySetup(...).files を足す)`);
    }
    const underHome = outboundHomes.some((home) => probe.rel.startsWith(`${home}/`));
    judged.add(probe.rel);
    const networkOn = isOn(config.rules?.["layer/no-external-network"]);
    if (!underHome && !networkOn) problems.push(`${probe.label}: layer/no-external-network が効いていない(外へ送る口は置き場の下だけで免除する)`);
    if (underHome && networkOn) problems.push(`${probe.label}: ${INSIDE_ON}`);
  }

  if (outbound !== undefined) {
    const outside = await configOf("src/domain/wiring-probe.ts");
    const have = optionOf(outside?.rules?.["layer/outbound-primitive-home"]);
    if (!isOn(outside?.rules?.["layer/outbound-primitive-home"]) || !isDeepStrictEqual(have, { primitives: outbound.primitives, homes: outbound.homes })) {
      problems.push("layer/outbound-primitive-home のオプションが sdk-homes.json の outbound と違う(表をそのまま渡す)");
    }
    for (const home of outbound.homes) {
      if (judged.has(`${home}/wiring-probe.ts`)) continue;
      const config = await configOf(`${home}/wiring-probe.ts`);
      if (config !== undefined && isOn(config.rules?.["layer/no-external-network"])) problems.push(`${home}: ${INSIDE_ON}`);
    }
  }

  for (const [file, rules] of Object.entries(lintExceptions)) {
    if (file.startsWith("$")) continue;
    const config = await configOf(file);
    if (config === undefined) continue;
    for (const rule of Object.keys(rules)) {
      if (isOn(config.rules?.[rule])) problems.push(`${file}: 免除した規則 ${rule} が効いている(lint-exceptions.json が配線されていない)`);
    }
  }

  const operationDir = (frameworkStructure.baseDirs ?? []).find((dir) => dir.path === "src/operation" || dir.path.endsWith("/operation"));
  const operationProbe = `${operationDir?.path ?? "src/operation"}/wiring-probe/wiring-probe.ts`;
  const structured = await configOf(operationProbe);
  if (structured !== undefined && !isOn(structured.rules?.["layer/operation-naming"])) {
    problems.push("layer/operation-naming が効いていない(createLayerPlugin(framework-structure.json) を plugins に載せ、規則を有効にする)");
  }
  return problems;
}
