---
doc_type: directory_guide
id: DG-0030
norms: []
scope: common
---

# architecture/tooling/common — スコープ横断のツール設計

この階層が担当するのは、スコープをまたぐツールコード(`legacy/spec-tools` など)の**設計方針**である。ツールをどう分割し、どちらの向きに依存させ、どこをエントリポイントにするか —— それを定めるのがここの役目である。

## 一覧

| 文書 | 内容 |
|---|---|
| [ARCH-0004](./ARCH-0004-tools-structure.md) | 検査の仕組みの構造。検査の登録、program の分担と依存、検査を起動する段 |

ツール系の文書の ID は、`common` の `architecture` と同じ `ARCH-xxxx` の連番を使う([id_policy.md](../../../meta/standards/id_policy.md))。検証器(M2)は `ARCH-CM-` の接頭辞を受け付けないので、使わない。かつて予約した `ARCH-CM-0001` は、使わないまま廃した。

---

## 関連

| 知りたいこと | 見る場所 |
|---|---|
| ツールコードのアーキテクチャの入口 | [architecture/tooling/](../README.md) |
| `legacy/spec-tools` の実装規約(書き方の正) | [scripts-code-quality.md](../../../process/common/tooling/standards/scripts-code-quality.md) |

ここでも「**設計方針は architecture、実装規約は process**」という 2 軸の分担が効いている。ツールをどう組み立てるかは構造の問題であり、コードをどう書くかは手順の問題である。
