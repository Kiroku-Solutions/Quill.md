import { describe, expect, it } from 'vitest';
import { buildBasicIdMap, formatBasicIssueId, isUuid } from './issue-id';

describe('issue-id UI formatting', () => {
	it('detects RFC 4122 UUIDs and keeps non-UUID basic IDs intact', () => {
		const uuid = '78096126-aded-4762-a4f1-3adc6f4763a1';
		expect(isUuid(uuid)).toBe(true);
		expect(isUuid('42')).toBe(false);
		expect(isUuid('HU-01')).toBe(false);
		expect(formatBasicIssueId(uuid)).toBe('');
		expect(formatBasicIssueId('42', undefined, true)).toBe('0042');
		expect(formatBasicIssueId('HU-01', undefined, true)).toBe('HU-01');
	});

	it('maps UUIDs to deterministic sequential basic IDs without colliding with existing IDs', () => {
		const u1 = '78096126-aded-4762-a4f1-3adc6f4763a1';
		const u2 = 'f66113dd-0dd7-4a35-8aa3-05851a8c0364';
		const map = buildBasicIdMap([
			{ issue: { id: '2', fields: { creationDate: '2026-01-01' } } },
			{ issue: { id: u2, fields: { creationDate: '2026-01-03' } } },
			{ issue: { id: u1, fields: { creationDate: '2026-01-02' } } },
			{ issue: { id: 'HU-05', fields: { creationDate: '2026-01-01' } } }
		]);

		expect(formatBasicIssueId(u1, map)).toBe('1');
		expect(formatBasicIssueId(u2, map)).toBe('3');
		expect(formatBasicIssueId(u1, map, true)).toBe('0001');
		expect(formatBasicIssueId('2', map, true)).toBe('0002');
		expect(formatBasicIssueId('HU-05', map, true)).toBe('HU-05');
	});
});
