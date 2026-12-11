---
doc_type: process
scope: backend
# norms: [...]  ← 必須。上位の層(principle か architecture)の文書の id を 1 つ以上書く(frontmatter_policy.md の「process の `norms` は必須」)。
---

<!--
backend/specification 配下の基準文書(仕様の書き方を定める文書)のテンプレート。

適用先: backend/specification 配下の新規文書。
用途区分: 「仕様(specification)に関するプロセス」。

frontmatter はこの 2 キーと norms を持つ(norms は必須で、コメントの行を、従う上位の層の文書の id に書き換える。id の欄は無い)。

手順テンプレート(playbooks/template.md)と違い、**番号付きの手順の節を持たない**。
基準文書は「何が正しい形か」を書く場所であって、順序を書く場所ではない。
順序が要るなら playbooks 側に文書を作る。
-->

# {タイトル}

この基準が何を定めるものかを 1 行で書く(仕様書の書き方・基準・テンプレートに関するものであること)。

## 目的

- このプロセスで何を達成するかを書く。
- architecture/specification と連携する場合はその旨を書く。

## 参照するもの

- [ARCH-SP-BE-0001](../../../../architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md) — 仕様書の配置・構成。**必ず挙げる。**
- その他、正とする文書を続けて並べる。

ARCH-SP-BE-0001 を毎回挙げるのは、**配置の正が 30 側にあることを書き手に思い出させるため**である。ここで配置を書き直しそうになったら、それは 30 に足すべき変更である。

## ルール・基準

**すべきこと**と**してはいけないこと**の 2 ラベルで、断定形で書く。

- **すべきこと**: {守るべき形}。理由も添える。
- **してはいけないこと**: {禁じる形}。例えば `layers`(層ごとの実装のきまり)は実装の話なので specification 側には置かない。

---

## 関連ドキュメント

- 参照した文書へのリンクを並べる。
