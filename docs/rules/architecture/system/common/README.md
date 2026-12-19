---
doc_type: directory_guide
id: DG-0007
norms: []
scope: common
---

# architecture/system/common — リポジトリ全体の構成

この階層が担当するのは、**スコープに閉じないコードレベルのアーキテクチャ**である。具体的にはリポジトリ全体の構成と、実行基盤の役割分担、仕組み自身の出典の体系がここに入る。

`backend` にも `frontend` にも寄せられない「どこで何が動くか」を 1 か所に集める場所である。

---

## 配下の文書

| ID | 文書 | 内容 |
|---|---|---|
| ARCH-0001 | [ARCH-0001-compute-placement.md](./ARCH-0001-compute-placement.md) | 計算基盤の配置ポリシー。処理の種類から実行場所が一意に決まる配置決定表、Vercel・Cloudflare・Supabase の責務分担、既定を外れる場合の昇格条件、ホスティング制約への対処 |
| ARCH-0002 | [ARCH-0002-sources-of-the-framework.md](./ARCH-0002-sources-of-the-framework.md) | 仕組み自身の出典の体系。出典の 5 種類(ルール文書・module の interface・tool の interface・data の表・test)と、その置き場、作ったものと突き合わせるもの |
| ARCH-0003 | [ARCH-0003-kaninabe-repository-structure.md](./ARCH-0003-kaninabe-repository-structure.md) | kaninabe 自身の repository の構成。木の分け方、責務の置き場、依存方向と公開する入口 |
| ARCH-0004 | [ARCH-0004-git-boundary.md](./ARCH-0004-git-boundary.md) | tools の判定と git の入出力の境界。判定を純粋関数に分ける設計と、テストの単位を定める。`arch check` が検査するのは、プロセスを起動する file の宣言と `child_process` の直接参照だけである |

`ARCH-xxxx` を足したらこの表に行を足す。

### 落としてはいけない考え方

- **処理の種類から実行場所が一意に決まる。** 配置は設計者の好みで決めるものではなく、決定表を引くものである。決定性が無いと、同じ種類の処理が人によって別の基盤に散る。
- **既定を外れるには昇格条件を満たす。** 「昇格条件」(既定を外れるために満たすべき明示条件)はこのリポジトリ全体で使う語彙であり、ARCH-BE-0015 や ADR-0007 にも同じ形で現れる。

---

## 関連

| 知りたいこと | 見る場所 |
|---|---|
| 層構成・依存方向 | [system/backend/](../backend/README.md)(ARCH-BE-0001。`app/` パッケージ全体を扱うので backend 側に置いてある) |
| なぜその配置に決めたか | [ADR-0007](../../../decisions/common/ADR-0007-vercel-centralized-compute.md)(計算を Vercel に一元化する) |
| テンプレート | [architecture/template.md](../../template.md)(構成の概要用) |

**「どこで実行するか(配置ポリシー)」と「なぜそう決めたか(ADR)」は分けて書く。** 配置は現在の事実であり、決定は時点の記録である。同じ文書に混ぜると、方針が変わったときにどちらを直すのか判定できなくなる。
