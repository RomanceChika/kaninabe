---
id: DG-0044
doc_type: directory_guide
scope: repository
norms: []
---

# intake — 決まりになる前の元ネタ置き場

owner の言葉や原則の下書きなど、まだ決まりになっていない元ネタを置く。`docs/rules/` の階層の外にあり、**規範ではない**。ここの件を、決まりの根拠として引かない。

## 参照するもの

- 件は `YYYY-MM-DD-<slug>.md` の 1 件 1 file。ひな形は [template.md](./template.md)。
- 置き方・状態・frontmatter の決まりは [intake_policy.md](../rules/meta/standards/intake_policy.md) が持つ。この README は案内だけである。
- 件を受ける・決まりに仕分ける手順は、[playbook の台帳](../rules/process/common/playbook-ledger.md)の事態「ルール文書の作成と評価を繰り返す」の行の playbook の段 `receive` と `triage` にある。
- 検査は [tests/rule-hierarchy/intake.test.mjs](../../tests/rule-hierarchy/intake.test.mjs) が持つ。
