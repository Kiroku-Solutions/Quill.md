import { validRoot, validBranch } from './team-paths.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const day = 86400000;
export const roles = ['reader', 'editor', 'admin'];
const secret = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest('hex');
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
 CREATE TABLE IF NOT EXISTS team_members (project TEXT REFERENCES team_projects(id), email TEXT, role TEXT NOT NULL, PRIMARY KEY(project,email));
 CREATE TABLE IF NOT EXISTS team_keys (hash TEXT PRIMARY KEY, kind TEXT, project TEXT, email TEXT, expires INTEGER,
 FOREIGN KEY(project,email) REFERENCES team_members(project,email) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS team_audit (time INTEGER, project TEXT, actor TEXT, action TEXT, result INTEGER, commit_sha TEXT);`);
	if (!db.pragma('table_info(team_scope)').some((col) => col.name === 'branch'))
		db.exec("ALTER TABLE team_scope ADD COLUMN branch TEXT NOT NULL DEFAULT 'quill-md'");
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
		const key = secret();
		db.prepare('DELETE FROM team_keys WHERE expires<=?').run(now());
		db.prepare('INSERT INTO team_keys VALUES (?,?,?,?,?)').run(
			digest(key),
			kind,
			project,
			email,
			now() + ttl
		);
		return key;
	}
	function change(project, email, role) {
		const old = db
			.prepare('SELECT role FROM team_members WHERE project=? AND email=?')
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
			if (old.role !== role)
				db.prepare("DELETE FROM team_keys WHERE project=? AND email=? AND kind='invite'").run(
					project,
					email
				);
			db.prepare('UPDATE team_members SET role=? WHERE project=? AND email=?').run(
				role,
				project,
				email
			);
		}
	}
	const invite = db.transaction((project, email, role) => {
		validate(email, role);
		const existing = db
			.prepare('SELECT role FROM team_members WHERE project=? AND email=?')
			.get(project, email);
		if (existing && existing.role !== role) throw new TeamError(409);
		if (!existing) db.prepare('INSERT INTO team_members VALUES (?,?,?)').run(project, email, role);
		db.prepare("DELETE FROM team_keys WHERE kind='invite' AND project=? AND email=?").run(
			project,
			email
		);
		return issue('invite', project, email, day);
	});
	const redeem = db.transaction((key) => {
		if (typeof key !== 'string' || key.length !== 43) return null;
		const row = db
			.prepare(
				"DELETE FROM team_keys WHERE kind='invite' AND hash=? AND expires>? RETURNING project,email"
			)
			.get(digest(key), now());
		return row
			? { project: row.project, secret: issue('session', row.project, row.email, 7 * day) }
			: null;
	});
	function member(project, key) {
		if (typeof key !== 'string' || key.length !== 43) return null;
		return (
			db
				.prepare(
					`SELECT m.project,m.email,m.role,p.repository,NULLIF(s.root,'') AS issueRoot, COALESCE(s.branch,'quill-md') AS branch FROM team_keys k JOIN team_members m USING(project,email)
   JOIN team_projects p ON p.id=m.project LEFT JOIN team_scope s ON s.project=m.project WHERE k.kind='session' AND k.hash=? AND k.project=? AND k.expires>?`
				)
				.get(digest(key), project, now()) ?? null
		);
	}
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
		db.prepare('INSERT INTO team_members VALUES (?,?,?)').run(id, email, 'admin');
		return { project: id, secret: issue('session', id, email, 7 * day) };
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
		redeem,
		member,
		change: db.transaction(change),
		members: (project) =>
			db.prepare('SELECT email,role FROM team_members WHERE project=? ORDER BY email').all(project),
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
