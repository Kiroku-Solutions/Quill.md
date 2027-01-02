import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withProjectGit } from './team-git.js';
import Database from 'better-sqlite3';
import { sessionMaxAge, teamAccess } from './team-access.js';
import { teamHandler } from './team-http.js';

test('team activity renews a valid session and its cookie beyond the original expiry', async (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	const day = 86400000;
	let now = 1000;
	const access = teamAccess(db, () => now);
	const origin = 'https://quill.test';
	const { project, secret } = access.connect('https://github.com/org/rolling', 'owner@example.org');
	const cookie = `__Host-quill-${project}=${secret}`;
	const http = createServer(
		teamHandler({
			origin,
			access,
			vault: { get: () => 'private-token' },
			sync: () => ({ files: [] })
		})
	);
	await new Promise((r) => http.listen(0, '127.0.0.1', r));
	t.after(() => http.close());
	const url = `http://127.0.0.1:${http.address().port}/api/team/`;
	const post = (action, site = origin) =>
		fetch(url + project + '/' + action, {
			method: 'POST',
			headers: { origin: site, cookie, 'content-type': 'application/json' },
			body: '{}'
		});
	const expectedCookie =
		cookie + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + sessionMaxAge;
	const originalExpiry = now + 7 * day;
	now += day;
	const projects = await fetch(url + 'projects', { headers: { cookie } });
	assert.equal(projects.headers.get('set-cookie'), null);
	assert.equal((await projects.json())[0].sessionExpiresAt, originalExpiry);
	assert.equal((await post('session', 'https://other.test')).status, 403);
	assert.equal(access.member(project, secret).sessionExpiresAt, originalExpiry);

	const snapshot = await post('snapshot');
	assert.equal(snapshot.headers.get('set-cookie'), expectedCookie);
	assert.equal((await snapshot.json()).member.sessionExpiresAt, now + 7 * day);
	now = originalExpiry;
	const resumed = await post('session');
	assert.equal(resumed.headers.get('set-cookie'), expectedCookie);
	assert.deepEqual(await resumed.json(), { sessionExpiresAt: now + 7 * day });

	now += 7 * day;
	const expired = await post('session');
	assert.equal(expired.status, 403);
	assert.equal(expired.headers.get('set-cookie'), null);
	assert.equal(access.member(project, secret), null);
});

test('the only admin can sign back in after expiry using a verified mailbox', async (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	let now = 1000;
	const access = teamAccess(db, () => now);
	const origin = 'https://quill.test';
	const repository = 'https://github.com/org/recovery';
	const email = 'owner@example.org';
	const { project, secret } = access.connect(repository, email);
	const cookie = `__Host-quill-${project}=${secret}`;
	const messages = [];
	const http = createServer(
		teamHandler({
			origin,
			access,
			sendEmail: async (message) => {
				messages.push(message);
			}
		})
	);
	await new Promise((r) => http.listen(0, '127.0.0.1', r));
	t.after(() => http.close());
	const url = 'http://127.0.0.1:' + http.address().port + '/api/team/';
	const post = (path, data, cookie = '') =>
		fetch(url + path, {
			method: 'POST',
			headers: { origin, cookie, 'content-type': 'application/json' },
			body: JSON.stringify(data)
		});
	const requestLink = (identity = email) => post('login-link', { repository, email: identity });
	const redeemLink = (message, cookie = '') => {
		const link = new URL(message.link);
		assert.equal(link.origin, origin);
		return post(
			'email-link',
			{ key: new URLSearchParams(link.hash.slice(1)).get('team-email') },
			cookie
		);
	};

	const projects = await fetch(url + 'projects', { headers: { origin, cookie } });
	assert.equal(projects.headers.get('x-quill-email-login'), 'enabled');
	assert.equal((await projects.json())[0].sessionExpiresAt, now + 7 * 86400000);
	assert.deepEqual(await (await requestLink()).json(), {});
	assert.equal(messages.length, 0);
	assert.equal((await post(project + '/verify-email', {})).status, 403);
	assert.equal(
		(await post(project + '/verify-email', { email: 'other@example.org' }, cookie)).status,
		200
	);
	assert.equal(messages[0].to, email);
	assert.equal((await redeemLink(messages[0])).status, 403);
	assert.equal((await redeemLink(messages[0], cookie)).status, 200);
	assert.equal((await redeemLink(messages[0], cookie)).status, 403);

	now += 7 * 86400000;
	assert.equal(access.member(project, secret), null);
	assert.deepEqual(await (await requestLink('unknown@example.org')).json(), {});
	assert.deepEqual(await (await requestLink()).json(), {});
	assert.deepEqual(await (await requestLink()).json(), {});
	assert.equal(messages.length, 2);
	now += 15 * 60 * 1000;
	assert.equal((await redeemLink(messages[1])).status, 403);
	assert.equal((await requestLink()).status, 200);
	const granted = await redeemLink(messages[2]);
	assert.equal(granted.status, 200);
	assert.deepEqual(await granted.json(), { project });
	const newCookie = granted.headers.get('set-cookie')?.split(';')[0];
	const recovered = await fetch(url + 'projects', { headers: { origin, cookie: newCookie } });
	assert.equal((await recovered.json())[0].role, 'admin');
	assert.equal((await redeemLink(messages[2])).status, 403);
});

