<!--
	FilterUrlSync.svelte — render-less URL ↔ filter store bridge (sub-phase 6I
	+ 7D). On mount: parse `window.location.search` → `filter.set` when non-empty.
	On every filter change: debounce 100 ms → `history.replaceState`. The
	write is skipped when `ui.settingsOpen === true` so the user can configure
	the app without the URL drifting behind their back.
	On `popstate`: re-parse the URL into the store.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { getStores } from '$lib/state';
	import type { FilterState } from '$lib/state';

	const { filter, ui } = getStores();
	const DEBOUNCE_MS = 100;

	let timer: ReturnType<typeof setTimeout> | null = null;
	let lastFilterJson = '';
	// The $effect runs once on mount to register its dependencies; we
	// must NOT write to the URL on that initial run (would overwrite the
	// query the user just landed with). After the first run we treat
	// every change as a user-driven filter mutation and debounce-write.
	let isFirstRun = true;

	function syncFromUrl(includeEmpty = false): void {
		if (timer !== null) {
			clearTimeout(timer);
			timer = null;
		}
		const params = new URLSearchParams(window.location.search);
		if (!includeEmpty && params.size === 0) return;
		filter.parse(params);
		lastFilterJson = JSON.stringify(filter.filter);
	}

	onMount(() => {
		syncFromUrl();
		const onPopState = (): void => syncFromUrl(true);
		window.addEventListener('popstate', onPopState);
		return () => {
			window.removeEventListener('popstate', onPopState);
			if (timer !== null) clearTimeout(timer);
		};
	});

	$effect(() => {
		// Read the settings flag up front so the effect depends on it
		// (Svelte 5 re-runs the effect when the value changes).
		const settingsOpen = ui.settingsOpen;
		const currentJson = JSON.stringify(filter.filter as FilterState);
		if (isFirstRun) {
			isFirstRun = false;
			lastFilterJson = currentJson;
			return;
		}
		if (currentJson === lastFilterJson) return;
		lastFilterJson = currentJson;
		if (settingsOpen) {
			// The user is configuring the app; skip URL drift. The
			// in-memory filter is the source of truth until the panel
			// closes again.
			return;
		}
		if (timer !== null) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = null;
			const query = filter.serialize().toString();
			const nextSearch = query ? `?${query}` : '';
			if (nextSearch === window.location.search) return;
			const next = (nextSearch || window.location.pathname) + window.location.hash;
			history.replaceState(history.state, '', next);
		}, DEBOUNCE_MS);
	});
</script>
