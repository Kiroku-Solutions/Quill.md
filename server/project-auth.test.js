import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { projectCredential } from './project-auth.js';
test('mints a server-side GitHub installation token for exactly one repo and requested access', async () => {
	const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
	let sent = 0;
	const fetchToken = async (url, init) => {
		assert.equal(url, 'https://api.github.com/app/installations/7/access_tokens');
		assert.deepEqual(JSON.parse(init.body), {
			repository_ids: [22],
			permissions: { contents: 'read' }
		});
		const [head, payload, sig] = init.headers.Authorization.slice(7).split('.');
		assert.ok(
			verify(
				'RSA-SHA256',
				Buffer.from(head + '.' + payload),
				publicKey,
				Buffer.from(sig, 'base64url')
			)
		);
		sent++;
		return Response.json({ token: 'issued' });
	};
	assert.equal(
		await projectCredential(
			'https://github.com/org/repo',
			'github-app:7:22',
			'read',
			{ client: 'client', key: privateKey },
			fetchToken
		),
		'issued'
	);
	assert.equal(sent, 1);
});
