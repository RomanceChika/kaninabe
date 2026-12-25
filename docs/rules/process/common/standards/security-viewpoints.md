---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, ARCH-SP-BE-0001]
decisions: [ADR-0022]
---

# セキュリティの観点

security を見る review で、変更ごとに確かめる観点の一覧と、権限・SQL・RLS を見るときの指し先を定める規約。

## 目的・スコープ

- **目的:** 読むだけの review は、検査と同じ書き方で書かれた誤りを見落とす。観点を一般の形で持ち、その観点ごとに差分を読んで確かめ、確かめていない所を書くことで、見落としを減らす。観点が無いと、review のたびに見る範囲が揺れる。
- **スコープ:** security を見る review(普通の review の中で見るとき)。観点の一覧、権限・SQL・RLS を見るときの指し先、足りない観点の候補の置き場を定める。対象外: 個別の指摘とその答え(観点に具体的な穴の名前を書かない)、SQL まわりの決まりと値の読み方の中身(design book が持つ)、変更の種類から規範を引く表([review-viewpoints.md](./review-viewpoints.md) が持つ)。

## ルール

きつめに見る PR(きつめの PR)とは、PR の差分に、base の側の表 `tools/gate/security-paths.tsv` に当たる path が 1 つ以上ある PR である。表の 1 行は path の glob と理由で、行の形と path の当たり方は [ai-tool-config.md](./ai-tool-config.md) の「list」と同じである。どの path がきつめかは表が正で、手順の文は表を名指し、glob を写さない。`gate judge` が、差分の path だけからこれを決め、当たった path と理由を出力に出す(PR の本文や brief の申告は見ない)。出力は判定の結果を変えず、この表のことで `gate judge` が止まるのは、表が読めないときだけである。きつめの PR に何を要求するかは、まだ gate に入っていない([known gap](../../../../known-gaps/attack-record-not-required-yet.md))。

### 観点の一覧

変更を読むとき、各観点について「この変更でそれが起こりうるか」を確かめる。差分を読んで確かめ、確かめていない所は、確かめていないと書く。

1. **値の出自の取り違え。** 出自の違う値(実行者、対象、入力、定数)が、同じ型・同じ書き方で混ざる所。名前の解決が、別のものを指さないか。
2. **比較と変換。** 型や表現の違う値の比較、暗黙の変換、順序、丸め。比較の結果で、見える・許可される集合が変わらないか。
3. **宣言と生成物の対応。** 仕様の宣言が生成物に全部出ているか。黙って落ちる宣言、受け付けて無視する宣言、検査をすり抜ける宣言。
4. **確定の前後。** 検査を通ったあと、使われるまでに書き換えられる値。検査した時と使う時のずれ。
5. **入力が名前や構文として読まれる。** 識別子や文字列の埋め込み、引用、区切り。
6. **失敗の側。** 取得の失敗、例外、null、空が、許可として扱われないか。失敗が成功と見分けられるか。
7. **権限の境目。** 許可の判定の位置、役の取り方と順序、対象を絞る条件の抜け。
8. **秘密と公開。** 値がログ、エラーの文、生成物に出ないか。
9. **同時実行と順序。** 検査とロックと書き込みの順。2 つ同時に走ったとき。
10. **本番から届く補助の口。** test 用の export、仮のつなぎ、本番の経路から届く内部の関数。
11. **「できている」の根拠。** 保証を主張する所ごとに、根拠と、試していない範囲。

観点は一般の形で書く。個別の指摘の答え(いま見つかった具体的な穴の名前)は、ここに書かない。書くと、一覧が答えの暗記になり、同じ型の別の穴を探さなくなる。

### 権限・SQL・RLS を見るとき

権限・SQL・RLS に触れる差分は、上の一覧に加えて、次に照らして穴がないかを見る。

- 権限は、該当するアクセス規則と [enforcement-matrix.md](../../backend/system/standards/conventions/enforcement/enforcement-matrix.md) の執行点に照らす。
- 書き込む RPC の行ロックと楽観的並行制御は、[ARCH-SP-BE-0001](../../../architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md) と [server-actions.md](../../backend/system/standards/conventions/server-actions.md) の該当する操作の決まりに照らす。

### design book が持つ決まり

次の 2 つの決まりは design book が持つ。review では、この 2 つを引いて差分を照らす。この文書は、中身を写さない。

- SQL まわりの決まり
- 値の書き方は 1 通りに読める。2 通りに読めるものは error

design book の該当する節は、まだ無い(これから入れる)。それまでは、この 2 つで照らした範囲は無いので、reviewer は試していない範囲に書く([known gap](../../../../known-gaps/security-viewpoints-design-book-section.md))。

### 足りない観点の候補

ASVS 5.0.0 のレベル 2 との対応を取ると、この一覧に無い観点の候補が 12 ある(X1〜X12)。一覧は [known gap](../../../../known-gaps/security-viewpoints-asvs-gaps.md) に載せ、この一覧に観点として足すかどうかは、別の unit が決める。決めるまで、候補は観点ではない。

## 検証方法

- 機械で確かめるもの: この文書の節の構成と相対 link は `node --test tests/rule-hierarchy/*.test.mjs` で確かめる。review-viewpoints.md の行「SQL・権限・RLS」がこの文書を指すことは、`tests/rule-hierarchy/review-viewpoints.test.mjs` で確かめる。
- 機械で確かめないもの: 観点ごとに確かめたか、確かめていない所を書いたかは、review で読む。観点の一覧が実際に穴を出すかを測る検査は、まだ無い([known gap](../../../../known-gaps/security-viewpoints-not-measured.md))。

## 関連ドキュメント

- [review-viewpoints.md](./review-viewpoints.md) — 変更の種類から、照らす規範を引く表
- [brief-writing.md](./brief-writing.md) — brief の形
