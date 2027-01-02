import type { Params } from './types';

export const en = {
	team: {
		projects: 'Team projects',
		accept: 'Accept project invitation',
		members: 'Project access',
		reader: 'Reader',
		editor: 'Editor',
		admin: 'Administrator',
		role: 'Role',
		email: 'Member email',
		invite: 'Create sign-in link',
		link: 'Share this single-use link privately with this member. It expires in 24 hours.',
		revoke: 'Revoke access',
		credential: 'New project credential',
		rotate: 'Replace credential',
		saved: 'Changes saved.',
		denied: 'Access denied. Request a new invitation from the project administrator.',
		conflict: 'The project changed. Refresh and try again.',
		failed: 'The project service is unavailable. Try again.',
		setup: 'An administrator needs to initialize this project first.',
		connectTitle: 'Connect a repository for your team',
		connectRepo: 'Repository URL (GitHub or GitLab)',
		connectBranch: 'Quill branch',
		connectEmail: 'Admin email',
		connectToken: 'Repository access token (PAT)',
		connectSetupKey: 'Proxy setup key',
		connectSubmit: 'Connect & open project',
		connectConflict:
			'This repository is already connected. Ask its administrator for an invitation.',
		connectButton: 'Connect repository',
		loginAgain: 'Sign back in',
		alreadyConnected: 'This repository is already connected.',
		loginEmailHint: 'Enter the repository URL and your verified administrator email.',
		sendLoginLink: 'Send sign-in link',
		loginEmailSent:
			'If this email is verified for the project, a single-use link will arrive shortly.',
		emailLinkTitle: 'Continue to Quill',
		emailLinkHint: 'Confirm to use the single-use link from your email.',
		emailLinkConfirm: 'Continue with email link',
		emailLinkInvalid:
			'This link is no longer valid or needs your original browser. Request a new link or open it where you started verification.',
		verifyRecoveryEmail: 'Verify recovery email',
		verifyRecoveryHint: (params: Params) =>
			`Verify ${params.email} so you can recover administrator access by email after your session ends.`,
		verificationSent: 'Open the verification link from your email in this browser.',
		sessionExpires: (params: Params) => `Your Quill session expires on ${params.date}.`,
		sessionExpired: 'Your Quill session has expired.',
		connectHint:
			'Use a scoped PAT with repository read/write access. It is stored encrypted on the proxy.',
		connectRepoPlaceholder: 'https://github.com/owner/repo',
		connectEmailPlaceholder: 'you@company.com',
		projectsSubtitle: 'Open a shared repository without entering a PAT, or connect a new one.',
		projectsEmpty:
			'No shared repositories connected yet. Connect one, enter an access code, or open an invitation link.',
		projectsSearch: 'Filter repositories by name, branch, or role…',
		projectsNoMatch: 'No connected repositories match your filter.',
		inviteBannerTitle: 'You have a pending project invitation',
		inviteBannerBody: 'Accept to sign in securely and open the shared board.',
		tabMembers: 'Members',
		tabActivity: 'Activity',
		tabCredential: 'Credential',
		copyLink: 'Copy link',
		copied: 'Copied',
		inviteHeading: 'Invite a teammate',
		inviteSubtitle:
			'Generate a private single-use access code and link. Teammates do not need GitHub or GitLab access.',
		inviteCodeLabel: 'Access code (single-use, expires in 24 hours)',
		copyCode: 'Copy code',
		redeemButton: 'Use access code',
		redeemTitle: 'Join with an access code',
		redeemBody: 'Paste the single-use project code (or full invitation link) shared by your admin.',
		redeemInputLabel: 'Access code or invitation link',
		redeemPlaceholder: '8C62-7K4M9-P2XR8-TN3V6-W5YBC-4Z2HQ',
		rateLimited: 'Too many attempts. Wait a minute and try again.',
		allowMultiDevice: 'Allow multiple devices',
		allowMultiDeviceHint:
			'Lets this member generate 10-minute single-use codes to sign in on another device under their own email.',
		multiDeviceBadge: 'Multi-device',
		multiDeviceSingle: 'Single device',
		multiDeviceToggleAria: 'Toggle multi-device permission',
		linkDeviceButton: 'Link device',
		linkDeviceTitle: 'Link another device',
		linkDeviceSubtitle:
			'Generate a 10-minute single-use code to open this project on your laptop or another browser. Every change stays traced to your email.',
		linkDeviceCodeLabel: 'Device code (single-use, expires in 10 minutes)',
		linkDeviceLinkLabel: 'Or open this direct link on your other device:',
		linkDeviceRegenerate: 'Generate new code',
		linkDeviceIdentity: (params: Params) => `Signed in as ${params.email} (${params.role})`,
		membersHeading: 'Active members',
		membersEmpty: 'No members found.',
		activityHeading: 'Audit log',
		activitySubtitle:
			'Every commit, invite, role change, and live room session recorded by the proxy.',
		activityFilter: 'Filter by email, action, or commit…',
		activityEmpty: 'No recorded activity yet.',
		activityRefresh: 'Refresh',
		credentialHeading: 'Repository credential',
		credentialSubtitle:
			'Replace the encrypted PAT stored on the proxy without disconnecting your team.',
		manageSubtitle: 'Manage roles, inspect programmer activity, and rotate the project token.'
	},
	common: {
		viewLoadError: 'Could not load this view.',
		retryView: 'Retry',
		increaseZoom: 'Zoom in',
		decreaseZoom: 'Zoom out',
		remoteBranchMissing: (params: Params) =>
			`Branch “${params.branch}” does not exist. Choose an existing branch or open the repository in edit mode.`,
		save: 'Save',
		discard: 'Discard',
		close: 'Close',
		cancel: 'Cancel',
		refresh: 'Refresh',
		clear: 'Clear',
		forget: 'Forget',
		review: 'Review',
		dismiss: 'Dismiss',
		ok: 'OK',
		confirm: 'Confirm',
		apply: 'Apply',
		back: 'Back',
		previous: 'Previous',
		next: 'Next',
		loading: 'Loading…',
		empty: 'Empty',
		justNow: 'just now',
		all: 'All',
		required: 'required',
		delete: 'Delete',
		permanentDelete: 'permanently delete',
		lock: 'Lock Document',
		lockConfirm:
			'Are you sure you want to lock this document? It will become permanently immutable.',
		immutable: 'Immutable',
		trashDirectory: '.quill.md/.trash/',
		remoteSessionExpired: 'Remote session expired — sign in again to refresh.',
		issueCount: (params: Params) => `${params.n} item${params.n === 1 ? '' : 's'}`,
		dirtyCount: (params: Params) => `${params.n} dirty`,
		validationErrors: (params: Params) =>
			`${params.n} validation ${params.n === 1 ? 'error' : 'errors'}`,
		integrityReview: (params: Params) =>
			`${params.n} integrity ${params.n === 1 ? 'warning' : 'warnings'}`,
		fullscreen: 'Fullscreen',
		colorLabel: (params: Params) => `Color ${params.color}`,
		export: 'Export',
		exportGroup: 'Export group',
		exportAll: 'Export All'
	},

	app: {
		name: 'Quill.md',
		version: 'v0.0.1',
		description: 'Local-first web app for managing repository-stored issues.',
		homeAria: 'quill.md home',
		logoAlt: 'quill.md logo'
	},

	modeBadge: {
		local: 'Local',
		remote: 'Remote',
		remoteReadOnly: 'Read-only',
		setup: 'Setup',
		home: 'Home',
		firstRunSetup: 'First-run setup'
	},

	topbar: {
		remoteRepository: 'Remote repository',
		settingsTooltip: 'Settings',
		openSettings: 'Open settings',
		toggleMobileNav: 'Toggle mobile menu',
		ariaLabel: 'Primary navigation'
	},

	leftrail: {
		ariaLabel: 'Navigation',
		viewsHeading: 'Views',
		trackersHeading: 'Categories',
		planningHeading: 'Planning',
		filtersHeading: 'Filters',
		docsHeading: 'Documentation',
		view: {
			list: 'List',
			kanban: 'Kanban',
			gantt: 'Gantt',
			graph: 'Graph',
			backlog: 'Backlog',
			sprint: 'Sprint Planner',
			wiki: 'Wiki',
			adr: 'ADRs',
			todo: 'To-Do List',
			deploy: 'Deploy / CI',
			roles: 'Project access'
		},
		expandNav: 'Expand navigation',
		collapseNav: 'Collapse navigation',
		integrityBadge: (params: Params) =>
			`${params.n} integrity ${params.n === 1 ? 'warning' : 'warnings'}`,
		integrityReview: (params: Params) =>
			`Review ${params.n} integrity ${params.n === 1 ? 'warning' : 'warnings'}`,
		integrityAria: (params: Params) =>
			`${params.n} integrity ${params.n === 1 ? 'warning' : 'warnings'} — review`
	},

	integrity: {
		bannerBody: (params: Params) =>
			`${params.n} ${params.n === 1 ? 'file' : 'files'} modified outside quill.md — review before saving.`,
		editorWarning:
			'This file was modified outside quill.md. Review the contents before saving — id, relations, and section markers may have drifted.',
		dismissAria: 'Dismiss integrity warning'
	},

	home: {
		heroTitle: 'quill.md',
		heroSubtitle: 'Items that travel with your repo',
		chooseModeTitle: 'Open a folder or a Git repository',
		chooseModeAria: 'Choose a mode',
		openLocalTitle: 'Open a local folder',
		openLocalBody: 'Pick a folder on this device to view and edit your Markdown issues.',
		localPrivacy: 'Your files stay on this device',
		openLocalButton: 'Open local folder',
		openRemoteTitle: 'Open a remote repository',
		openRemoteBody:
			'Browse issues on GitHub or GitLab. In edit mode, saves are committed to the selected branch.',
		openRemoteButton: 'Open repository',
		remoteUrlLabel: 'Repository URL',
		remoteUrlPlaceholder: 'https://github.com/owner/repo',
		remoteBranchLabel: 'Branch',
		remoteBranchPlaceholder: 'quill-md',
		remoteOptions: 'Branch and token',
		checkingRemote: 'Checking repository access…',
		remoteUnsupported: 'Enter a repository URL from a supported Git provider.',
		remoteInvalid: 'Enter the full repository URL, including its owner or group.',
		remotePatLabel: 'Personal access token',
		remotePatPlaceholder: 'Paste your token',
		remotePatHelp: 'Required for this access mode. Stored for this browser tab’s session.',
		remoteOptionalPatHelp: 'Optional for public repositories in read-only mode.',
		remoteUninitialized:
			'This repository has no Quill.md configuration. Open it in edit mode with a token to set it up.',
		remotePatOptional: 'Public repository detected. PAT is optional (read-only mode).',
		remotePatWarning:
			'Without a token, loading is significantly slower due to API limits. Add a PAT for instant speeds.',
		accessModeLabel: 'Access Mode',
		modeReadOnly: 'Read-Only',
		modeEdit: 'Edit (requires token)',
		restoreSessionTitle: (params: Params) =>
			`Restore Last Session: Re-grant permission to ${params.folder}`,
		restoreSessionBody:
			'Your browser dropped permissions for the local folder on reload. Click here to re-grant access.',
		restoreSessionAction: 'Restore access',
		fsaUnavailable:
			'Your browser does not support the File System Access API. Use Chrome, Edge, Brave, Arc, Opera, or Vivaldi for Local Edit Mode.',

		recentFolders: {
			title: 'Recent folders',
			lastOpenedAgo: (params: Params) => `Last opened ${params.label}`,
			forgetLabel: (params: Params) => `Forget ${params.name}`
		},

		howItWorks: {
			title: 'How it works',
			pickFolder: {
				title: 'Open your workspace',
				body: 'Choose a local folder or connect a Git repository.'
			},
			browse: {
				title: 'See work in context',
				body: 'Switch between List, Kanban, and Gantt as you work.'
			},
			edit: {
				title: 'Keep your Markdown',
				body: 'Issues are stored as Markdown alongside your code.'
			}
		}
	},

	editToolbar: {
		actions: 'Actions',
		newIssue: '+ New',
		importIssue: 'Import .md',
		importIssueFailed: (params: Params) => `Failed to import: ${params.msg}`,
		refresh: '↻ Refresh',
		pullToRefresh: 'Refresh Remote',
		refreshError: 'Remote sync failed',
		trashAria: (params: Params) => `Trash (${params.n} items)`,
		trashButton: (params: Params) => `Trash (${params.n})`,
		trashEmptyLabel: 'Empty Trash',
		defaultFilename: 'quill-export',
		pushNow: (params: Params) => `Push now (${params.n})`,
		home: 'Quill.md Home',
		homeTooltip: 'Go to Quill.md home without ending your session',
		sessionMenuAria: 'Session options',
		signOut: 'Sign out',
		lastFetchedAria: (params: Params) => `Last fetched ${params.label}`,
		lastFetched: (params: Params) => `Last fetched: ${params.label}`,
		notYetFetched: 'Not yet fetched',
		dismissErrorAria: 'Dismiss error',
		providerLabel: (params: Params) =>
			params.provider === 'github' ? 'GitHub' : params.provider === 'gitlab' ? 'GitLab' : 'Remote',
		editBranchLabel: (params: Params) => params.branch,
		export: 'Export'
	},

	exportModal: {
		title: 'Export Document',
		closeAria: 'Close',
		description: (params: Params) =>
			`You are about to export ${params.count} document(s). Select the output format below:`,
		export: 'Export',
		pdf: 'PDF Document',
		docx: 'Word (DOCX)',
		includeRelations: 'Include relations context (Sprints, Epics)'
	},

	refreshPatPrompt: {
		title: 'Refresh remote',
		body: 'The remote subtree will be re-fetched. Provide a Personal Access Token so the proxy can authenticate against the Git provider. The token is held in memory only.',
		label: 'Personal Access Token',
		refreshing: 'Refreshing…',
		closeAria: 'Close'
	},

	newIssueModal: {
		title: 'New item',
		closeAria: 'Close new-item dialog',
		searchPlaceholder: 'Search types…',
		noMatch: (params: Params) => `No types match "${params.q}".`,
		fieldCount: (params: Params) => `${params.n} field${params.n === 1 ? '' : 's'}`,
		sectionCount: (params: Params) => `${params.n} section${params.n === 1 ? '' : 's'}`,
		selectType: (params: Params) => `Select ${params.name}`,
		create: 'Create'
	},

	emptyTrashModal: {
		title: 'Empty trash?',
		closeAria: 'Close empty-trash dialog',
		alreadyEmpty: 'The trash is already empty.',
		confirmBody: (params: Params) =>
			`This will permanently delete ${params.n} ${params.n === 1 ? 'file' : 'files'} from .quill.md/.trash/. This cannot be undone.`,
		confirm: 'Empty trash'
	},

	collab: {
		presenceAria: 'Connected users',
		you: 'You',
		statusConnected: 'Live sync connected',
		statusConnecting: 'Connecting to sync server…',
		statusDisconnected: 'Sync offline'
	},

	editor: {
		tabs: {
			form: 'Form',
			write: 'Write',
			preview: 'Preview'
		},
		closeAria: 'Close editor',
		titleAria: 'Issue title',
		status: 'Status',
		assignee: 'Assignee',
		sectionsAria: 'Sections',
		noSectionsEdit: 'No sections to edit.',
		noSectionsPreview: 'No sections to preview.',
		deleteTooltip: 'Move to trash',
		unsaved: 'Unsaved changes',
		sharedUnsaved: 'Shared draft · Unsaved',
		leaveSharedDraft: 'Leave shared draft',
		remoteUnsavedEditsWarning:
			'Another user has unsaved edits on this issue. Their changes will be included when either of you saves.',
		footerClose: 'Close'
	},

	formFields: {
		issueTypeDisabledNote: 'Item type cannot be changed after creation — create a new one instead.',
		assigneePlaceholder: 'Unassigned',
		selectPlaceholder: 'Select…',
		noIssues: 'No items',
		changeTypeTitle: 'Change item type?',
		changeTypeBody: (params: Params) =>
			`Switching from "${params.old}" to "${params.new}" will reload the editor with the new template. Unsaved changes will be lost.`,
		changeTypeConfirm: 'Change type',
		changeTypeCancel: 'Cancel',
		changeTypeAria: (params: Params) => `Confirm change from ${params.old} to ${params.new}`,
		relationTypes: {
			parent: 'Parent',
			child: 'Child',
			blocks: 'Blocks',
			depends_on: 'Depends On',
			relates_to: 'Relates To'
		},
		addRelation: 'Add relation',
		removeRelationAria: 'Remove relation'
	},

	markdown: {
		previewAria: 'Gantt timeline',
		renderFailed: '<p class="text-error">Failed to render preview.</p>'
	},

	settings: {
		title: 'Settings',
		closeAria: 'Close settings',
		backdropAria: 'Close settings',
		themeHeading: 'Theme',
		themeLight: 'Light',
		themeDark: 'Dark',
		themeSystem: 'System',
		themeSystemHint: (params: Params) => `Following the OS preference (${params.now} right now).`,
		languageHeading: 'Language',
		languageEn: 'English',
		languageEs: 'Español',
		corsHeading: 'CORS proxy',
		corsPlaceholder: '(not configured)',
		corsNote: 'Editing this value requires re-saving your config.json. Coming in a follow-up.',
		recentHeading: 'Recent folders',
		commandsHeading: 'Commands',
		clearCache: 'Clear remote cache',
		clearCacheBusy: 'Clearing…',
		clearCacheDone: 'Cache cleared. The next refresh will re-fetch the subtree.',
		clearCacheError: (params: Params) => `Failed to clear cache: ${params.message}`,
		clearCacheRemoteTooltip: 'Clear the cached remote clone for this repository',
		clearCacheSignInTooltip: 'Sign in to a remote repository to enable this',
		emptyTrash: (params: Params) => `Empty trash${Number(params.n) > 0 ? ` (${params.n})` : ''}`,
		emptyTrashLocalTooltip: 'Empty the local .quill.md/.trash/ folder',
		emptyTrashSignInTooltip: 'Open a local folder to enable this',
		collabHeading: 'Real-time Collaboration',
		collabEnableToggle: 'Enable real-time collaboration',
		collabServerUrl: 'Hocuspocus server URL',
		collabServerUrlPlaceholder: 'wss://collab.myteam.com',
		collabDisplayName: 'Display name',
		collabDisplayNamePlaceholder: 'Optional (defaults to user name)',
		collabAdvisoryText:
			'When enabled, your browser connects to the configured Hocuspocus server via WebSocket. Document content is transmitted over TLS-encrypted WebSocket to your self-hosted server. Only users with a valid token can join a collaboration session.',
		collabSaveButton: 'Save collaboration settings',
		collabSaving: 'Saving…',
		collabSavedLocal: 'Collaboration settings saved to .quill.md/config.json.',
		collabSavedRemote: (params: Params) =>
			`Collaboration settings saved and committed to "${params.branch}".`,
		collabSaveError: (params: Params) => `Could not save collaboration settings: ${params.msg}`,
		collabUrlRequired: 'Enter a Hocuspocus server URL before saving.',
		collabUrlInvalid: 'Enter a valid WebSocket URL (e.g. wss://collab.myteam.com).',
		collabUnsavedHint: 'Unsaved changes',
		collabTestButton: 'Test connection',
		collabTesting: 'Testing…',
		collabTestSuccess: (params: Params) =>
			`Connected and synced with ${params.url} (${params.ms} ms).`,
		collabTestAuthFailed: (params: Params) =>
			`Server reachable (${params.ms} ms), but authentication failed (${params.reason}). Production servers require a valid PAT (Remote Mode).`,
		collabTestTeamAuthFailed: (params: Params) =>
			`Proxy reachable (${params.ms} ms), but your team session was rejected (${params.reason}). Reload or re-enter your project access code.`,
		collabTeamProxyHint: (params: Params) =>
			`Managed by Team Proxy (${params.url}). Authentication uses your active team session automatically — no PAT required.`,
		collabTestUnreachable: (params: Params) =>
			`Could not connect to ${params.url} (${params.reason}). Check that the server is running and TLS/WSS is valid.`,
		templatesHeading: 'Categories (Templates)',
		newTemplate: '+ New'
	},

	list: {
		pageCount: (params: Params) => `Page ${params.page} of ${params.total}`,
		countPill: (params: Params) =>
			`${params.filtered} of ${params.total} ${params.total === 1 ? 'item' : 'items'}`,
		sortLabel: (params: Params) => `Sort: ${params.key} (${params.dir})`,
		rowAria: (params: Params) => `Open item ${params.id}: ${params.title}`,
		empty: 'No items match the current filter.',
		headers: {
			id: 'id',
			title: 'title',
			type: 'type',
			status: 'status',
			assignee: 'assignee',
			labels: 'labels',
			updated: 'updated'
		}
	},

	kanban: {
		cardAria: (params: Params) =>
			`Item ${params.id}: ${params.title} in column ${params.col}. Assignee: ${params.owner}`,
		columnNavigation: 'Board columns',
		columnCount: (params: Params) => `${params.n} ${params.n === 1 ? 'column' : 'columns'}`,
		previousColumns: 'Previous columns',
		nextColumns: 'Next columns',
		density: 'Board density',
		densityOptions: { compact: 'Compact', standard: 'Standard', roomy: 'Spacious' },
		pickedUp: (params: Params) =>
			`Picked up item ${params.id}. Use arrow keys to move, Space or Enter to drop, Escape to cancel.`,
		dropped: (params: Params) => `Dropped item ${params.id} in column ${params.col}`,
		cancelled: (params: Params) => `Cancelled move of item ${params.id}.`,
		activateHint: 'Press F2 to open the editor',
		sprintLabel: 'Sprint',
		dodTitle: 'Definition of Done',
		dodSubtitle: 'Please verify the following requirements before completing this task:'
	},

	gantt: {
		navigation: 'Timeline navigation',
		previous: 'Earlier dates',
		next: 'Later dates',
		zoom: 'Timeline zoom',
		fit: 'Fit schedule',
		today: 'Today',
		emptyTitle: 'No items are scheduled yet',
		emptyBody: 'The timeline shows items with a start date and either an end date or a duration.',
		ariaLabel: 'Gantt timeline',
		roleDescription: 'gantt timeline',
		barAria: (params: Params) => `Item ${params.id}: ${params.title}`,
		barDescription: (params: Params) =>
			`Status ${params.status}, type ${params.type}, group ${params.group}. ` +
			`Starts ${params.start ?? 'unknown'}, ` +
			(params.end ? `ends ${params.end}.` : `duration ${params.duration ?? '?'} days.`),
		fallbackSummary: 'Schedule table',
		fallbackEmpty: 'No items match the current filter.',
		fallbackNotScheduled: 'Not scheduled',
		fallbackHeaders: {
			id: 'id',
			title: 'title',
			type: 'type',
			status: 'status',
			group: 'group',
			start: 'start',
			endOrDuration: 'end / duration'
		},
		duration: (params: Params) => `${params.n} d`
	},

	filter: {
		assigneeLabel: 'Assignee',
		moreFilters: 'Filters',
		allStatuses: 'Any status',
		allTypes: 'Any type',
		anyone: 'Anyone',
		allSprints: 'Any sprint',
		sprintLabel: 'Sprint',
		labelLabel: 'Label',
		createdLabel: 'Created',
		updatedLabel: 'Updated',
		activeLabel: 'Applied filters',
		help: 'Narrow your results. Changes apply immediately.',
		chip: (params: Params) => `${params.label}: ${params.value}`,
		dateChip: (params: Params) => `${params.label}: ${params.from} – ${params.to}`,
		remove: (params: Params) => `Remove filter: ${params.name}`,
		searchLabel: 'Search',
		searchPlaceholder: 'Search by title, content or ID…',
		graphSearchPlaceholder: 'Search title or content…',
		statusLabel: 'Status',
		statusCategoryLabel: 'Completion',
		statusCategoryOpen: 'Not completed',
		statusCategoryClosed: 'Completed or cancelled',
		typeLabel: 'Type',
		typePlaceholder: 'bug, task…',
		clearButton: 'Clear filters',
		sprintPlaceholder: 'e.g. Sprint-1',
		viewLevel: 'Group by',
		flat: 'No grouping',
		groupBySprint: 'Sprint',
		groupByEpic: 'Epic',
		myIssues: 'My Issues',
		unassigned: 'Unassigned',
		selectAssignees: 'Filter team members…',
		assigneesSelected: (params: Params) => `${params.n} assignees`,
		assigneePopoverLabel: 'Filter by assignees',
		assigneeSearchLabel: 'Search assignees',
		assigneeSearchPlaceholder: 'Search team members…',
		meBadge: 'Me',
		setAsMeAria: (params: Params) => `Set ${params.name} as me`,
		noMatchingAssignees: 'No matching team members.',
		clearAssignees: 'Clear assignees',
		done: 'Done',
		closeFiltersAria: 'Close filters',
		pickMeTitle: 'Who are you?',
		pickMeHint: 'Choose your name to filter your issues in one click.',
		closeIdentityAria: 'Close identity picker'
	},

	theme: {
		switchToLight: 'Switch to light theme',
		switchToDark: 'Switch to dark theme'
	},

	graph: {
		toggle3d: 'Toggle 3D mode'
	},

	proxy: {
		dismissAria: 'Dismiss proxy warning'
	},

	wizard: {
		headTitle: 'Set up your tracker',
		headBody:
			'Your folder does not have a .quill.md/ configuration yet. Pick a path below to get started. You can edit or add templates later from the Settings panel.',
		step1Title: '1. Choose how to set up templates',
		step2Title: '2. Pick a framework preset',
		step2Body:
			'Select one of the 20 industry-standard frameworks. The preset will install the complete set of categories and statuses.',
		builtinTitle: 'Use a framework preset',
		builtinBody:
			'Pick from state-of-the-art agile frameworks like Scrum, Kanban, XP, or SAFe. Recommended for most projects.',
		builtinAria: 'Use a framework preset',
		customTitle: 'Create your own',
		customBody:
			'Author your own category from scratch using the Visual Editor. Define the icons, colors, and fields you need.',
		customAria: 'Create your own templates',
		customTooltip: 'Coming soon — the in-app template editor is a future step',
		applyButton: 'Apply and continue',
		applyTooltip: 'Write the selected framework to .quill.md/',
		applyTooltipDisabled: 'Select a framework preset to continue',
		applying: 'Applying…',
		cancel: 'Cancel',
		noFolder: 'No local folder is open. Use "Open local folder" on the home page.',
		applyError: (params: Params) => `Failed to write the wizard setup: ${params.msg}`,
		selectFrameworkAria: (params: Params) => `Select framework ${params.name}`,
		frameworkIncludes: (params: Params) =>
			`Includes ${params.templates} templates · ${params.statuses} statuses`,
		presetCount: (params: Params) => `${params.n} available presets`,
		previewTitle: 'Preset preview',
		aboutPreset: 'About this preset',
		previewEmpty: 'Choose a preset to see the statuses and issue types it installs.',
		previewStatuses: 'Statuses',
		previewTypes: 'Issue types',
		recommended: 'Recommended'
	},
	sprint: {
		progress: 'Sprint Progress',
		stories: 'Stories',
		points: 'Story Points',
		progressLabel: 'Progress',
		pointsUnit: 'pts'
	},
	wiki: {
		new: 'New Wiki Page',
		empty: 'No wiki pages found.',
		selectPage: 'Select a page from the sidebar to start'
	},
	adr: {
		new: 'New ADR',
		empty: 'No ADRs found.',
		selectPage: 'Select an ADR from the sidebar to view'
	},
	backlogView: {
		tabEpic: 'By Epic',
		tabUseCase: 'By Use Case',
		unparented: 'Unclassified Stories',
		noStories: 'No stories in this group.'
	},
	sprintPlanner: {
		selectSprint: 'Select a Sprint to plan',
		unlink: 'Unlink',
		linkStory: 'Link Story',
		noUnassigned: 'All user stories are assigned to Sprints!',
		unassignedHeader: 'Unassigned User Stories',
		storiesInSprint: 'Stories in Sprint',
		noSprints: 'No Sprints created yet. Create a Sprint item to start planning!',
		emptySprint: 'This sprint has no stories. Link some below!',
		readyToPlan: 'Ready to Plan',
		needsRefinement: 'Requires Refinement (Missing Epic)',
		linkDisabledTooltip:
			'This story must be linked to an Epic before it can be assigned to a Sprint.'
	},
	templateEditor: {
		preview: 'Preview',
		unnamed: 'Unnamed Category',
		fieldsBadge: 'Fields',
		basicInfo: 'Basic Info',
		nameLabel: 'Category Name',
		idLabel: 'System ID',
		idHint: 'Unique identifier on disk (lowercase and hyphens only).',
		appearance: 'Visual Appearance',
		icon: 'Representative Icon',
		color: 'Accent Color',
		customColor: 'Custom Color',
		fieldsTitle: 'Data Fields',
		fieldsSubtitle: 'Specific attributes you want to track for this item type.',
		addField: 'Add Field',
		fieldName: 'Field Name',
		fieldType: 'Data Type',
		required: 'Required',
		key: 'Key',
		options: 'Selector Options',
		optionsHint: 'Enter options separated by comma.',
		noFields: 'You have not added any dynamic fields yet.',
		sectionsTitle: 'Content Blocks',
		sectionsSubtitle: 'Long text sections or descriptions that make up the item.',
		addSection: 'Add Section',
		types: {
			text: 'Short Text',
			longtext: 'Long Text',
			date: 'Date',
			number: 'Number',
			select: 'Single Select',
			'multi-select': 'Multi Select',
			user: 'User',
			relations: 'Relations'
		},
		typesHelp: 'Data types information',
		typesHelpText:
			'• Short Text: For names or brief titles.\n• Long Text: For extensive descriptions or details.\n• Date: Calendar picker.\n• Number: Quantities, estimates or metrics.\n• Single/Multi Select: Predefined labels and categories.\n• User: Assign to team members.\n• Relations: Blockers or dependencies with other items.',
		basicHelp: 'What is basic info?',
		basicHelpText:
			'The Name is what you see in the UI (e.g. "Use Case"). The System ID is the unique identifier on disk; it is used internally and should not change once created.',
		appearanceHelp: 'What is appearance for?',
		appearanceHelpText:
			'The icon and color will visually identify items of this category across the Kanban boards, Gantt charts, and lists.',
		fieldsHelp: 'What are data fields?',
		fieldsHelpText:
			'Fields are specific properties (metadata) you want to track for this item (e.g. Priority, Story Points, or Due Date). They will appear on the right sidebar of the item.',
		sectionsHelp: 'What are content blocks?',
		sectionsHelpText:
			'These are the main free-text Markdown areas. Useful for sections like "Acceptance Criteria", "Context" or "Steps to reproduce". They will appear in the main body of the item.',
		loadExample: 'Load Sample Example',
		example: {
			name: 'Critical Incident',
			f1: 'Priority',
			f2: 'Event Date',
			f3: 'Reported By',
			f4: 'Affected Systems',
			s1: 'Failure Description',
			s2: 'Steps to Reproduce',
			s3: 'Mitigation Plan'
		},
		relationsConfig: 'Relation Constraints',
		allowedTargets: 'Allowed Categories',
		allowedTargetsHint: 'If none are checked, linking with any item will be allowed.',
		allowedRelationTypes: 'Allowed Relation Types',
		allowedRelationTypesHint:
			'If none are checked, all types (Parent, Child, Blocks, etc.) will be allowed.',
		namePlaceholder: 'e.g. Technical Requirement',
		idPlaceholder: 'e.g. tech-requirement',
		removeField: 'Remove field',
		fieldPlaceholder: 'e.g. Priority',
		optionsPlaceholder: 'High, Medium, Low',
		sectionPlaceholder: 'Section name',
		removeSection: 'Remove section'
	},
	todo: {
		placeholder: '- [ ] Your next task...',
		newPrompt: 'Enter new To-Do list name:',
		renamePrompt: 'Enter new name:',
		alreadyExists: 'A list with this name already exists.',
		deleteConfirm: 'Are you sure you want to delete this list?',
		newList: 'New List',
		emptyLists: 'No To-Do lists found.',
		selectPage: 'Select a list from the sidebar to start'
	},
	deployProtection: {
		branchCreatedBadge: 'Branch initialized',
		branchCreatedTitle: (params: Params) =>
			`Branch "${params.branch}" was created — avoid unnecessary deploy builds`,
		branchCreatedBody:
			'If this repository is deployed on Vercel or Cloudflare, commits on the Quill.md branch can trigger preview or worker builds. Follow the steps below or generate the configuration files automatically.',
		pageTitle: 'Deploy & Worker Protection',
		pageSubtitle:
			'Prevent Vercel or Cloudflare from running builds/workers when Quill.md commits to its documentation branch. You can switch providers here anytime.',
		settingsHeading: 'Deploy Protection (CI/CD)',
		settingsDescription:
			'Configure Vercel or Cloudflare so pushes to your Quill.md branch do not trigger unnecessary builds.',
		settingsOpenButton: 'Open Deploy / CI settings',
		targetBranchLabel: 'Target branch',
		providerVercel: 'Vercel',
		providerCloudflare: 'Cloudflare',
		manualStepsHeading: 'Manual configuration',
		autoGenerateHeading: 'Generate automatically',
		copy: 'Copy',
		copied: 'Copied',
		readOnlyHint:
			'Sign in with a Personal Access Token (or open locally) to generate files automatically.',
		vercelStep1:
			'Option A (Automatic / Recommended): Add git.deploymentEnabled in vercel.json to disable deployments on this branch, plus .vercelignore to exclude .quill.md/.',
		vercelStep2:
			'Option B (Vercel Dashboard): Go to Project Settings → Git → Ignored Build Step and paste the command below:',
		vercelGenerateButton: 'Generate vercel.json & .vercelignore',
		vercelGenerating: 'Generating Vercel config…',
		vercelAutoHint:
			'Safely merges into an existing vercel.json (preserving your settings) and excludes .quill.md/ in .vercelignore.',
		cloudflareStep1:
			'Option A (Recommended — Dashboard): Open Workers & Pages → your project → Settings → Build → Branch control and exclude this branch from preview builds.',
		cloudflareStep2:
			'Option B (Build watch paths): In Settings → Build → Build watch paths, add .quill.md/* to Excluded paths.',
		cloudflareStep3:
			'Option C (Skip script): Generate the helper script below and prefix your Cloudflare Build command with:',
		cloudflareGenerateButton: 'Generate .cfignore & skip script',
		cloudflareGenerating: 'Generating Cloudflare files…',
		cloudflareAutoHint:
			'Creates .cfignore (excluding .quill.md/) and scripts/skip-quill-build.sh to exit 0 cleanly when CF_PAGES_BRANCH or WORKERS_CI_BRANCH matches your Quill.md branch.',
		successCommitted: (params: Params) =>
			`Generated and committed to "${params.branch}": ${params.files}`,
		successLocal: (params: Params) => `Generated locally: ${params.files}`,
		errorGeneric: (params: Params) => `Could not generate files: ${params.msg}`,
		revisitHint:
			'You can return to this guide anytime from Deploy / CI in the sidebar or Settings.',
		dismissButton: 'Got it, do this later',
		openFullSection: 'Open full Deploy / CI section'
	},
	conflict: {
		title: 'Resolve sync conflicts',
		closeAria: 'Close conflict resolution dialog',
		countBadge: (params: Params) => `${params.n} conflict${params.n === 1 ? '' : 's'}`,
		description:
			'Another collaborator modified the same file(s) on the remote branch while you were editing. Choose which version to keep for each file.',
		bulkLabel: 'Apply to all conflicts:',
		keepAllTheirs: 'Keep all remote',
		keepAllMine: 'Keep all mine',
		badgeDelete: 'Deleted locally',
		badgeRemoteDeleted: 'Deleted remotely',
		badgeModified: 'Modified on both sides',
		showPreview: 'Compare versions',
		hidePreview: 'Hide comparison',
		localLabel: 'Your local version',
		remoteLabel: 'Remote version',
		deletedLocally: '(This file was deleted locally)',
		deletedRemotely: '(This file was deleted on the remote branch)',
		keepTheirs: 'Keep remote',
		keepMine: 'Keep mine',
		empty: 'All conflicts resolved.',
		cancel: 'Close',
		resolveButton: 'Resolve conflicts',
		autoRebasedNotice: 'Auto-rebased onto latest remote changes.',
		localModifiedError:
			'This file was modified externally on disk since it was loaded. Refresh before saving to avoid overwriting external changes.'
	},
	environments: {
		settingsHeading: 'Environments & Languages',
		settingsDescription:
			'Scale your .quill.md/ folder into language environments (auto-synced metadata) or deployment stages (dev / qa / prod) with linked issues.',
		settingsButton: 'Configure environments',
		wizard: {
			title: 'Configure Environments',
			subtitle:
				'Organize documentation inside .quill.md/envs/ for multiple languages, deployment stages, or custom scopes without affecting simple projects.',
			step1Badge: 'Step 1 of 2 — Purpose',
			step2Badge: 'Step 2 of 2 — Customize',
			choosePreset: 'How do you want to organize your environments?',
			presetLanguagesTitle: 'Languages (e.g. Spanish & English)',
			presetLanguagesDesc:
				'Maintain localized documentation while automatically synchronizing status, assignee, dates, priority, and sprint metadata across languages.',
			presetLanguagesBadge: 'Auto-syncs metadata',
			presetStagesTitle: 'Stages / Environments (Dev, QA, Prod)',
			presetStagesDesc:
				'Track work across deployment stages with linked references while keeping each stage’s status and progress independent.',
			presetStagesBadge: 'Independent status',
			presetHybridTitle: 'Hybrid / Custom (Languages + Stages)',
			presetHybridDesc:
				'Combine nested folders (e.g. es/qa, es/prod, en/qa, en/prod) and choose the sync policy per environment.',
			presetHybridBadge: 'Flexible paths',
			configureTitle: 'Review and customize your environments',
			syncPolicyInfo:
				'Metadata sync propagates status, assignee, labels, dates, priority, and story points while keeping titles and body prose localized. Linked-only preserves independent status per stage.',
			fieldName: 'Name',
			fieldNamePlaceholder: 'e.g. Español, QA, Production',
			fieldPath: 'Folder path (under .quill.md/envs/)',
			fieldPathPlaceholder: 'e.g. es or es/prod',
			fieldSyncPolicy: 'Sync policy',
			policyMetadata: 'Sync metadata (Languages)',
			policyLinkedOnly: 'Linked only (Stages)',
			defaultBadge: 'Default',
			setDefault: 'Set default',
			removeEnv: 'Remove',
			addEnv: 'Add environment',
			seedFromRoot: 'Copy and link existing issues from .quill.md/issues/ into these environments',
			back: 'Back',
			cancel: 'Cancel',
			continue: 'Continue',
			apply: 'Create environments',
			errorEmptyList: 'Add at least one environment.',
			errorEmptyName: 'Every environment must have a name.',
			errorInvalidPath: 'Use a valid relative path (letters, numbers, hyphens, or slashes).',
			errorDuplicatePath: 'Each environment must use a unique folder path.'
		},
		switcher: {
			ariaLabel: 'Active environment',
			enable: 'Environments',
			select: 'Switch environment',
			manage: 'Manage environments…',
			policyMetadataShort: 'Synced',
			policyLinkedOnlyShort: 'Stage'
		},
		linked: {
			heading: 'Linked across environments',
			empty: 'Not linked to other environments yet.',
			cloneTo: 'Link to environment…',
			cloning: 'Linking…',
			openInEnv: (params: Params) => `Open in ${params.env}`,
			autoSyncedHint: 'Status & metadata auto-sync across language environments.'
		}
	}
};

export type Translations = typeof en;
