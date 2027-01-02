<script lang="ts">
	import { getStores } from '$lib/state';
	import { t } from '$lib/ui/strings';
	import { Badge, Card } from '$lib/ui';
	import FolderOpen from '@lucide/svelte/icons/folder-open';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import FileText from '@lucide/svelte/icons/file-text';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import AlertTriangle from '@lucide/svelte/icons/alert-triangle';
	import { buildBasicIdMap, formatBasicIssueId, sortByBasicIssueId } from '$lib/ui/issue-id';

	const { issues, editor } = getStores();
	const basicIds = $derived(buildBasicIdMap(issues.issues));

	type GroupTab = 'epic' | 'use-case';
	let activeTab = $state<GroupTab>('epic');

	// List of all issues
	const allIssues = $derived(sortByBasicIssueId(issues.issues, basicIds).map((li) => li.issue));

	// Grouping logic for Epics
	const epics = $derived(allIssues.filter((i) => i.fields.issueType === 'epic'));
	// Grouping logic for Use Cases
	const useCases = $derived(allIssues.filter((i) => i.fields.issueType === 'use-case'));
	// List of User Stories
	const stories = $derived(allIssues.filter((i) => i.fields.issueType === 'user-story'));

	// Helper to find stories linked to an Epic
	function getEpicStories(epicId: string) {
		return stories.filter((story) => {
			const linksToEpic = story.fields.relations.some((r) => r.id === epicId);
			const epicLinksToStory = epics
				.find((e) => e.id === epicId)
				?.fields.relations.some((r) => r.id === story.id);
			return linksToEpic || epicLinksToStory;
		});
	}

	// Helper to find stories linked to a Use Case
	function getUseCaseStories(useCaseId: string) {
		return stories.filter((story) => {
			const linksToUseCase = story.fields.relations.some((r) => r.id === useCaseId);
			const useCaseLinksToStory = useCases
				.find((uc) => uc.id === useCaseId)
				?.fields.relations.some((r) => r.id === story.id);
			return linksToUseCase || useCaseLinksToStory;
		});
	}

	// Unparented stories (not linked to any Epic or Use Case)
	const unparentedStories = $derived(
		stories.filter((story) => {
			const hasEpicParent = epics.some((epic) => {
				const linksToEpic = story.fields.relations.some((r) => r.id === epic.id);
				const epicLinksToStory = epic.fields.relations.some((r) => r.id === story.id);
				return linksToEpic || epicLinksToStory;
			});
			const hasUseCaseParent = useCases.some((uc) => {
				const linksToUseCase = story.fields.relations.some((r) => r.id === uc.id);
				const useCaseLinksToStory = uc.fields.relations.some((r) => r.id === story.id);
				return linksToUseCase || useCaseLinksToStory;
			});
			return !hasEpicParent && !hasUseCaseParent;
		})
	);

	function openIssue(id: string): void {
		editor.open(id);
	}

	let currentPage = $state(1);
	const pageSize = 10;

	import { untrack } from 'svelte';
	$effect(() => {
		// Reset page on tab change
		void activeTab;
		untrack(() => {
			currentPage = 1;
		});
	});

	const activeItems = $derived(activeTab === 'epic' ? epics : useCases);
	const totalPages = $derived(Math.max(1, Math.ceil(activeItems.length / pageSize)));

	const paginatedEpics = $derived(
		epics.slice((currentPage - 1) * pageSize, currentPage * pageSize)
	);
	const paginatedUseCases = $derived(
		useCases.slice((currentPage - 1) * pageSize, currentPage * pageSize)
	);
</script>

