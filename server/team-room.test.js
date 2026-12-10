import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { teamAccess } from './team-access.js';
import { roomMember } from './team-room.js';
test('rooms use the live project role, exact origin, scoped cookie and issue path', (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	const access = teamAccess(db);
	const origin = 'https://quill.test';
	const team = { origin, access, vault: { has: () => true } };
	const a = access.project('https://github.com/org/a');
	const b = access.project('https://github.com/org/b');
	const email = 'member@example.org';
	const { secret } = access.redeem(access.invite(a, email, 'editor'));
	const headers = new Headers({ origin, cookie: '__Host-quill-' + a + '=' + secret });
	const nodeHeaders = { origin, cookie: '__Host-quill-' + a + '=' + secret };
	const room = 'team/' + a + '/quill-md/' + 'a'.repeat(64) + '/.quill.md/issues/open/a.md';
	assert.equal(roomMember(team, room, headers).role, 'editor');
	assert.equal(roomMember(team, room, nodeHeaders).role, 'editor');
	const probe = roomMember(team, 'team/' + a + '/__probe__', nodeHeaders);
	assert.equal(probe.role, 'reader');
	assert.equal(probe.isProbe, true);
	assert.throws(() => roomMember(team, 'team/' + b + '/__probe__', nodeHeaders), { status: 403 });
	assert.throws(
		() =>
			roomMember(team, 'team/' + a + '/__probe__', {
				origin: 'https://elsewhere.test',
				cookie: nodeHeaders.cookie
			}),
		{ status: 403 }
	);
	assert.throws(() => roomMember(team, room.replace(a, b), headers), { status: 403 });
	assert.throws(() => roomMember(team, room.replace('issues/open/a.md', 'config.json'), headers), {
		status: 403
	});
	assert.throws(
		() =>
			roomMember(
				team,
				room,
				new Headers({ origin: 'https://elsewhere.test', cookie: headers.get('cookie') })
			),
		{ status: 403 }
	);
	access.setScope(a, '.quill.md/envs/qa/issues');
	assert.throws(() => roomMember(team, room, headers), { status: 403 });
	access.setScope(a, null);
	access.change(a, email, 'reader');
	assert.equal(roomMember(team, room, headers).role, 'reader');
	access.change(a, email, null);
	assert.throws(() => roomMember(team, room, headers), { status: 403 });
});
