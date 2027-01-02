import { validRoot, validBranch } from './team-paths.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const day = 86400000;
const deviceCodeTtl = 10 * 60 * 1000;
const emailLinkTtl = 15 * 60 * 1000;
const emailLinkCooldown = 60 * 1000;
export const sessionMaxAge = (7 * day) / 1000;
export const roles = ['reader', 'editor', 'admin'];
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const secret = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest('hex');

/**
 * Generate a 125-bit cryptographic invite code prefixed with the 4-char project
 * identifier, formatted in unambiguous Crockford Base32 groups:
 * `<PROJ4>-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX`.
 */
export function generateInviteCode(projectId) {
	const bytes = randomBytes(16);
	let bits = 0;
	let value = 0;
	let raw = '';
	for (const byte of bytes) {
		value = (value << 8) | byte;
		bits += 8;
		while (bits >= 5 && raw.length < 25) {
			bits -= 5;
			raw += CROCKFORD[(value >>> bits) & 31];
		}
	}
	const prefix = String(projectId).replace(/-/g, '').slice(0, 4).toUpperCase();
	return `${prefix}-${raw.slice(0, 5)}-${raw.slice(5, 10)}-${raw.slice(10, 15)}-${raw.slice(15, 20)}-${raw.slice(20, 25)}`;
}

/**
 * Normalize an invite key (grouped Crockford code, full `#team-invite=...` URL,
 * or legacy 43-char base64url token) into its canonical hashed representation.
 */
