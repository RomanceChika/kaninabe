---
doc_type: directory_guide
id: DG-0043
norms: [PRIN-0012, PRIN-0006, PRIN-0007]
scope: common
---

# process/common/standards — scope に閉じない作業の standard

scope に閉じない作業(計画・実装・review・merge)の standard を置く。ここに置くのは「何が正しいか」であって、手順ではない。手順は [../playbooks/](../playbooks/README.md) にあり、どの手順に従うかは [台帳](../playbook-ledger.md) から引く。

## 配下の文書

| 文書 | 内容 |
|---|---|
| [brief-writing.md](./brief-writing.md) | brief(1 つの unit の変更の指示)の書き方。目的、項目、確定の条件 |
| [feedback-loop.md](./feedback-loop.md) | unit ごとの振り返り。測るもの、目標、次の unit に反映すること |
| [push-and-merge.md](./push-and-merge.md) | commit・push の関門と、PR の review と merge の条件。この repository の作業だけ |
| [template.md](./template.md) | この階層で新規文書を作るときの見出し構成。4 節すべてが必須 |

## ここに置かないもの

- 仕様の書き方の standard は [../specification/standards/](../specification/standards/README.md) に置く。
- tool の standard は [../tooling/standards/](../tooling/standards/README.md) に置く。
- backend か frontend に閉じる standard は、それぞれの scope の箱に置く。
