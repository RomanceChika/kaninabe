---
doc_type: decision
scope: common
id: ADR-0026
status: accepted
targets: [documentation_structure, development_process, verification]
date: 2026-12-11
norms: [PRIN-0001, PRIN-0004, PRIN-0006, PRIN-0007, PRIN-0008, PRIN-0012, ADR-0002, ADR-0022]
---

# ADR-0026: 仕組み自身にも、product に求める厳しさを求める — 出典に基づいて作ることを原則にする

## Status

accepted (2026-12-11)

---

## Context

### 背景

この仕組みは、product に、仕様を正として実装・test・文書を仕様から導くことを求め、食い違いを検査で止めている。仕組み自身の code については、規約と test を先に書く決まりが既にある([development-flow.md](../../process/common/development-flow.md) の「framework: 規約と test が先、code があと」)。しかし、仕組みの tool・検査・文書の全部に及ぶ原則は無かった。次のことが起きていた。

- 既にある検査が見つからず、同じ検査をもう一度設計した。検査の一覧が無く、あることを知っている者にしか見つけられなかった。
- tool の command の一覧と使い方は、手で書いた文と code に分かれていて、突き合わせる検査が無い。
- 1 つの変更の指示を書いた文書(brief)が、仕様の代わりをしていた。brief は出した時点の指示であり、いまの正しい状態を保つ文書ではないので、review の指摘のたびに書き直すことになった。
- 変更に要る決まりの一部が、リポジトリの外(会話、道具の中の覚え書き、外の file)にあり、それを持つ者にしか変更できなかった。

### 前提条件

- リポジトリの変更の大半は AI の agent が行う。どの agent が行っても同じ結果になることを目指している([ADR-0022](./ADR-0022-written-procedures.md))。
- 文書の階層は、上位の層に下位の層が従う形で既にある([ADR-0002](./ADR-0002-legal-structure-documentation.md))。

---

## Decision

### 決定内容

持ち主が 2026-12-11 に次を決めた。

- product に求めていることを、仕組みの体系の全体に、同じ厳しさで求める。
- 何かを作るときは、出典に基づいて作る。これが本質であり、「どこかから名指されていること」は、出典を失ったものを見つけるための検査として、下の層に置く。
- 静的解析でできることは、静的解析で行う。論理で表しても意味は付いて回るので、意味は自然言語で補い、review が確かめる。これは code でも文書でも同じである。
- リポジトリを変更するために要る情報は、リポジトリの中で完結する。

原則の文は [PRIN-0013](../../principles/common/PRIN-0013-made-from-a-source.md) が持つ。この ADR は、その理由と経緯を持つ。

### 適用範囲

このリポジトリ自身(code・tool・検査・文書)。

---

## Consequences

### Positive（メリット）

- 作ったものの正否を、出典と突き合わせて判定できる。
- 機械で検出できる食い違いを機械が止めるので、review は意味を読むことに集中できる。
- リポジトリを読んだ者が、変更を行える(公開できない情報は、外にあることがリポジトリに書いてある)。

### Negative（デメリット・トレードオフ）

- 作る前に出典を作る手間が増える。小さな tool でも、出典(interface の定義や決まり)が先に要る。
- いまのリポジトリは、この原則を満たしていない箇所を持つ([known-gaps.md](../../../known-gaps.md) に載せる)。満たすまで、原則と現状が食い違う期間がある。

### Neutral（その他の影響）

- どの種類の出典がどこにあり、何が突き合わせるかは、architecture の層の文書が定める。tool の interface の決まりは、process の層の standard が定める。どちらも、この決定のあとの変更で書く。

---

## Alternatives Considered

### Option 1: 「どこかから名指されていること」を原則にする

- **Pros**: 検査にしやすい(名指されていない文書は機械で見つけられる)。
- **Cons**: 名指されていても、出典が無ければ正否を判定できない。手段であって、目的ではない。
- **Why rejected**: 本質は出典に基づいて作ることであり、名指しはそこから導かれる検査だから。

### Option 2: 既にある原則(PRIN-0006・PRIN-0007・PRIN-0008・PRIN-0012)の文を広げる

- **Pros**: 原則の数が増えない。
- **Cons**: 4 本を同時に書き換えることになり、それぞれの id の意味が変わる(breaking change)。静的解析を先にすることと、情報がリポジトリで完結することは、どの 1 本にも収まらない。
- **Why rejected**: 新しい原則 1 本が、4 本を変えずに名指すほうが、変更が小さく、辿りやすいから。

### Option 3: 「リポジトリの中で完結する」を、早い段階で目指す状態として書く

- **Pros**: いまの状態と食い違わない。
- **Cons**: 途中の状態は原則ではない。原則が言い切らなければ、いつ満たしたかを判定できない。
- **Why rejected**: 原則は言い切り、現状は報告として別に書く、と持ち主が決めたから。

---

## Implementation

### Tasks

- [x] 原則 PRIN-0013 を足す(この決定と同じ変更)
- [x] 出典の種類と置き場、それぞれを何が突き合わせるかを定める architecture の層の文書を書く([ARCH-0002](../../architecture/system/common/ARCH-0002-sources-of-the-framework.md))
- [ ] tool の interface の決まりを process の層の standard に書き、tool の一覧を定義から導く
- [ ] 変更を計画する手順と、指示の文書の形を、リポジトリの中に書く

---

## Related Decisions

- **Supersedes**: None
- **Superseded by**: None
- **Related**: [ADR-0002](./ADR-0002-legal-structure-documentation.md)(文書の階層)・[ADR-0022](./ADR-0022-written-procedures.md)(書かれた手順に従う)
- **Blocks**: None
- **Blocked by**: None

---

## References

- [PRIN-0013](../../principles/common/PRIN-0013-made-from-a-source.md)
- [known-gaps.md](../../../known-gaps.md)

---

## Notes

- 原則 PRIN-0013 の「原則」の節の 4 文は、持ち主が文言を確かめた。
