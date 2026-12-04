---
doc_type: directory_guide
id: DG-0042
norms: [PRIN-0012, PRIN-0006, PRIN-0007]
decisions: [ADR-0022]
scope: common
---

# process/common/playbooks — scope に閉じない playbook

scope に閉じない作業の playbook(計画・実装・review・merge・pin・release・関門の扱い)を置く。仕様を書く手順は [../specification/playbooks/](../specification/playbooks/README.md) に、backend / frontend に閉じる手順はそれぞれの `playbooks` の箱に置く。

## 入口

どの playbook に従うかは、この一覧ではなく [台帳](../playbook-ledger.md) から引く。台帳がすべての playbook の全数を持つ(この README で写さない)。

## テンプレート

[template.md](./template.md) が playbook の形の正である。playbook の file は frontmatter の構造だけを持ち、本文は題の行だけにする(決まりは [template_policy.md](../../../meta/standards/template_policy.md) の「playbook の形」)。
