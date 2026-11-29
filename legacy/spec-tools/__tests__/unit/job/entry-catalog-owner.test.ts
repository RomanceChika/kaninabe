/**
 * 口の宣言の出どころ → カタログの持ち主(`catalogOwnerOfOrigin`)の全数。
 *
 * 表は `Record<EntryOrigin, …>` なので、出どころを足すと型検査が落ち、足し忘れた表のままでは次の全数の test も落ちる。
 * 手書きの口の持ち主はこの写像で決まるので、閉世界の test が別のカタログの口を許さないことの土台である。
 */

import { describe, expect, it } from 'vitest';
import { catalogOwnerOfOrigin, ENTRY_ORIGINS, type EntryOrigin } from '../../../lib/job/entry-declarations.js';
import type { ScopeOwner } from '../../../lib/kernel/scope-owner.js';
import { AUTH_FLOW_ID } from '../../../lib/model/auth/parse-auth.js';
import { EXTERNAL_CATALOG_ID } from '../../../lib/model/external/parse-external.js';
import { JOB_CATALOG_ID } from '../../../lib/model/job/parse-jobs.js';

const EXPECTED: Readonly<Record<EntryOrigin, ScopeOwner>> = {
  job: { kind: 'catalog', id: JOB_CATALOG_ID },
  inbound: { kind: 'catalog', id: EXTERNAL_CATALOG_ID },
  external_endpoint: { kind: 'catalog', id: EXTERNAL_CATALOG_ID },
  auth_callback: { kind: 'catalog', id: AUTH_FLOW_ID },
  auth_start: { kind: 'catalog', id: AUTH_FLOW_ID },
  auth_logout: { kind: 'catalog', id: AUTH_FLOW_ID },
};

describe('catalogOwnerOfOrigin', () => {
  it.each(ENTRY_ORIGINS)('出どころ %s のカタログ', (origin) => {
    expect(catalogOwnerOfOrigin(origin)).toEqual(EXPECTED[origin]);
  });

  it('表は出どころの全数と同じ(足した出どころの行を忘れない)', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...ENTRY_ORIGINS].sort());
  });
});
