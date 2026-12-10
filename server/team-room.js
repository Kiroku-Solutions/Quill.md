import { TeamError } from './team-access.js';
import { sessions } from './team-http.js';
import { allowedPath } from './team-git.js';

function headerValue(headers, name) {
	if (!headers) return '';
	if (typeof headers.get === 'function') return headers.get(name) ?? '';
	const value = headers[name.toLowerCase()];
	return Array.isArray(value) ? value.join('; ') : String(value ?? '');
}

export function roomMember(team, room, headers) {
	if (!team || headerValue(headers, 'origin') !== team.origin) throw new TeamError(403);
	const cookie = headerValue(headers, 'cookie');

	// Read-only authenticated probe room for Settings "Test connection" in Team Proxy mode.
	const probeMatch = /^team\/([a-f0-9-]{36})\/__probe__$/.exec(room);
	if (probeMatch) {
		const member = team.access.member(probeMatch[1], sessions(cookie)[probeMatch[1]]);
		if (!member || !team.vault.has(member.repository)) throw new TeamError(403);
		return { ...member, role: 'reader', isProbe: true };
	}

	const match = /^team\/([a-f0-9-]{36})\/([^/]+)\/[a-f0-9]{64}\/(.+)$/.exec(room);
	if (!match || !allowedPath('editor', match[3])) throw new TeamError(403);
	const member = team.access.member(match[1], sessions(cookie)[match[1]]);
	if (
		!member ||
		encodeURIComponent(member.branch) !== match[2] ||
		!allowedPath('editor', match[3], member.issueRoot) ||
		!team.vault.has(member.repository)
	)
		throw new TeamError(403);
	return member;
}
