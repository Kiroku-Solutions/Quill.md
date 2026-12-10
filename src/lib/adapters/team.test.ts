import { expect, it, vi } from 'vitest';
import { formatAccessCodeInput, teamQueueProvider, teamRequest, teamWsUrl } from './team';
it('sends only Quill changes and expected head to the same-origin team endpoint', async () => {
	const request = vi
		.spyOn(globalThis, 'fetch')
		.mockResolvedValue(Response.json({ commitSha: 'next', perFileShas: {} }));
	try {
		const transport = teamQueueProvider('123');
		await transport.commitBatch({
			parsed: { providerId: 'github', owner: 'a', repo: 'b', baseUrl: '', canonicalUrl: '' },
			author: { name: 'a', email: 'a@b.co' },
			pat: 'unused',
			branch: 'other',
			parentSha: 'base',
			message: 'save',
			changes: []
		});
		const [url, options] = request.mock.calls[0]!;
		expect(url).toBe('/api/team/123/commit');
		expect(JSON.parse(String(options?.body))).toEqual({
			changes: [],
			expectedBranch: 'other',
			parentSha: 'base',
			message: 'save'
		});
	} finally {
		request.mockRestore();
	}
});

it('uses VITE_TEAM_PROXY_URL with credentials include and wss:// when configured', async () => {
	vi.stubEnv('VITE_TEAM_PROXY_URL', 'https://quill-proxy.kirokusolutions.com/');
	const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([]));
	try {
		await teamRequest('projects');
		const [url, options] = request.mock.calls[0]!;
		expect(url).toBe('https://quill-proxy.kirokusolutions.com/api/team/projects');
		expect(options?.credentials).toBe('include');
		expect(teamWsUrl()).toBe('wss://quill-proxy.kirokusolutions.com/team-ws');
	} finally {
		request.mockRestore();
		vi.unstubAllEnvs();
	}
});

it('auto-formats access codes regardless of spaces, missing or unicode dashes, casing, or full URLs', () => {
	const expected = '8C62-7K4M9-P2XR8-TN3V6-W5YBC-4Z2HQ';
	expect(formatAccessCodeInput('8c627k4m9p2xr8tn3v6w5ybc4z2hq')).toBe(expected);
	expect(formatAccessCodeInput('  8c62 7k4m9\t p2xr8\n tn3v6  w5ybc 4z2hq ')).toBe(expected);
	expect(formatAccessCodeInput('8C62—7K4M9–P2XR8−TN3V6-W5YBC-4Z2HQ')).toBe(expected);
	expect(
		formatAccessCodeInput(
			'https://quillmd.kirokusolutions.com/#team-invite=8c62 7k4m9 p2xr8 tn3v6 w5ybc 4z2hq&x=1'
		)
	).toBe(expected);
	expect(formatAccessCodeInput('oc62-ilk4m')).toBe('0C62-11K4M');
	const legacy = 'A'.repeat(43);
	expect(formatAccessCodeInput(legacy)).toBe(legacy);
	expect(formatAccessCodeInput('https://quill.example/#team-invite=' + legacy)).toBe(legacy);
});
