import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { teamAccess } from './team-access.js';

test('single-use invitations and revocable sessions are scoped to the project', (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	let now = 1000;
	const access = teamAccess(db, () => now);
	const a = access.project('https://github.com/org/a');
	const b = access.project('https://gitlab.com/org/b');
	const invite = access.invite(a, 'one@example.com', 'editor');
	assert.match(invite, /^[0-9A-F]{4}(?:-[0-9A-HJKMNP-TV-Z]{5}){5}$/);
	assert.equal(invite.slice(0, 4), a.slice(0, 4).toUpperCase());
	assert.throws(() => access.invite(a, 'one@example.com', 'admin'), { status: 409 });
	// Tolerates lowercase, spaces/unicode dashes instead of ASCII hyphens, and full `#team-invite=` URLs
	const session = access.redeem(
		'https://quill.example.org/#team-invite=' +
			invite.toLowerCase().replace('-', '—').replaceAll('-', ' ')
	);
	assert.equal(session.project, a);
	assert.equal(access.redeem(invite), null);
	assert.equal(access.member(b, session.secret), null);
	assert.equal(access.member(a, session.secret).role, 'editor');
	access.change(a, 'one@example.com', 'reader');
	assert.equal(access.member(a, session.secret).role, 'reader');
	access.change(a, 'one@example.com', null);
	assert.equal(access.member(a, session.secret), null);
	const next = access.invite(b, 'two@example.com', 'admin');
	now += 2 * 86400000;
	assert.equal(access.redeem(next), null);
	const admin = access.redeem(access.invite(b, 'two@example.com', 'admin'));
	assert.throws(() => access.change(b, 'two@example.com', 'reader'));
	now += 8 * 86400000;
	assert.equal(access.member(b, admin.secret), null);
});
