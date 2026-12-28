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
| [ai-tool-config.md](./ai-tool-config.md) | AI tool の設定と、自動で動く file の review。対象の path の list、読む観点、記録の欄、関門 |
| [brief-writing.md](./brief-writing.md) | brief に書けるもの、足りている時、review で言えること |
| [plan-writing.md](./plan-writing.md) | plan に書けるもの、調べる時に確かめること |
| [feedback-loop.md](./feedback-loop.md) | unit ごとの振り返り(測るもの、目標、次の unit に反映すること)と、毎日の Codex CLI の版と使用記録の確認、元ネタ(`docs/intake`)の未対応の確認 |
| [module-structure.md](./module-structure.md) | module と unit の名前、表の行、file の分け方 |
| [push-and-merge.md](./push-and-merge.md) | commit・push の関門と、PR の review と merge の条件。この repository の作業だけ |
| [review-viewpoints.md](./review-viewpoints.md) | 変更の種類から、review で照らす規範を引く表 |
| [security-viewpoints.md](./security-viewpoints.md) | セキュリティの観点の一覧と、権限・SQL・RLS を見るときの指し先と、security の test の網羅の確かめ方 |
| [team-organisation.md](./team-organisation.md) | チーム編成(組織図)。役と責務と受け渡し、独立、並行の上限。model・service の名前は書かない |
| [test-structure.md](./test-structure.md) | 仕組み自身の test の置き場と、段ごとに確かめること |
| [test-layers.md](./test-layers.md) | 全 path を「test を書く層」か「書かない層」に割り当てる表と、書かない層に置けないもの |
| [work-item-forms.md](./work-item-forms.md) | PBI の brief と PR 本文の形 |
| [template.md](./template.md) | この階層で新規文書を作るときの見出し構成。4 節すべてが必須 |

## ここに置かないもの

- 仕様の書き方の standard は [../specification/standards/](../specification/standards/README.md) に置く。
- tool の standard は [../tooling/standards/](../tooling/standards/README.md) に置く。
- backend か frontend に閉じる standard は、それぞれの scope の箱に置く。
