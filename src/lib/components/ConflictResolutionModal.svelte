<!--
	ConflictResolutionModal.svelte — per-file and bulk resolution modal for
	remote branch sync conflicts.

	Surfaces every conflicting file from `CommitQueueStore.conflicts` with a
	toggleable side-by-side Local vs Remote content preview and explicit
	"Keep mine" / "Keep theirs" actions.
-->
<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import X from '@lucide/svelte/icons/x';
	import { Alert, Badge, Button, Modal } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import type { ConflictItem } from '$lib/services/conflict-resolver';

	type Props = {
		open: boolean;
		conflicts: readonly ConflictItem[];
		busy?: boolean;
		onresolve: (path: string, resolution: 'keep_mine' | 'keep_theirs') => void;
		onresolveall: (resolution: 'keep_mine' | 'keep_theirs') => void;
		onclose: () => void;
	};

	let { open, conflicts, busy = false, onresolve, onresolveall, onclose }: Props = $props();

	let collapsedPaths = new SvelteSet<string>();

	$effect(() => {
		if (!open) {
			collapsedPaths.clear();
		}
	});

	function togglePreview(path: string): void {
		if (collapsedPaths.has(path)) {
			collapsedPaths.delete(path);
		} else {
			collapsedPaths.add(path);
		}
	}
</script>

<Modal {open} {onclose} class="max-w-4xl">
	<div class="flex flex-col gap-5" data-testid="conflict-resolution-modal">
		<header class="flex items-start justify-between gap-3">
			<div class="flex flex-wrap items-center gap-2.5">
				<h2 class="text-xl font-bold tracking-tight text-foreground">
					{t('conflict.title')}
				</h2>
				{#if conflicts.length > 0}
					<Badge variant="warning" size="sm">
						{t('conflict.countBadge', { n: conflicts.length })}
					</Badge>
				{/if}
			</div>
			<button
				type="button"
				class="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none"
				onclick={onclose}
				disabled={busy}
				aria-label={t('conflict.closeAria')}
			>
				<X class="h-4 w-4" aria-hidden="true" />
			</button>
		</header>

		<Alert variant="warning">
			{t('conflict.description')}
		</Alert>

		{#if conflicts.length > 1}
			<div
				class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/60 px-4 py-3"
				data-testid="conflict-bulk-actions"
			>
				<span class="text-sm font-medium text-foreground">
					{t('conflict.bulkLabel')}
				</span>
				<div class="flex flex-wrap items-center gap-2">
					<Button
						variant="outline"
						size="sm"
						disabled={busy}
						onclick={() => onresolveall('keep_theirs')}
						data-testid="conflict-keep-all-theirs"
					>
						{t('conflict.keepAllTheirs')}
					</Button>
					<Button
						variant="primary"
						size="sm"
						disabled={busy}
						loading={busy}
						onclick={() => onresolveall('keep_mine')}
						data-testid="conflict-keep-all-mine"
					>
						{t('conflict.keepAllMine')}
					</Button>
				</div>
			</div>
		{/if}

		{#if conflicts.length === 0}
			<p class="py-6 text-center text-sm text-muted-foreground">
				{t('conflict.empty')}
			</p>
		{:else}
			<ul class="flex flex-col gap-4">
				{#each conflicts as conflict (conflict.path)}
					{@const previewVisible = !collapsedPaths.has(conflict.path)}
					<li
						class="flex flex-col gap-3 rounded-xl border border-border bg-surface/30 p-4"
						data-testid="conflict-item"
					>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div class="flex min-w-0 flex-wrap items-center gap-2">
								<span class="font-mono text-sm font-semibold break-all text-foreground">
									{conflict.path}
								</span>
								{#if conflict.isDelete}
									<Badge variant="error" size="sm">{t('conflict.badgeDelete')}</Badge>
								{:else if !conflict.remoteSha}
									<Badge variant="warning" size="sm">{t('conflict.badgeRemoteDeleted')}</Badge>
								{:else}
									<Badge variant="neutral" size="sm">{t('conflict.badgeModified')}</Badge>
								{/if}
							</div>

							<Button
								variant="ghost"
								size="sm"
								onclick={() => togglePreview(conflict.path)}
								aria-expanded={previewVisible}
							>
								{previewVisible ? t('conflict.hidePreview') : t('conflict.showPreview')}
							</Button>
						</div>

						{#if previewVisible}
							<div class="grid grid-cols-1 gap-3 md:grid-cols-2">
								<div class="flex min-w-0 flex-col gap-1.5">
									<span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
										{t('conflict.localLabel')}
									</span>
									{#if conflict.isDelete}
										<div
											class="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground italic"
										>
											{t('conflict.deletedLocally')}
										</div>
									{:else}
										<pre
											class="max-h-60 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-xs break-words whitespace-pre-wrap text-foreground">{conflict.localContent}</pre>
									{/if}
								</div>

								<div class="flex min-w-0 flex-col gap-1.5">
									<span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
										{t('conflict.remoteLabel')}
									</span>
									{#if !conflict.remoteSha && !conflict.remoteContent}
										<div
											class="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground italic"
										>
											{t('conflict.deletedRemotely')}
										</div>
									{:else}
										<pre
											class="max-h-60 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-xs break-words whitespace-pre-wrap text-foreground">{conflict.remoteContent}</pre>
									{/if}
								</div>
							</div>
						{/if}

						<div class="flex flex-wrap items-center justify-end gap-2 pt-1">
							<Button
								variant="outline"
								size="sm"
								disabled={busy}
								onclick={() => onresolve(conflict.path, 'keep_theirs')}
								data-testid="conflict-keep-theirs"
							>
								{t('conflict.keepTheirs')}
							</Button>
							<Button
								variant="primary"
								size="sm"
								disabled={busy}
								loading={busy}
								onclick={() => onresolve(conflict.path, 'keep_mine')}
								data-testid="conflict-keep-mine"
							>
								{t('conflict.keepMine')}
							</Button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}

		<footer class="flex items-center justify-end border-t border-border pt-4">
			<Button variant="ghost" size="sm" disabled={busy} onclick={onclose}>
				{t('conflict.cancel')}
			</Button>
		</footer>
	</div>
</Modal>
