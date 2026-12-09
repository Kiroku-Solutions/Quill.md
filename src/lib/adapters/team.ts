import type { RepoProvider, RemoteFile } from './providers/types';
import { t } from '../ui/strings';
export type TeamRole = 'reader' | 'editor' | 'admin';
export interface TeamMember {
	branch: string;
	issueRoot: string | null;
	project: string;
	repository: string;
	role: TeamRole;
	email: string;
}
export interface TeamSnapshot {
	sha: string;
	files: RemoteFile[];
	member: TeamMember;
}
export interface TeamAuditEntry {
	time: number;
	actor: string;
	action: string;
	result: number;
	commitSha: string | null;
}
export function teamProxyOrigin(): string {
	return (import.meta.env?.VITE_TEAM_PROXY_URL ?? '').trim().replace(/\/+$/, '');
}
export function teamWsUrl(): string {
	const base = teamProxyOrigin();
	if (base) {
		return (
			base.replace(/^https?:\/\//i, (m) => (m.toLowerCase() === 'http://' ? 'ws://' : 'wss://')) +
			'/team-ws'
		);
	}
	return 'wss://' + location.host + '/team-ws';
}
export async function teamRequest<T>(path: string, data?: unknown): Promise<T> {
	const base = teamProxyOrigin();
	const response = await fetch(base + '/api/team/' + path, {
		method: data === undefined ? 'GET' : 'POST',
		credentials: base ? 'include' : 'same-origin',
		cache: 'no-store',
		redirect: 'error',
		...(data === undefined
			? {}
			: { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
	});
	if (!response.ok)
		throw Object.assign(
			new Error(
				t(
					response.status === 403
						? 'team.denied'
						: response.status === 409
							? 'team.conflict'
							: response.status === 429
								? 'team.rateLimited'
								: 'team.failed'
				)
			),
			{ status: response.status }
		);
	return response.json();
}
export async function teamProjects(): Promise<{
	projects: TeamMember[];
	setupKeyRequired: boolean;
}> {
	const base = teamProxyOrigin();
	const response = await fetch(base + '/api/team/projects', {
		method: 'GET',
		credentials: base ? 'include' : 'same-origin',
		cache: 'no-store',
		redirect: 'error'
	});
	if (!response.ok) throw new Error(t('team.failed'));
	const data = await response.json();
	if (!Array.isArray(data)) throw new Error(t('team.failed'));
	return {
		projects: data,
		setupKeyRequired: response.headers.get('x-quill-setup-key') === 'required'
	};
}
export const teamSnapshot = (id: string) =>
	teamRequest<TeamSnapshot>(encodeURIComponent(id) + '/snapshot', {});
export function teamQueueProvider(
	id: string
): Pick<RepoProvider, 'commitBatch' | 'getBranch' | 'fetchAll'> {
	let latest: TeamSnapshot;
	return {
		commitBatch: ({ changes, parentSha, message, branch }) =>
			teamRequest(encodeURIComponent(id) + '/commit', {
				changes,
				parentSha,
				message,
				expectedBranch: branch
			}),
		async getBranch() {
			latest = await teamSnapshot(id);
			return { sha: latest.sha, treeSha: '' };
		},
		async fetchAll() {
			return latest.files;
		}
	};
}
