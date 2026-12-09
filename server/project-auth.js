import { sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { TeamError } from './team-access.js';
export async function projectCredential(repository, stored, permission, app, request = fetch) {
	if (!stored.startsWith('github-app:')) return stored;
	const match = /^github-app:([1-9]\d*):([1-9]\d*)$/.exec(stored);
	if (
		!match ||
		!repository.startsWith('https://github.com/') ||
		!Number.isSafeInteger(Number(match[2]))
	)
		throw new TeamError(503);
	const client = app?.client ?? process.env.QUILL_GITHUB_CLIENT_ID;
	if (!client) throw new TeamError(503);
	const key = app?.key ?? (await readFile(process.env.QUILL_GITHUB_PRIVATE_KEY_FILE));
	const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
	const now = Math.floor(Date.now() / 1000);
	const claims =
		encode({ alg: 'RS256', typ: 'JWT' }) +
		'.' +
		encode({ iss: client, iat: now - 60, exp: now + 540 });
	const jwt = claims + '.' + sign('RSA-SHA256', Buffer.from(claims), key).toString('base64url');
	const response = await request(
		'https://api.github.com/app/installations/' + match[1] + '/access_tokens',
		{
			method: 'POST',
			redirect: 'error',
			signal: AbortSignal.timeout(15000),
			headers: {
				Authorization: 'Bearer ' + jwt,
				Accept: 'application/vnd.github+json',
				'Content-Type': 'application/json',
				'User-Agent': 'Quill'
			},
			body: JSON.stringify({
				repository_ids: [Number(match[2])],
				permissions: { contents: permission }
			})
		}
	);
	if (!response.ok) throw new TeamError(502);
	const { token } = await response.json();
	if (typeof token !== 'string' || !token) throw new TeamError(502);
	return token;
}
