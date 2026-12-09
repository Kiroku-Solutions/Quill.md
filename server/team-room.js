import { TeamError } from './team-access.js';
import { sessions } from './team-http.js';
import { allowedPath } from './team-git.js';
export function roomMember(team, room, headers) {
	const match = /^team\/([a-f0-9-]{36})\/([^/]+)\/[a-f0-9]{64}\/(.+)$/.exec(room);
	if (!team || !match || headers.get('origin') !== team.origin || !allowedPath('editor', match[3]))
		throw new TeamError(403);
	const member = team.access.member(match[1], sessions(headers.get('cookie') ?? '')[match[1]]);
	if (
		!member ||
		encodeURIComponent(member.branch) !== match[2] ||
		!allowedPath('editor', match[3], member.issueRoot) ||
		!team.vault.has(member.repository)
	)
		throw new TeamError(403);
	return member;
}
