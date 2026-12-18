import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { teamAccess } from './team-access.js';

test('recovery enrollment and outstanding email links are cleared when an admin loses the role', (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	const access = teamAccess(db);
	const repository = 'https://github.com/org/recovery';
	const email = 'owner@example.org';
	const { project, secret } = access.connect(repository, email);
	access.invite(project, 'other@example.org', 'admin');

	const verification = access.verifyEmailLink(project, secret);
	assert.ok(access.redeemEmailLink(verification, { [project]: secret }));
	const login = access.loginEmailLink(repository, email);
	assert.ok(login);
	access.change(project, email, 'editor');
	assert.equal(access.redeemEmailLink(login, {}), null);
	assert.equal(access.loginEmailLink(repository, email), null);
	assert.throws(() => access.verifyEmailLink(project, secret), { status: 403 });
	access.change(project, email, 'admin');
	assert.equal(access.member(project, secret).emailVerified, false);
	assert.equal(access.loginEmailLink(repository, email), null);
});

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

test('multi-device linking is admin-gated, short-lived, single-use, and cascades on revoke', (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	let now = 5000;
	const access = teamAccess(db, () => now);
	const p = access.project('https://github.com/org/multi');
	const invite = access.invite(p, 'dev@example.com', 'editor', false);
	const pc = access.redeem(invite);
	assert.equal(access.member(p, pc.secret).allowMultiDevice, false);
	assert.throws(() => access.linkDevice(p, 'dev@example.com'), { status: 403 });

	// Admin grants multi-device permission
	access.change(p, 'dev@example.com', 'editor', true);
	assert.equal(access.member(p, pc.secret).allowMultiDevice, true);

	// Expired device code (> 10 minutes) is rejected
	const staleCode = access.linkDevice(p, 'dev@example.com');
	now += 11 * 60 * 1000;
	assert.equal(access.redeem(staleCode), null);

	// Fresh device code links a second session (laptop) while PC remains active
	const freshCode = access.linkDevice(p, 'dev@example.com');
	const laptop = access.redeem(freshCode);
	assert.equal(laptop.project, p);
	assert.equal(laptop.kind, 'device');
	assert.equal(access.redeem(freshCode), null); // single-use
	assert.equal(access.member(p, pc.secret).email, 'dev@example.com');
	assert.equal(access.member(p, laptop.secret).email, 'dev@example.com');

	// Turning off multi-device invalidates any pending device code
	const pendingCode = access.linkDevice(p, 'dev@example.com');
	access.change(p, 'dev@example.com', 'editor', false);
	assert.equal(access.redeem(pendingCode), null);
	assert.throws(() => access.linkDevice(p, 'dev@example.com'), { status: 403 });

	// Revoking the member invalidates BOTH PC and laptop sessions at once
	access.change(p, 'dev@example.com', null);
	assert.equal(access.member(p, pc.secret), null);
	assert.equal(access.member(p, laptop.secret), null);
});
