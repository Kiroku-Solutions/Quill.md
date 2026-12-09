import { expect, it, vi } from 'vitest';
import { teamQueueProvider, teamRequest, teamWsUrl } from './team';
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
