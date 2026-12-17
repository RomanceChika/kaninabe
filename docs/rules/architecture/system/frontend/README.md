---
doc_type: directory_guide
id: DG-FE-0003
norms: [ARCH-BE-0001]
scope: frontend
---

# architecture/system/frontend — UI 側のコード構造

この階層が担当するのは、UI 側(`app/src/components` と `app/src/app` の画面・client 境界)の構造と、v3 の UI に関わる module の置き場である。

## 配下の文書

| 文書 | 何を定めるか |
|---|---|
| [ARCH-FE-0001](./ARCH-FE-0001-frontend-structure.md) | `src/app` と `src/components` の内側の置き場、画面の関数と `page.tsx` の分担、client 境界、部品の置き場の 3 段、画面仕様からファイルへの対応、v3.0 と v3.1 の置き場 |

**層の文書は立てない。** `app/` は単一パッケージで、UI も同じ依存グラフの中にあるため、層構成と依存方向は [ARCH-BE-0001](../backend/ARCH-BE-0001-app-layer-structure.md) と [ARCH-BE-0013](../backend/ARCH-BE-0013-server-action-structure.md) が全体を扱う。1 つの依存グラフに正典を 2 枚持たせないための線引きである。ARCH-FE-0001 はその内側の構造を定める。

## 隣の文書(ここではなく別の文書が正)

| 話題 | 正 |
|---|---|
| 細かい名前・置き場・画面の関数の形 | [frontend-file-layout.md](../../../process/frontend/system/standards/conventions/frontend-file-layout.md) |
| 画面を 1 枚足す手順 | [add-screen.md](../../../process/frontend/system/playbooks/add-screen.md) |
| 画面テストの方式 | [screen-test.md](../../../process/frontend/system/standards/conventions/screen-test.md) |
| 画面仕様の書き方 | [screen-spec-writing.md](../../../process/frontend/specification/standards/screen-spec-writing.md) |
| スタイル(デザイントークンと部品) | [styling.md](../../../process/frontend/system/standards/conventions/styling.md) |

仕様書側の構成は [specification/frontend/](../../specification/frontend/README.md) を参照。
