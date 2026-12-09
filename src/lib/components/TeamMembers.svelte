<script lang="ts">
	import { Alert, Button } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { teamRequest, type TeamMember, type TeamRole } from '$lib/adapters/team';
	let { project }: { project: string } = $props();
	let members = $state<Pick<TeamMember, 'email' | 'role'>[]>([]);
	let email = $state('');
	let role = $state<TeamRole>('reader');
	let token = $state('');
	let invite = $state('');
	let error = $state('');
	let notice = $state('');
	let busy = $state(false);
	const roles: TeamRole[] = ['reader', 'editor', 'admin'];
	const field = 'min-h-11 rounded border border-border bg-background px-3';
	async function manage(action: string, data: Record<string, unknown> = {}) {
		if (busy) return;
		busy = true;
		error = '';
		notice = '';
		invite = '';
		try {
			if (action === 'invite') {
				const result = await teamRequest<{ key: string }>(project + '/invite', data);
				invite = location.origin + '/#team-invite=' + result.key;
			} else if (action !== 'members') {
				await teamRequest(project + '/' + action, data);
				notice = t('team.saved');
			}
			members = await teamRequest(project + '/members', {});
		} catch (cause) {
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			busy = false;
			token = '';
		}
	}
</script>

<details
	class="m-3 rounded border border-border p-3"
	ontoggle={(e) => {
		if (e.currentTarget.open) void manage('members');
	}}
>
	<summary class="cursor-pointer font-medium">{t('team.members')}</summary>
	<div class="mt-3 grid gap-4">
		{#each members as member (member.email)}
			<div class="flex flex-wrap items-center gap-2">
				<span>{member.email}</span>
				<select
					class={field}
					aria-label={t('team.role') + ' ' + member.email}
					disabled={busy}
					value={member.role}
					onchange={(e) => manage('member', { email: member.email, role: e.currentTarget.value })}
				>
					{#each roles as choice (choice)}<option value={choice}>{t('team.' + choice)}</option
						>{/each}
				</select>
				<Button
					variant="outline"
					disabled={busy}
					onclick={() => manage('member', { email: member.email, role: null })}
					>{t('team.revoke')}</Button
				>
			</div>
		{/each}
		<form
			class="flex flex-wrap items-end gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void manage('invite', { email, role });
			}}
		>
			<label class="grid gap-1"
				>{t('team.email')}<input class={field} bind:value={email} type="email" required /></label
			>
			<label class="grid gap-1"
				>{t('team.role')}<select class={field} bind:value={role}
					>{#each roles as choice (choice)}<option value={choice}>{t('team.' + choice)}</option
						>{/each}</select
				></label
			>
			<Button type="submit" disabled={busy}>{t('team.invite')}</Button>
		</form>
		{#if invite}<label class="grid gap-1"
				>{t('team.link')}<input
					class={field}
					readonly
					value={invite}
					onfocus={(e) => e.currentTarget.select()}
				/></label
			>{/if}
		<form
			class="flex flex-wrap items-end gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void manage('credential', { token });
			}}
		>
			<label class="grid gap-1"
				>{t('team.credential')}<input
					class={field}
					bind:value={token}
					type="password"
					autocomplete="off"
					required
				/></label
			>
			<Button type="submit" variant="outline" disabled={busy}>{t('team.rotate')}</Button>
		</form>
		{#if error}<Alert variant="error">{error}</Alert>{/if}
		{#if notice}<p role="status">{notice}</p>{/if}
	</div>
</details>
