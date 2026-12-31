/**
 * frontend/src/lib/timeline.test.ts
 *
 * Commitment link safety and capability-only access gating: directory/deal
 * destinations are only exposed when the operator is authorized for the
 * corresponding domain.
 */

import { describe, expect, it } from 'vitest';
import { commitmentTargetHref, type CommitmentItem } from './timeline';

const base: CommitmentItem = {
  commitment_id: 'transaction_task:t1',
  type: 'transaction_task',
  commitment_type: 'transaction_task',
  label: 'Task',
  status: 'open',
  contact_type: 'lead',
  contact_id: 'lead-1',
  source_entity: 'lead',
  source_record_id: 't1',
  action_url: '/leads/lead-1?deal=d1&task=t1',
};

describe('commitmentTargetHref', () => {
  it('exposes lead/deal links only with prospect or buyer directory access', () => {
    expect(commitmentTargetHref(base, { prospects: false, agents: false, buyers: false })).toBeNull();
    expect(commitmentTargetHref(base, { prospects: false, agents: false, buyers: true })).toBeNull();
    expect(commitmentTargetHref(base, { prospects: true, agents: false, buyers: false }))
      .toBe('/leads/lead-1?deal=d1&task=t1');
    const dealItem = { ...base, action_url: '/deals/d1' };
    expect(commitmentTargetHref(dealItem, { prospects: false, agents: false, buyers: true })).toBe('/deals/d1');
    expect(commitmentTargetHref(dealItem, { prospects: false, agents: false, buyers: false })).toBeNull();
  });

  it('rejects external or protocol-relative hrefs', () => {
    expect(commitmentTargetHref({ ...base, action_url: 'https://evil.example/x' }, { prospects: true, agents: true, buyers: true })).toBeNull();
    expect(commitmentTargetHref({ ...base, action_url: '//evil.example/x' }, { prospects: true, agents: true, buyers: true })).toBeNull();
  });
});
