import { describe, expect, it } from 'vitest';
import { normalizeCollabUrl } from './probe.ts';

describe('normalizeCollabUrl', () => {
	it('rejects empty or whitespace-only input', () => {
		expect(normalizeCollabUrl('')).toEqual({ ok: false, reason: 'empty' });
		expect(normalizeCollabUrl('   ')).toEqual({ ok: false, reason: 'empty' });
	});

	it('prepends wss:// to bare hostnames', () => {
		expect(normalizeCollabUrl('collab.myteam.com')).toEqual({
			ok: true,
			url: 'wss://collab.myteam.com'
		});
	});

	it('upgrades https:// and public ws:// to wss://', () => {
		expect(normalizeCollabUrl('https://collab.myteam.com')).toEqual({
			ok: true,
			url: 'wss://collab.myteam.com'
		});
		expect(normalizeCollabUrl('ws://collab.myteam.com')).toEqual({
			ok: true,
			url: 'wss://collab.myteam.com'
		});
	});

	it('allows ws:// on localhost and 127.0.0.1', () => {
		expect(normalizeCollabUrl('http://localhost:1234')).toEqual({
			ok: true,
			url: 'ws://localhost:1234'
		});
		expect(normalizeCollabUrl('ws://127.0.0.1:1234')).toEqual({
			ok: true,
			url: 'ws://127.0.0.1:1234'
		});
	});

	it('preserves explicit paths and ports', () => {
		expect(normalizeCollabUrl('wss://collab.myteam.com:4443/ws')).toEqual({
			ok: true,
			url: 'wss://collab.myteam.com:4443/ws'
		});
	});

	it('rejects malformed URLs', () => {
		expect(normalizeCollabUrl('not a valid url :// ???')).toEqual({
			ok: false,
			reason: 'invalid'
		});
	});
});
