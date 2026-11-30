---
doc_type: surface_spec
scope: backend
id: surface # 固定(1 プロジェクト 1 枚)

# 公開スキーマの土台(スキーマ・呼び出し主体を解決する関数 2 本・権限)。
# 公開スキーマに関数・ビューを作る生成 migration が 1 本でもあれば、次の 2 つのどちらかを**ちょうど 1 つ**書く(T12。書かずに済ませる道は無い)。
#
# (a) 土台を生成する: 書き出し先を宣言する。連番は「公開スキーマに関数・ビューを作るどの生成 migration よりも前」にする。
#     名前の公開スキーマは後段の設定(exposedSchema)から導く(Supabase なら api)。
surface_base_migration: 20260911000000_api_base.sql
#
# (b) 土台を手書きの migration が持つ(歴史のあるリポジトリ。適用済みで、生成の土台より前の連番がもう取れない):
#     (a) の行を消して、次の宣言を書く。migrations は土台を成す手書きの migration のファイル名のリスト(1 本でも、複数に分けても書ける。
#     適用済みの migration は書き換えられないので、後から足りない関数を新しい migration で足したなら、それも並べる)。
#     T12 は、各ファイルが migration の置き場に実在すること・生成 migration の名前でないこと・連番が(スキーマはどの生成 migration よりも前・土台の関数は作成時にそれを要る生成 migration より前=ポリシーは session_alive・隠し列のビューは is_end_user)であること・
#     本文(最上位の文だけ)の和集合が公開スキーマ(create schema)と土台の関数(actor_id / is_end_user / session_alive を
#     スキーマ修飾した create function で)を作ること・どのファイルもそのどれかを作ることを見る。
# hand_written_base:
#   migrations:
#     - 20260901000000_api_schema.sql
#   reason: 適用済みの DB が既にあり、生成の土台より前の連番がもう取れない

# 生成物にできず手書きのまま残すビュー。宣言できるのは internal: true の data_table だけである
# (列の正が仕様のどこにも無い表)。ドメイン仕様に現れる表はここへ逃がせない(T12)。
hand_written_views:
  - table: jobs
    reason: 内部テーブルで列の正が仕様に無い(面に出すのは特権の接続が直に読む経路のためだけ)
---

# SQL の公開面 `surface`(テンプレート)

<!-- このファイルは surface_spec のテンプレート。新しいアプリを起こすときに docs/specs/backend/surface.md
     へ写して埋める。verify / generate の対象からは template.* として外れる。 -->

## 書くもの・書かないもの

| ここに書く | ここに書かない(正は別にある) |
|---|---|
| 土台の書き出し先(`surface_base_migration`)か、手書きの土台の宣言(`hand_written_base`) | ビューの一覧・列・並び(entity_spec の `fields`) |
| 生成物にできないビュー(`hand_written_views`) | 隠し列とその条件(access_spec の `fields_hidden` / `reads`) |
| | ビューの書き出し先(表ごとの data_table の `surface_migration`) |

## `surface` に出るビュー

<!-- AUTO-GENERATED:surface-views -->
<!-- /AUTO-GENERATED:surface-views -->