export function normalizeInviteKey(input) {
	if (typeof input !== 'string') return null;
	let trimmed = input.trim();
	const hashIdx = trimmed.indexOf('#team-invite=');
	if (hashIdx >= 0) {
		trimmed = (trimmed.slice(hashIdx + '#team-invite='.length).split('&')[0] ?? '').trim();
	}
	if (/^[A-Za-z0-9_-]{43}$/.test(trimmed)) return trimmed;
	const cleaned = trimmed
		.toUpperCase()
		.replace(/[\s\-\u2010-\u2015\u2212]+/g, '')
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	if (/^[0-9A-F]{4}[0-9A-HJKMNP-TV-Z]{25}$/.test(cleaned)) return cleaned;
	return null;
}
export class TeamError extends Error {
	constructor(status) {
		super('Team request failed');
		this.status = status;
	}
}
export function teamAccess(db, now = Date.now) {
	db.pragma('foreign_keys = ON');
	db.exec(`CREATE TABLE IF NOT EXISTS team_projects (id TEXT PRIMARY KEY, repository TEXT UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS team_scope (project TEXT PRIMARY KEY REFERENCES team_projects(id), root TEXT NOT NULL, branch TEXT NOT NULL DEFAULT 'quill-md');
 CREATE TABLE IF NOT EXISTS team_members (project TEXT REFERENCES team_projects(id), email TEXT, role TEXT NOT NULL, allow_multi_device INTEGER NOT NULL DEFAULT 0, email_verified INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(project,email));
 CREATE TABLE IF NOT EXISTS team_keys (hash TEXT PRIMARY KEY, kind TEXT, project TEXT, email TEXT, expires INTEGER,
 FOREIGN KEY(project,email) REFERENCES team_members(project,email) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS team_audit (time INTEGER, project TEXT, actor TEXT, action TEXT, result INTEGER, commit_sha TEXT);`);
	if (!db.pragma('table_info(team_scope)').some((col) => col.name === 'branch'))
		db.exec("ALTER TABLE team_scope ADD COLUMN branch TEXT NOT NULL DEFAULT 'quill-md'");
	if (!db.pragma('table_info(team_members)').some((col) => col.name === 'allow_multi_device'))
		db.exec('ALTER TABLE team_members ADD COLUMN allow_multi_device INTEGER NOT NULL DEFAULT 0');
	if (!db.pragma('table_info(team_members)').some((col) => col.name === 'email_verified'))
		db.exec('ALTER TABLE team_members ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
	function project(repository) {
		if (
			!/^https:\/\/(?:github\.com|gitlab\.com)\/[\w-][\w.-]*\/[\w-][\w.-]*$/.test(repository) ||
			repository.endsWith('.git')
		)
			throw new TeamError(400);
		db.prepare('INSERT OR IGNORE INTO team_projects VALUES (?,?)').run(randomUUID(), repository);
		return db.prepare('SELECT id FROM team_projects WHERE repository=?').get(repository).id;
	}
	function validate(email, role) {
		if (
			typeof email !== 'string' ||
			email.length > 254 ||
			!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
			!roles.includes(role)
		)
			throw new TeamError(400);
	}
	function issue(kind, project, email, ttl) {
		const isCode = kind === 'invite' || kind === 'device';
		const key = isCode ? generateInviteCode(project) : secret();
		const canonical = isCode ? normalizeInviteKey(key) : key;
		db.prepare('DELETE FROM team_keys WHERE expires<=?').run(now());
		db.prepare('INSERT INTO team_keys VALUES (?,?,?,?,?)').run(
			digest(canonical),
			kind,
			project,
			email,
			now() + ttl
		);
		return key;
	}
	function issueSession(project, email) {
		return { project, secret: issue('session', project, email, sessionMaxAge * 1000) };
	}
	function change(project, email, role, allowMultiDevice) {
		const old = db
			.prepare(
				'SELECT role, allow_multi_device AS allowMultiDevice FROM team_members WHERE project=? AND email=?'
			)
			.get(project, email);
		if (!old) throw new TeamError(404);
		if (
			old.role === 'admin' &&
			role !== 'admin' &&
			db
				.prepare("SELECT count(*) AS n FROM team_members WHERE project=? AND role='admin'")
				.get(project).n === 1
		)
			throw new TeamError(409);
		if (role === null)
			db.prepare('DELETE FROM team_members WHERE project=? AND email=?').run(project, email);
		else {
			validate(email, role);
			const nextMulti =
				typeof allowMultiDevice === 'boolean' ? (allowMultiDevice ? 1 : 0) : old.allowMultiDevice;
			if (old.role !== role) {
				db.prepare(
					"DELETE FROM team_keys WHERE project=? AND email=? AND kind IN ('invite','device','verify-email','login-email')"
				).run(project, email);
				db.prepare('UPDATE team_members SET email_verified=0 WHERE project=? AND email=?').run(
					project,
					email
				);
			} else if (!nextMulti)
				db.prepare("DELETE FROM team_keys WHERE project=? AND email=? AND kind='device'").run(
					project,
					email
				);
			db.prepare(
				'UPDATE team_members SET role=?, allow_multi_device=? WHERE project=? AND email=?'
			).run(role, nextMulti, project, email);
		}
	}
	const invite = db.transaction((project, email, role, allowMultiDevice) => {
		validate(email, role);
		const existing = db
			.prepare(
				'SELECT role, allow_multi_device AS allowMultiDevice FROM team_members WHERE project=? AND email=?'
			)
			.get(project, email);
		if (existing && existing.role !== role) throw new TeamError(409);
		if (!existing) {
			db.prepare(
				'INSERT INTO team_members (project, email, role, allow_multi_device) VALUES (?,?,?,?)'
			).run(project, email, role, allowMultiDevice ? 1 : 0);
		} else if (typeof allowMultiDevice === 'boolean') {
			const nextMulti = allowMultiDevice ? 1 : 0;
			db.prepare('UPDATE team_members SET allow_multi_device=? WHERE project=? AND email=?').run(
				nextMulti,
				project,
				email
			);
			if (!nextMulti)
				db.prepare("DELETE FROM team_keys WHERE project=? AND email=? AND kind='device'").run(
					project,
					email
				);
		}
		db.prepare("DELETE FROM team_keys WHERE kind='invite' AND project=? AND email=?").run(
			project,
			email
		);
		return issue('invite', project, email, day);
	});
	const linkDevice = db.transaction((project, email) => {
		const row = db
			.prepare(
				'SELECT allow_multi_device AS allowMultiDevice FROM team_members WHERE project=? AND email=?'
			)
			.get(project, email);
		if (!row || !row.allowMultiDevice) throw new TeamError(403);
		db.prepare("DELETE FROM team_keys WHERE kind='device' AND project=? AND email=?").run(
			project,
			email
		);
		return issue('device', project, email, deviceCodeTtl);
	});
	const redeem = db.transaction((key) => {
		const canonical = normalizeInviteKey(key);
		if (!canonical) return null;
		const row = db
			.prepare(
				"DELETE FROM team_keys WHERE kind IN ('invite','device') AND hash=? AND expires>? RETURNING project,email,kind"
			)
			.get(digest(canonical), now());
		if (!row) return null;
		if (row.kind === 'device') {
			const perm = db
				.prepare(
					'SELECT allow_multi_device AS allowMultiDevice FROM team_members WHERE project=? AND email=?'
				)
				.get(row.project, row.email);
			if (!perm || !perm.allowMultiDevice) return null;
		}
		return {
			...issueSession(row.project, row.email),
			kind: row.kind
		};
	});
	function member(project, key) {
		if (typeof key !== 'string' || key.length !== 43) return null;
		const row = db
			.prepare(
				`SELECT m.project,m.email,m.role,m.allow_multi_device AS allowMultiDevice,m.email_verified AS emailVerified,k.expires AS sessionExpiresAt,p.repository,NULLIF(s.root,'') AS issueRoot, COALESCE(s.branch,'quill-md') AS branch FROM team_keys k JOIN team_members m USING(project,email)
   JOIN team_projects p ON p.id=m.project LEFT JOIN team_scope s ON s.project=m.project WHERE k.kind='session' AND k.hash=? AND k.project=? AND k.expires>?`
			)
			.get(digest(key), project, now());
		return row
			? {
					...row,
					allowMultiDevice: Boolean(row.allowMultiDevice),
					emailVerified: Boolean(row.emailVerified)
				}
			: null;
	}
	function renewSession(project, key) {
		const time = now();
		const row = db
			.prepare(
				"UPDATE team_keys SET expires=? WHERE kind='session' AND hash=? AND project=? AND expires>? RETURNING expires"
			)
			.get(time + sessionMaxAge * 1000, digest(key), project, time);
		if (!row) throw new TeamError(403);
		return row.expires;
	}
	function issueEmailLink(kind, project, email) {
		const recent = db
			.prepare('SELECT 1 FROM team_keys WHERE project=? AND email=? AND kind=? AND expires>?')
			.get(project, email, kind, now() + emailLinkTtl - emailLinkCooldown);
		return recent ? null : issue(kind, project, email, emailLinkTtl);
	}
	const verifyEmailLink = db.transaction((project, key) => {
		const actor = member(project, key);
		if (actor?.role !== 'admin') throw new TeamError(403);
		if (actor.emailVerified) return null;
		return issueEmailLink('verify-email', project, actor.email);
	});
	const loginEmailLink = db.transaction((repository, email) => {
		const admin = db
			.prepare(
				"SELECT m.project FROM team_members m JOIN team_projects p ON p.id=m.project WHERE p.repository=? AND m.email=? AND m.role='admin' AND m.email_verified=1"
			)
			.get(repository, email);
		return admin ? issueEmailLink('login-email', admin.project, email) : null;
	});
	const redeemEmailLink = db.transaction((key, sessions) => {
		if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(key)) return null;
		const hash = digest(key);
		const row = db
			.prepare(
				`SELECT k.project,k.email,k.kind,m.email_verified AS emailVerified FROM team_keys k
			JOIN team_members m USING(project,email)
			WHERE k.hash=? AND k.expires>? AND k.kind IN ('verify-email','login-email') AND m.role='admin'`
			)
			.get(hash, now());
		if (!row) return null;
		const { project, email, kind } = row;
		if (kind === 'verify-email') {
			const actor = member(project, sessions[project]);
			if (actor?.role !== 'admin' || actor.email !== email || row.emailVerified) return null;
			db.prepare('UPDATE team_members SET email_verified=1 WHERE project=? AND email=?').run(
				project,
				email
			);
		} else if (!row.emailVerified) return null;
		db.prepare('DELETE FROM team_keys WHERE project=? AND email=? AND kind=?').run(
			project,
			email,
			kind
		);
		return {
			...(kind === 'login-email' ? issueSession(project, email) : { project }),
			email,
			kind
		};
	});
	function exists(repository) {
		return Boolean(
			typeof repository === 'string' &&
			db.prepare('SELECT 1 FROM team_projects WHERE repository=?').get(repository)
		);
	}
	const connect = db.transaction((repository, email, branch = 'quill-md', root = null) => {
		if (
			typeof repository !== 'string' ||
			!/^https:\/\/(?:github\.com|gitlab\.com)\/[\w-][\w.-]*\/[\w-][\w.-]*$/.test(repository) ||
			repository.endsWith('.git')
		)
			throw new TeamError(400);
		validate(email, 'admin');
		if ((root !== null && !validRoot(root)) || !validBranch(branch)) throw new TeamError(400);
		if (exists(repository)) throw new TeamError(409);
		const id = randomUUID();
		db.prepare('INSERT INTO team_projects VALUES (?,?)').run(id, repository);
		db.prepare('INSERT INTO team_scope (project,root,branch) VALUES (?,?,?)').run(
			id,
			root ?? '',
			branch
		);
		db.prepare(
			'INSERT INTO team_members (project, email, role, allow_multi_device) VALUES (?,?,?,1)'
		).run(id, email, 'admin');
		return issueSession(id, email);
	});
	return {
		project,
		exists,
		connect,
		setScope(project, root, branch = 'quill-md') {
			if ((root !== null && !validRoot(root)) || !validBranch(branch)) throw new TeamError(400);
			db.prepare('INSERT OR REPLACE INTO team_scope (project,root,branch) VALUES (?,?,?)').run(
				project,
				root ?? '',
				branch
			);
		},
		invite,
		linkDevice,
		redeem,
		verifyEmailLink,
		loginEmailLink,
		redeemEmailLink,
		member,
		renewSession,
		change: db.transaction(change),
		members: (project) =>
			db
				.prepare(
					'SELECT email, role, allow_multi_device AS allowMultiDevice FROM team_members WHERE project=? ORDER BY email'
				)
				.all(project)
				.map((row) => ({ ...row, allowMultiDevice: Boolean(row.allowMultiDevice) })),
		logout: (key) =>
			db.prepare("DELETE FROM team_keys WHERE kind='session' AND hash=?").run(digest(key)),
		audit: (project, actor, action, result, sha = null) =>
			db
				.prepare('INSERT INTO team_audit VALUES (?,?,?,?,?,?)')
				.run(now(), project, actor, action, result, sha),
		auditLog: (project, limit = 50) =>
			db
				.prepare(
					'SELECT time, actor, action, result, commit_sha AS commitSha FROM team_audit WHERE project=? ORDER BY time DESC LIMIT ?'
				)
				.all(project, Math.min(Math.max(Number(limit) || 50, 1), 200))
	};
}
