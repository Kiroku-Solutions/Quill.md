import { createHash, timingSafeEqual } from 'node:crypto';
import { sharedPath, validBranch, validRoot } from './team-paths.js';
import { projectCredential } from './project-auth.js';
import { TeamError, roles, sessionMaxAge } from './team-access.js';
import { withProjectGit, allowedPath } from './team-git.js';
const prefix = '__Host-quill-';
const secretHash = (v) => createHash('sha256').update(String(v)).digest();
function secretMatches(provided, expected) {
	return (
		typeof provided === 'string' &&
		provided.length > 0 &&
		timingSafeEqual(secretHash(provided), secretHash(expected))
	);
}
export function sessions(header = '') {
	return Object.fromEntries(
		header
			.split(';')
			.map((v) => v.trim().split('='))
			.filter(([name]) => name.startsWith(prefix))
			.map(([name, key]) => [name.slice(prefix.length), key])
	);
}
async function body(req) {
	let bytes = 0;
	const chunks = [];
	for await (const chunk of req) {
		bytes += chunk.length;
		if (bytes > 4 * 1024 * 1024) throw new TeamError(413);
		chunks.push(chunk);
	}
	try {
		const value = JSON.parse(Buffer.concat(chunks).toString());
		if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();
		return value;
	} catch {
		throw new TeamError(400);
	}
}
export function teamHandler({
	origin,
	access,
	vault,
	setupSecret = '',
	sendEmail,
	sync = withProjectGit,
	onChange = () => {}
}) {
	const redeemAttempts = new Map();
	const emailAttempts = new Map();
	const verificationAttempts = new Map();
	const exposedHeaders = [
		...(setupSecret ? ['X-Quill-Setup-Key'] : []),
		...(sendEmail ? ['X-Quill-Email-Login'] : [])
	];
	function rateLimit(req, attempts, limit) {
		const ip = String(
			req.headers['cf-connecting-ip'] ??
				req.headers['x-forwarded-for'] ??
				req.socket?.remoteAddress ??
				'unknown'
		)
			.split(',')[0]
			.trim();
		const now = Date.now();
		const recent = (attempts.get(ip) ?? []).filter((ts) => now - ts < 60000);
		if (recent.length >= limit) throw new TeamError(429);
		if (attempts.size >= 2000 && !attempts.has(ip)) {
			for (const [address, timestamps] of attempts) {
				if (now - timestamps.at(-1) >= 60000) attempts.delete(address);
			}
			if (attempts.size >= 2000) throw new TeamError(429);
		}
		recent.push(now);
		attempts.set(ip, recent);
	}
	function emailLink(to, key, purpose, language) {
		return sendEmail({ to, purpose, language, link: origin + '/#team-email=' + key });
	}
	return async (req, res) => {
		let actor, project, action, commit, target;
		const reqOrigin = req.headers.origin;
		const cors =
			reqOrigin === origin
				? {
						'Access-Control-Allow-Origin': origin,
						'Access-Control-Allow-Credentials': 'true',
						...(exposedHeaders.length
							? { 'Access-Control-Expose-Headers': exposedHeaders.join(', ') }
							: {}),
						'Cross-Origin-Resource-Policy': 'same-site',
						Vary: 'Origin'
					}
				: { Vary: 'Origin' };
		const cookie = (id, value, age) =>
			res.setHeader(
				'Set-Cookie',
				prefix + id + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + age
			);
		try {
			const parts = req.url.split('/');
			if (parts[1] !== 'api' || parts[2] !== 'team' || parts.length > 5) throw new TeamError(404);
			if (req.method === 'OPTIONS') {
				if (reqOrigin !== origin) throw new TeamError(403);
				res.writeHead(204, {
					...cors,
					'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
					'Access-Control-Allow-Headers': 'Content-Type',
					'Access-Control-Max-Age': '600'
				});
				res.end();
				return;
			}
			const keys = sessions(req.headers.cookie);
			let result = {};
			if (req.method === 'GET' && req.url === '/api/team/projects') {
				if (reqOrigin && reqOrigin !== origin) throw new TeamError(403);
				if (setupSecret) res.setHeader('X-Quill-Setup-Key', 'required');
				if (sendEmail) res.setHeader('X-Quill-Email-Login', 'enabled');
				result = Object.entries(keys)
					.map(([id, key]) => access.member(id, key))
					.filter(Boolean);
			} else {
				if (req.method !== 'POST') throw new TeamError(405);
				if (reqOrigin !== origin) throw new TeamError(403);
				if (req.headers['content-type']?.split(';')[0] !== 'application/json')
					throw new TeamError(415);
				const data = await body(req);
				if (req.url === '/api/team/connect') {
					if (setupSecret && !secretMatches(data.setupSecret, setupSecret))
						throw new TeamError(403);
					const repository = typeof data.repository === 'string' ? data.repository.trim() : '';
					const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
					const branch =
						typeof data.branch === 'string' && data.branch.trim() ? data.branch.trim() : 'quill-md';
					const root =
						typeof data.issueRoot === 'string' && data.issueRoot.trim()
							? data.issueRoot.trim()
							: null;
					const token = typeof data.token === 'string' ? data.token.trim() : '';
					if (
						!/^https:\/\/(?:github\.com|gitlab\.com)\/[\w-][\w.-]*\/[\w-][\w.-]*$/.test(
							repository
						) ||
						repository.endsWith('.git') ||
						!email ||
						email.length > 254 ||
						!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
						!validBranch(branch) ||
						(root !== null && !validRoot(root)) ||
						!token ||
						token.startsWith('github-app:') ||
						token.length > 4096 ||
						/\s/.test(token)
					)
						throw new TeamError(400);
					if (access.exists(repository)) throw new TeamError(409);
					// Verify the caller's token actually has access to the repository before persisting.
					await sync(repository, token, () => ({ ok: true }), branch);
					const session = access.connect(repository, email, branch, root);
					vault.set(repository, token);
					actor = { email };
					project = session.project;
					action = 'connect';
					cookie(session.project, session.secret, sessionMaxAge);
					result = { project: session.project };
				} else if (req.url === '/api/team/redeem') {
					rateLimit(req, redeemAttempts, 20);
					const session = access.redeem(data.key);
					if (!session) throw new TeamError(403);
					actor = access.member(session.project, session.secret);
					project = session.project;
					action = session.kind === 'device' ? 'device.redeem' : 'redeem';
					cookie(session.project, session.secret, sessionMaxAge);
					result = { project: session.project };
				} else if (req.url === '/api/team/login-link') {
					if (!sendEmail) throw new TeamError(503);
					rateLimit(req, emailAttempts, 5);
					const repository =
						typeof data.repository === 'string'
							? data.repository
									.trim()
									.replace(/\/+$/, '')
									.replace(/\.git$/i, '')
							: '';
					const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
					const linkKey =
						repository.length <= 512 && email.length <= 254
							? access.loginEmailLink(repository, email)
							: null;
					if (linkKey) {
						void Promise.resolve()
							.then(() => emailLink(email, linkKey, 'login', data.language))
							.catch(() => console.error('[quill] Sign-in email delivery failed'));
					}
				} else if (req.url === '/api/team/email-link') {
					if (!sendEmail) throw new TeamError(503);
					rateLimit(req, redeemAttempts, 20);
					const session = access.redeemEmailLink(data.key, keys);
					if (!session) throw new TeamError(403);
					({ project } = session);
					actor = { email: session.email };
					action = session.kind;
					if (session.secret) cookie(project, session.secret, sessionMaxAge);
					result = { project };
				} else {
					[, , , project, action] = parts;
					const key = keys[project];
					const current = () => {
						const member = access.member(project, key);
						if (!member) throw new TeamError(403);
						return member;
					};
					const renew = () => {
						const expires = access.renewSession(project, key);
						cookie(project, key, sessionMaxAge);
						return expires;
					};
					actor = current();
					if (action === 'logout') {
						access.logout(key);
						cookie(project, '', 0);
						onChange();
					} else if (action === 'session') {
						result = { sessionExpiresAt: renew() };
					} else if (action === 'link-device') {
						result = { key: access.linkDevice(project, actor.email), expiresInSeconds: 600 };
					} else if (action === 'snapshot' || action === 'commit') {
						const check = () => {
							const member = current();
							if (member.branch !== actor.branch) throw new TeamError(403);
							if (action === 'commit') {
								if (member.role === 'reader' || data.expectedBranch !== member.branch)
									throw new TeamError(403);
								if (
									!Array.isArray(data.changes) ||
									!data.changes.length ||
									data.changes.length > 1000 ||
									!/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(data.parentSha) ||
									typeof data.message !== 'string' ||
									!data.message.trim() ||
									data.message.length > 4096
								)
									throw new TeamError(400);
								for (const change of data.changes) {
									if (!change || !allowedPath(member.role, change.path, member.issueRoot))
										throw new TeamError(403);
									if (!(
										change.action === 'delete' ||
										(change.action === 'upsert' && typeof change.content === 'string')
									))
										throw new TeamError(400);
								}
							}
							return member;
						};
						check();
						const token = vault.get(actor.repository);
						if (!token) throw new TeamError(503);
						const credential = await projectCredential(
							actor.repository,
							token,
							action === 'snapshot' ? 'read' : 'write'
						);
						result = await sync(
							actor.repository,
							credential,
							(git) =>
								action === 'snapshot'
									? git.snapshot(actor.issueRoot)
									: git.commit(data.parentSha, data.changes, data.message, actor.email, check),
							actor.branch
						);
						if (action === 'snapshot') {
							const member = check();
							result = {
								...result,
								files: result.files.filter((file) => sharedPath(file.path, member.issueRoot)),
								member: {
									...member,
									sessionExpiresAt: renew(),
									emailLoginAvailable: Boolean(sendEmail)
								}
							};
						} else commit = result.commitSha;
					} else {
						if (actor.role !== 'admin') throw new TeamError(403);
						if (action === 'members') result = access.members(project);
						else if (action === 'audit') result = access.auditLog(project, data.limit);
						else if (action === 'verify-email') {
							if (!sendEmail) throw new TeamError(503);
							rateLimit(req, verificationAttempts, 5);
							const linkKey = access.verifyEmailLink(project, key);
							if (linkKey) await emailLink(actor.email, linkKey, 'verify', data.language);
						} else if (action === 'invite' || action === 'member') {
							const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
							if (!(roles.includes(data.role) || (action === 'member' && data.role === null)))
								throw new TeamError(400);
							if (data.allowMultiDevice !== undefined && typeof data.allowMultiDevice !== 'boolean')
								throw new TeamError(400);
							const multiFlag =
								typeof data.allowMultiDevice === 'boolean'
									? ` multi-device:${data.allowMultiDevice ? 'on' : 'off'}`
									: '';
							target =
								email + ' ' + (data.role ?? 'revoked') + (data.role === null ? '' : multiFlag);
							if (action === 'invite')
								result = { key: access.invite(project, email, data.role, data.allowMultiDevice) };
							else access.change(project, email, data.role, data.allowMultiDevice);
							onChange();
						} else if (action === 'credential') {
							if (
								typeof data.token !== 'string' ||
								!data.token ||
								data.token.startsWith('github-app:') ||
								data.token.length > 4096 ||
								/\s/.test(data.token)
							)
								throw new TeamError(400);
							vault.set(actor.repository, data.token);
						} else throw new TeamError(404);
					}
				}
			}
			if (actor && action !== 'members' && action !== 'audit' && action !== 'session')
				access.audit(project, actor.email, target ? action + ' ' + target : action, 200, commit);
			res.writeHead(200, {
				...cors,
				'Content-Type': 'application/json',
				'Cache-Control': 'no-store',
				'X-Content-Type-Options': 'nosniff'
			});
			res.end(JSON.stringify(result));
		} catch (err) {
			const status = err instanceof TeamError ? err.status : 500;
			if (actor) access.audit(project, actor.email, action, status);
			res.writeHead(status, { ...cors, 'Cache-Control': 'no-store' });
			res.end();
		}
	};
}