{#snippet storyRow(story: import('$lib/types').Issue)}
	<button
		type="button"
		onclick={() => openIssue(story.id)}
		class="flex min-h-11 w-full cursor-pointer flex-col items-start gap-2 rounded-md px-2 py-3 text-left transition-colors duration-[var(--motion-fast)] hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between sm:px-3"
	>
		<span class="flex w-full min-w-0 flex-1 items-center gap-2">
			<BookOpen class="h-3.5 w-3.5 shrink-0 text-primary/70" aria-hidden="true" />
			<span class="shrink-0 font-mono text-xs font-semibold text-muted-foreground tabular-nums"
				>#{formatBasicIssueId(story.id, basicIds)}</span
			>
			<span class="min-w-0 truncate text-sm text-foreground">{story.fields.title}</span>
		</span>
		<span class="flex shrink-0 flex-wrap items-center gap-2 pl-5.5 sm:gap-3 sm:pl-0">
			{#if story.customFields.story_points}
				<span
					class="rounded bg-muted px-2 py-0.5 text-xs font-bold text-foreground tabular-nums sm:text-[10px]"
				>
					{story.customFields.story_points}
					{t('sprint.pointsUnit')}
				</span>
			{/if}
			{#if story.customFields.priority}
				<span
					class="rounded px-1.5 py-0.5 text-xs font-bold uppercase sm:text-[10px] {story
						.customFields.priority === 'alta' || story.customFields.priority === 'high'
						? 'bg-error/15 text-error'
						: story.customFields.priority === 'media' || story.customFields.priority === 'medium'
							? 'bg-warning/25 text-foreground'
							: 'bg-muted text-muted-foreground'}"
				>
					{story.customFields.priority}
				</span>
			{/if}
			<span class="rounded bg-success/20 px-2 py-0.5 text-xs font-semibold text-foreground">
				{story.fields.status}
			</span>
			<ChevronRight class="hidden h-4 w-4 text-muted-foreground/50 sm:block" aria-hidden="true" />
		</span>
	</button>
{/snippet}

<div class="flex flex-col gap-6 p-4 sm:p-6" data-testid="backlog-view">
	<!-- Tab Bar -->
	<div class="flex items-center gap-2 border-b border-border sm:gap-4">
		<button
			type="button"
			class="-mb-[1px] min-h-11 cursor-pointer border-b-2 px-4 py-2 font-sans text-sm font-semibold transition-colors sm:min-h-0 {activeTab ===
			'epic'
				? 'border-primary text-primary'
				: 'border-transparent text-muted-foreground hover:text-foreground'}"
			onclick={() => (activeTab = 'epic')}
		>
			{t('backlogView.tabEpic')}
		</button>
		<button
			type="button"
			class="-mb-[1px] min-h-11 cursor-pointer border-b-2 px-4 py-2 font-sans text-sm font-semibold transition-colors sm:min-h-0 {activeTab ===
			'use-case'
				? 'border-primary text-primary'
				: 'border-transparent text-muted-foreground hover:text-foreground'}"
			onclick={() => (activeTab = 'use-case')}
		>
			{t('backlogView.tabUseCase')}
		</button>
	</div>

	<!-- Backlog Tree Content -->
	<div class="flex flex-col gap-6">
		{#if activeTab === 'epic'}
			{#each paginatedEpics as epic (epic.id)}
				{@const related = getEpicStories(epic.id)}
				<Card
					compact
					class="transition-all duration-[var(--motion-base)] hover:border-primary/30 sm:p-6"
				>
					<div class="flex flex-col gap-3">
						<!-- Epic Header -->
						<div class="border-b border-border/40 pb-3">
							<button
								type="button"
								onclick={() => openIssue(epic.id)}
								class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left hover:opacity-85 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:min-h-0"
							>
								<span class="flex min-w-0 items-center gap-2">
									<span class="shrink-0 rounded bg-primary/10 p-1.5 text-primary">
										<FolderOpen class="h-4 w-4" aria-hidden="true" />
									</span>
									<span class="truncate font-display font-semibold text-foreground tabular-nums">
										#{formatBasicIssueId(epic.id, basicIds)} · {epic.fields.title}
									</span>
								</span>
								<Badge variant="primary" size="sm" class="shrink-0">{epic.fields.status}</Badge>
							</button>
						</div>

						<!-- Stories List -->
						<div class="divide-y divide-border/50">
							{#if related.length === 0}
								<p class="px-2 py-2 text-xs text-muted-foreground italic">
									{t('backlogView.noStories')}
								</p>
							{:else}
								{#each related as story (story.id)}
									{@render storyRow(story)}
								{/each}
							{/if}
						</div>
					</div>
				</Card>
			{/each}
		{:else}
			{#each paginatedUseCases as uc (uc.id)}
				{@const related = getUseCaseStories(uc.id)}
				<Card
					compact
					class="transition-all duration-[var(--motion-base)] hover:border-primary/30 sm:p-6"
				>
					<div class="flex flex-col gap-3">
						<!-- Use Case Header -->
						<div class="border-b border-border/40 pb-3">
							<button
								type="button"
								onclick={() => openIssue(uc.id)}
								class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left hover:opacity-85 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:min-h-0"
							>
								<span class="flex min-w-0 items-center gap-2">
									<span class="shrink-0 rounded bg-primary/10 p-1.5 text-primary">
										<FileText class="h-4 w-4" aria-hidden="true" />
									</span>
									<span class="truncate font-display font-semibold text-foreground tabular-nums">
										#{formatBasicIssueId(uc.id, basicIds)} · {uc.fields.title}
									</span>
								</span>
								<Badge variant="primary" size="sm" class="shrink-0">{uc.fields.status}</Badge>
							</button>
						</div>

						<!-- Stories List -->
						<div class="divide-y divide-border/50">
							{#if related.length === 0}
								<p class="px-2 py-2 text-xs text-muted-foreground italic">
									{t('backlogView.noStories')}
								</p>
							{:else}
								{#each related as story (story.id)}
									{@render storyRow(story)}
								{/each}
							{/if}
						</div>
					</div>
				</Card>
			{/each}
		{/if}

		<!-- Unclassified Stories Section -->
		{#if unparentedStories.length > 0}
			<Card
				compact
				class="border-dashed border-border transition-all duration-[var(--motion-base)] hover:border-primary/30 sm:p-6"
			>
				<div class="flex flex-col gap-3">
					<div class="flex items-center gap-2 border-b border-border/40 pb-3">
						<span class="shrink-0 rounded bg-muted p-1.5 text-muted-foreground">
							<AlertTriangle class="h-4 w-4" aria-hidden="true" />
						</span>
						<h3 class="truncate font-display font-semibold text-muted-foreground">
							{t('backlogView.unparented')}
						</h3>
					</div>

					<div class="divide-y divide-border/50">
						{#each unparentedStories as story (story.id)}
							{@render storyRow(story)}
						{/each}
					</div>
				</div>
			</Card>
		{/if}

		{#if totalPages > 1}
			<div class="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
				<span class="text-muted-foreground tabular-nums">
					{t('list.pageCount', { page: currentPage, total: totalPages })}
				</span>
				<div class="flex items-center gap-2">
					<button
						type="button"
						class="min-h-11 rounded-md border border-border bg-background px-3 py-2 text-foreground transition-colors hover:bg-surface disabled:opacity-50 disabled:hover:bg-background sm:min-h-0 sm:py-1"
						disabled={currentPage <= 1}
						onclick={() => currentPage--}
					>
						{t('common.previous', { default: 'Previous' })}
					</button>
					<button
						type="button"
						class="min-h-11 rounded-md border border-border bg-background px-3 py-2 text-foreground transition-colors hover:bg-surface disabled:opacity-50 disabled:hover:bg-background sm:min-h-0 sm:py-1"
						disabled={currentPage >= totalPages}
						onclick={() => currentPage++}
					>
						{t('common.next', { default: 'Next' })}
					</button>
				</div>
			</div>
		{/if}
	</div>
</div>
