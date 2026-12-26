---
doc_type: meta
scope: repository
norms: [PRIN-0011, PRIN-0013]
---

# 元ネタ(intake)ポリシー — 決まりになる前の元ネタの置き方と状態

owner の言葉や原則の下書きなど、まだ決まりになっていない**元ネタ**の置き方を定める。元ネタは規範ではない。決まりにするには、仕分けを経て、`docs/rules/` の正しい層の文書として書き直す(仕分けの手順は、台帳の事態「ルール文書の作成と評価を繰り返す」の行の playbook の、元ネタを受ける段と仕分ける段)。

## 置き場

- `docs/intake/YYYY-MM-DD-<slug>.md`(直下に 1 件 1 file。日付は件を受けた日、slug は小文字の英数字とハイフン。folder を掘らない)。`docs/rules/` の**外**で、階層の外であることを置き場で表す([placement_policy.md](./placement_policy.md))。
- doc_type は `intake`([doc_types.md](./doc_types.md))。`id` は持たない。ひな形は `docs/intake/template.md`。

## 本文

- 元の言葉(原文)を校訂した文を書く。誤字と音声入力の乱れを直し、箇条書きなどに体裁を整える。内容は極力残し、主張を足さず、削らない(言いよどみや、言い直しの繰り返しを落とすことは、削ることに数えない)。
- 出どころの別を示す区切りの見出し(例: 下書きと、それに対する owner の発言)は足してよい。説明の文は本文に足さず、`source` に書く。公開の語の走査に当たった語は置き換え、置き換えたことを `source` に書く。
- 原文は、この repository の外に owner の側で保つ。件は日付と slug だけで原文を指し、原文の置き場を書かない。校訂したことと、原文を repository の外に置いたことを `source` に書く。
- 原文を、公開の PR・Issue・review の依頼に貼らない。reviewer の答えにも引用しない(違いは、校訂文の箇所と、何が違うかで書く)。
- 「置く」は、件が `dev` に merge されることである。置いたあとは、校訂文を書き換えない。間違いに気づいたら、新しい件を足して `merged_into` で束ねる。消さない(要らなくなった件は `撤回` にする)。

## 置く前の review

語の走査とは別に、次の 2 つを review に通す。通した日を `meaning_review` に書く。review を頼む段取りは、playbook の、元ネタを受ける段が持つ。

1. **校訂文と原文の意味が合っているか。** 原文を手元で読める reviewer が見る。校訂の誤り(意味のずれ)は、merge の前に直し、直した本文で review をやり直す。
2. **既存の決まりや、ほかの件と矛盾しないか。** 疑問か矛盾があれば、置かずに owner に戻す。owner が意図した変更だと答えた矛盾は、そのことを `source` に書いて置く。決まりの直しは、仕分ける段(`triage`)で行う。

## frontmatter

| key | 必須 | 意味 |
|---|---|---|
| `doc_type` | 必須 | `intake` |
| `scope` | 必須 | `common` |
| `date` | 必須 | 受けた日(file 名の日付と同じ) |
| `source` | 必須 | 出どころ(だれの、いつの言葉か)と、校訂したこと、原文を repository の外に置いたこと。語を置き換えたときと、owner が意図した変更だと答えた矛盾があるときは、それも |
| `meaning_review` | 必須 | 「置く前の review」に通した日(`date` と同じかそれ以後) |
| `body_sha256` | 必須 | 本文(frontmatter を閉じる `---` の行のあとの全部)の sha256 |
| `state` | 必須 | `未対応` / `対応済み` / `撤回` / `統合` のどれか |
| `went_to` | `対応済み`だけ | 行き先の文書の path の一覧。`docs/rules/` の下の、実在する file |
| `verified_by` | `対応済み`だけ | 行き先が元ネタに適合していることを確かめる検査か review の観点の一覧。検査は `tests/` か `tools/` の下の実在する file、観点は `docs/rules/` の下の file の `<path>#<見出し>`(その file にその見出しがある)。見出しにはカンマを含めてよい。 |
| `reason` | `撤回`だけ | 撤回の理由(1 行) |
| `merged_into` | `統合`だけ | 束ねた先の件の file 名(`docs/intake/` にあり、それ自身は `統合` でないもの) |

- 一覧は 1 行の `[a, b]` の形で書く。`verified_by` では、カンマと 1 文字以上の空白の直後に `docs/`・`tests/`・`tools/` のいずれかが続く場合だけ項目を区切る。path は repository の根からの正規の形で書く(`.` や空の要素を含めない)。ほかの state に、その state の欄でない key を書かない。
- `対応済み`は「文書に入った」では終わらない。入った先が元ネタに適合し続けることを確かめるもの(`verified_by`)を名指して初めて終わる。名指すものが無ければ `未対応` のままにする。
- `統合` は件どうしだけである。既存の原則と重なる件は、その原則を `went_to` に書いて `対応済み` にするか、理由を書いて `撤回` にする。この repository の文書にしない件(製品に固有のもの)は、理由を書いて `撤回` にする。

## 規範ではない

- `docs/rules/` の文書と `AGENTS.md` は、`docs/intake/` の件(`README.md` と `template.md` を除く)を、`norms` / `decisions` / `definitions` でも `read_first` でも本文のリンクでも、件の名前を本文に書くことでも、名指さない。
- 元ネタを読む手順と、毎日の振り返り(未対応の件数と古さ)は、件ではなく `docs/intake/README.md` を指す。

## 検証方法

document の test `tests/rule-hierarchy/intake.test.mjs` が、置き場・形・日付・状態と欄の整合・行き先と検査の実在と見出し・本文の hash と base との一致・件が消えていないこと・名指しの禁止・走査の対象を見る。校訂の形にする前に置いた 6 件の差し替えだけは、本文が base と違うことを 1 回だけ許す(test が、件ごとに前と後の本文の hash を持つ)。内容の意味と、原文との一致と、矛盾は、置く前の review と、仕分けの PR の review が見る(機械では見ない。[known-gaps.md](../../../known-gaps.md) の 101)。

## 関連ドキュメント

- [placement_policy.md](./placement_policy.md) — 置き場
- [doc_types.md](./doc_types.md) — `intake` の定義
- [frontmatter_policy.md](./frontmatter_policy.md) — 必須の項目
