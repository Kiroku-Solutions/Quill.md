<script lang="ts">
	// This is a CSS-only component that injects global styles for y-codemirror.next remote cursors.
	// It is mounted by EditorPanel when collaboration is active.
</script>

<style>
	:global(.cm-wrapper .cm-ySelectionInfo) {
		position: absolute;
		top: -1.5em;
		left: -1px;
		font-size: 0.75rem;
		font-family: var(--font-sans);
		font-weight: 600;
		line-height: 1.2;
		user-select: none;
		color: white;
		padding: 2px 6px;
		border-radius: 5px;
		border-bottom-left-radius: 0;
		z-index: 10;
		opacity: 1;
		max-width: 9rem;
		overflow: hidden;
		text-overflow: ellipsis;
		background-image: linear-gradient(rgb(0 0 0 / 45%), rgb(0 0 0 / 45%));
		white-space: nowrap;
		pointer-events: none;
	}

	:global(.cm-wrapper .cm-ySelectionCaret) {
		position: relative;
		border-left: 2px solid;
		border-color: inherit;
		border-right: 0;
		margin-left: -1px;
		margin-right: -1px;
		box-sizing: border-box;
		display: inline-block;
		z-index: 10;
		pointer-events: none;
	}

	:global(.cm-wrapper .cm-ySelectionCaretDot) {
		display: none;
	}

	:global(.cm-ySelection) {
		opacity: 0.5;
		pointer-events: none;
	}
</style>