test('HTTP enforces project, role, origin and revocation on every operation', async (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	const access = teamAccess(db);
	const origin = 'https://quill.test';
	const project = access.project('https://github.com/org/repo');
	const other = access.project('https://gitlab.com/org/repo');
	const upstream = await mkdtemp(join(tmpdir(), 'quill-http-'));
	t.after(() => rm(upstream, { recursive: true, force: true }));
	execFileSync('git', ['init', '--bare', '--quiet', upstream]);
	let syncs = 0;
	const handler = teamHandler({
		origin,
		access,
		vault: { get: () => 'private-token' },
		sync: async (_repo, _token, fn, branch) => {
			syncs++;
			return withProjectGit(upstream, '', fn, branch);
		}
	});
	const http = createServer(handler);
	await new Promise((r) => http.listen(0, '127.0.0.1', r));
	t.after(() => http.close());
	const url = 'http://127.0.0.1:' + http.address().port + '/api/team/';
	const post = (path, body, cookie = '', site = origin) =>
		fetch(url + path, {
			method: 'POST',
			headers: { cookie, origin: site, 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
	const login = async (role, email) => {
		const res = await post('redeem', { key: access.invite(project, email, role) });
		assert.equal(res.status, 200);
		assert.equal(res.headers.get('access-control-allow-origin'), origin);
		assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
		const cookie = res.headers.get('set-cookie');
		assert.match(cookie, /HttpOnly/);
		return cookie.split(';')[0];
	};
	const preflightOk = await fetch(url + 'redeem', {
		method: 'OPTIONS',
		headers: { origin }
	});
	assert.equal(preflightOk.status, 204);
	assert.equal(preflightOk.headers.get('access-control-allow-origin'), origin);
	assert.equal(preflightOk.headers.get('access-control-allow-credentials'), 'true');
	const preflightBad = await fetch(url + 'redeem', {
		method: 'OPTIONS',
		headers: { origin: 'https://other.test' }
	});
	assert.equal(preflightBad.status, 403);
	const reader = await login('reader', 'reader@example.org');
	assert.equal((await post(project + '/snapshot', {}, reader, 'https://other.test')).status, 403);
	assert.equal((await post(other + '/snapshot', {}, reader)).status, 403);
	assert.equal((await post(project + '/commit', {}, reader)).status, 403);
	assert.equal((await post(project + '/invite', {}, reader)).status, 403);
	const res = await post(project + '/snapshot', {}, reader);
	assert.equal(res.status, 200);
	assert.ok(!(await res.text()).includes('private-token'));
	const editor = await login('editor', 'editor@example.org');
	const changes = [{ action: 'upsert', path: '.quill.md/config.json', content: '{}' }];
	assert.equal(
		(
			await post(
				project + '/commit',
				{ changes, parentSha: '0'.repeat(40), message: 'save', expectedBranch: 'quill-md' },
				editor
			)
		).status,
		403
	);
	const admin = await login('admin', 'admin@example.org');
	assert.equal(
		(await post(project + '/member', { email: 'reader@example.org', role: null }, admin)).status,
		200
	);
	assert.equal((await post(project + '/snapshot', {}, reader)).status, 403);
	const revoked = await post(project + '/session', {}, reader);
	assert.equal(revoked.status, 403);
	assert.equal(revoked.headers.get('set-cookie'), null);
	assert.equal(syncs, 1);
	const issue = { action: 'upsert', path: '.quill.md/issues/open/a.md', content: 'Issue' };
	const batch = {
		changes: [issue],
		parentSha: '0'.repeat(40),
		message: 'Add issue',
		expectedBranch: 'quill-md'
	};
	const saved = await post(project + '/commit', batch, editor);
	assert.equal(saved.status, 200);
	const { commitSha } = await saved.json();
	const audit = db
		.prepare("SELECT actor,commit_sha FROM team_audit WHERE action='commit' AND result=200")
		.get();
	assert.deepEqual(audit, { actor: 'editor@example.org', commit_sha: commitSha });
	assert.equal((await post(project + '/audit', {}, editor)).status, 403);
	const auditRes = await post(project + '/audit', { limit: 20 }, admin);
	assert.equal(auditRes.status, 200);
	const auditEntries = await auditRes.json();
	assert.ok(
		auditEntries.some((e) => e.actor === 'editor@example.org' && e.commitSha === commitSha)
	);
	const snapshot = await (await post(project + '/snapshot', {}, editor)).json();
	assert.equal(snapshot.files[0].content, 'Issue');
	access.setScope(project, '.quill.md/envs/qa/issues', 'team/planning');
	assert.equal((await post(project + '/commit', batch, editor)).status, 403);
	const scoped = { ...batch, expectedBranch: 'team/planning' };
	assert.equal((await post(project + '/commit', scoped, editor)).status, 403);
	access.setScope(project, '.quill.md/envs/qa/issues', 'quill-md');
	assert.deepEqual((await (await post(project + '/snapshot', {}, editor)).json()).files, []);
});

test('POST /api/team/connect provisions new projects, enforces setupSecret, and blocks hijacking', async (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	const access = teamAccess(db);
	const tokens = new Map();
	const origin = 'https://quill.test';
	const handler = teamHandler({
		origin,
		access,
		setupSecret: 'top-secret-key',
		vault: {
			get: (repo) => tokens.get(repo) ?? null,
			set: (repo, tok) => tokens.set(repo, tok)
		},
		sync: async (_repo, token) => {
			if (token !== 'valid-pat') throw new Error('auth failed');
			return { ok: true };
		}
	});
	const http = createServer(handler);
	await new Promise((r) => http.listen(0, '127.0.0.1', r));
	t.after(() => http.close());
	const url = 'http://127.0.0.1:' + http.address().port + '/api/team/';
	const probe = await fetch(url + 'projects', { headers: { origin } });
	assert.equal(probe.headers.get('x-quill-setup-key'), 'required');

	const payload = {
		repository: 'https://github.com/org/new-repo',
		email: 'owner@example.org',
		branch: 'quill-md',
		token: 'valid-pat',
		setupSecret: 'top-secret-key'
	};
	const badSecret = await fetch(url + 'connect', {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json' },
		body: JSON.stringify({ ...payload, setupSecret: 'wrong' })
	});
	assert.equal(badSecret.status, 403);

	const badToken = await fetch(url + 'connect', {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json' },
		body: JSON.stringify({ ...payload, token: 'bad-pat' })
	});
	assert.equal(badToken.status, 500);
	assert.equal(access.exists(payload.repository), false);

	const ok = await fetch(url + 'connect', {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json' },
		body: JSON.stringify(payload)
	});
	assert.equal(ok.status, 200);
	const cookie = ok.headers.get('set-cookie').split(';')[0];
	assert.equal(tokens.get(payload.repository), 'valid-pat');

	// Duplicate registration attempt must fail with 409 (no hijack)
	const dup = await fetch(url + 'connect', {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json' },
		body: JSON.stringify({ ...payload, email: 'attacker@example.org' })
	});
	assert.equal(dup.status, 409);

	// Admin session cookie works immediately on /api/team/projects
	const list = await (await fetch(url + 'projects', { headers: { origin, cookie } })).json();
	assert.equal(list.length, 1);
	assert.equal(list[0].role, 'admin');
	assert.equal(list[0].allowMultiDevice, true);
	assert.equal(list[0].repository, payload.repository);

	const projectId = list[0].project;
	const postAs = (path, bodyData, c) =>
		fetch(url + path, {
			method: 'POST',
			headers: { origin, 'content-type': 'application/json', ...(c ? { cookie: c } : {}) },
			body: JSON.stringify(bodyData)
		});

	// Admin invites an editor WITHOUT multi-device -> link-device must be 403
	const invNoMulti = await (
		await postAs(
			projectId + '/invite',
			{ email: 'dev@example.org', role: 'editor', allowMultiDevice: false },
			cookie
		)
	).json();
	const devPcRes = await postAs('redeem', { key: invNoMulti.key });
	const devPcCookie = devPcRes.headers.get('set-cookie').split(';')[0];
	assert.equal((await postAs(projectId + '/link-device', {}, devPcCookie)).status, 403);

	// Admin enables multi-device -> dev links laptop -> both active & audited under dev@example.org
	assert.equal(
		(
			await postAs(
				projectId + '/member',
				{ email: 'dev@example.org', role: 'editor', allowMultiDevice: true },
				cookie
			)
		).status,
		200
	);
	const linkRes = await postAs(projectId + '/link-device', {}, devPcCookie);
	assert.equal(linkRes.status, 200);
	const { key: devCode, expiresInSeconds } = await linkRes.json();
	assert.equal(expiresInSeconds, 600);
	const devLaptopRes = await postAs('redeem', { key: devCode });
	assert.equal(devLaptopRes.status, 200);
	const devLaptopCookie = devLaptopRes.headers.get('set-cookie').split(';')[0];
	const laptopProjects = await (
		await fetch(url + 'projects', { headers: { origin, cookie: devLaptopCookie } })
	).json();
	assert.equal(laptopProjects[0].email, 'dev@example.org');
	assert.equal(laptopProjects[0].role, 'editor');
	const auditEntries = await (await postAs(projectId + '/audit', { limit: 30 }, cookie)).json();
	assert.ok(auditEntries.some((e) => e.actor === 'dev@example.org' && e.action === 'link-device'));
	assert.ok(
		auditEntries.some((e) => e.actor === 'dev@example.org' && e.action === 'device.redeem')
	);

	// Rate limit kicks in after 20 redeem attempts per minute
	let lastStatus = 0;
	for (let i = 0; i < 21; i++) {
		const r = await fetch(url + 'redeem', {
			method: 'POST',
			headers: { origin, 'content-type': 'application/json' },
			body: JSON.stringify({ key: '0000-00000-00000-00000-00000-00000' })
		});
		lastStatus = r.status;
	}
	assert.equal(lastStatus, 429);
});
