import type { Params } from './types';
import type { Translations } from './en';

export const es: Translations = {
	team: {
		projects: 'Proyectos del equipo',
		accept: 'Aceptar invitación al proyecto',
		members: 'Acceso al proyecto',
		reader: 'Lector',
		editor: 'Editor',
		admin: 'Administrador',
		role: 'Rol',
		email: 'Correo del miembro',
		invite: 'Crear enlace de acceso',
		link: 'Comparte este enlace de un solo uso en privado con esta persona. Caduca en 24 horas.',
		revoke: 'Revocar acceso',
		credential: 'Nueva credencial del proyecto',
		rotate: 'Reemplazar credencial',
		saved: 'Cambios guardados.',
		denied: 'Acceso denegado. Solicita una invitación al administrador del proyecto.',
		conflict: 'El proyecto cambió. Actualiza y vuelve a intentarlo.',
		failed: 'El servicio del proyecto no está disponible. Vuelve a intentarlo.',
		setup: 'Un administrador debe inicializar este proyecto primero.',
		connectTitle: 'Conectar un repositorio para tu equipo',
		connectRepo: 'URL del repositorio (GitHub o GitLab)',
		connectBranch: 'Rama de Quill',
		connectEmail: 'Correo de administrador',
		connectToken: 'Token de acceso al repositorio (PAT)',
		connectSetupKey: 'Clave de configuración del proxy',
		connectSubmit: 'Conectar y abrir proyecto',
		connectConflict: 'Este repositorio ya está conectado. Pide una invitación a su administrador.',
		connectButton: 'Conectar repositorio',
		loginAgain: 'Volver a iniciar sesión',
		alreadyConnected: 'Este repositorio ya está conectado.',
		loginEmailHint: 'Ingresa la URL del repositorio y tu correo de administrador verificado.',
		sendLoginLink: 'Enviar enlace de acceso',
		loginEmailSent:
			'Si el correo está verificado para este proyecto, recibirás un enlace de un solo uso.',
		emailLinkTitle: 'Continuar en Quill',
		emailLinkHint: 'Confirma para usar el enlace de un solo uso que recibiste por correo.',
		emailLinkConfirm: 'Continuar con el enlace',
		emailLinkInvalid:
			'El enlace ya no es válido o requiere el navegador original. Pide uno nuevo o ábrelo donde iniciaste la verificación.',
		verifyRecoveryEmail: 'Verificar correo de recuperación',
		verifyRecoveryHint: (params: Params) =>
			`Verifica ${params.email} para recuperar el acceso de administrador por correo cuando termine tu sesión.`,
		verificationSent: 'Abre el enlace de verificación de tu correo en este navegador.',
		sessionExpires: (params: Params) => `Tu sesión de Quill caduca el ${params.date}.`,
		sessionExpired: 'Tu sesión de Quill ha caducado.',
		connectHint:
			'Usa un PAT limitado al repositorio con lectura/escritura. Se guarda cifrado en el proxy.',
		connectRepoPlaceholder: 'https://github.com/owner/repo',
		connectEmailPlaceholder: 'tu@empresa.com',
		projectsSubtitle: 'Abre un repositorio compartido sin pedir PAT o conecta uno nuevo.',
		projectsEmpty:
			'Aún no tienes repositorios compartidos. Conecta uno, ingresa un código de acceso o abre un enlace de invitación.',
		projectsSearch: 'Filtrar repositorios por nombre, rama o rol…',
		projectsNoMatch: 'Ningún repositorio conectado coincide con el filtro.',
		inviteBannerTitle: 'Tienes una invitación pendiente a un proyecto',
		inviteBannerBody: 'Acéptala para iniciar sesión de forma segura y abrir el tablero compartido.',
		tabMembers: 'Miembros',
		tabActivity: 'Actividad',
		tabCredential: 'Credencial',
		copyLink: 'Copiar enlace',
		copied: 'Copiado',
		inviteHeading: 'Invitar a un miembro',
		inviteSubtitle:
			'Genera un código de acceso y enlace privado de un solo uso. Tu equipo no necesita acceso a GitHub ni GitLab.',
		inviteCodeLabel: 'Código de acceso (un solo uso, caduca en 24 horas)',
		copyCode: 'Copiar código',
		redeemButton: 'Usar código de acceso',
		redeemTitle: 'Unirse con un código de acceso',
		redeemBody:
			'Pega el código de un solo uso del proyecto (o el enlace de invitación) que te compartió tu administrador.',
		redeemInputLabel: 'Código de acceso o enlace de invitación',
		redeemPlaceholder: '8C62-7K4M9-P2XR8-TN3V6-W5YBC-4Z2HQ',
		rateLimited: 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.',
		allowMultiDevice: 'Permitir varios dispositivos',
		allowMultiDeviceHint:
			'Permite a este miembro generar códigos de un solo uso (10 min) para iniciar sesión en otro equipo con su mismo correo.',
		multiDeviceBadge: 'Multi-dispositivo',
		multiDeviceSingle: 'Un dispositivo',
		multiDeviceToggleAria: 'Cambiar permiso de varios dispositivos',
		linkDeviceButton: 'Vincular dispositivo',
		linkDeviceTitle: 'Vincular otro dispositivo',
		linkDeviceSubtitle:
			'Genera un código de un solo uso (10 min) para abrir este proyecto en tu laptop u otro navegador. Todos los cambios seguirán registrados con tu correo.',
		linkDeviceCodeLabel: 'Código de dispositivo (un solo uso, caduca en 10 minutos)',
		linkDeviceLinkLabel: 'O abre este enlace directo en tu otro dispositivo:',
		linkDeviceRegenerate: 'Generar nuevo código',
		linkDeviceIdentity: (params: Params) => `Sesión como ${params.email} (${params.role})`,
		membersHeading: 'Miembros activos',
		membersEmpty: 'No hay miembros registrados.',
		activityHeading: 'Registro de actividad',
		activitySubtitle:
			'Cada commit, invitación, cambio de rol y sesión en vivo registrada por el proxy.',
		activityFilter: 'Filtrar por correo, acción o commit…',
		activityEmpty: 'Aún no hay actividad registrada.',
		activityRefresh: 'Actualizar',
		credentialHeading: 'Credencial del repositorio',
		credentialSubtitle:
			'Reemplaza el PAT cifrado guardado en el proxy sin desconectar a tu equipo.',
		manageSubtitle: 'Gestiona roles, revisa la actividad de cada programador y rota el token.'
	},
	common: {
		viewLoadError: 'No se pudo cargar la vista.',
		retryView: 'Reintentar',
		increaseZoom: 'Acercar',
		decreaseZoom: 'Alejar',
		remoteBranchMissing: (params: Params) =>
			`La rama «${params.branch}» no existe. Elige una rama existente o abre el repositorio en modo edición.`,
		save: 'Guardar',
		discard: 'Descartar',
		close: 'Cerrar',
		cancel: 'Cancelar',
		refresh: 'Actualizar',
		clear: 'Limpiar',
		forget: 'Olvidar',
		review: 'Revisar',
		dismiss: 'Descartar',
		ok: 'Aceptar',
		confirm: 'Confirmar',
		apply: 'Aplicar',
		back: 'Atrás',
		previous: 'Anterior',
		next: 'Siguiente',
		loading: 'Cargando…',
		empty: 'Vacío',
		justNow: 'ahora mismo',
		all: 'Todos',
		required: 'requerido',
		delete: 'Eliminar',
		permanentDelete: 'eliminar permanentemente',
		lock: 'Bloquear Documento',
		lockConfirm:
			'¿Estás seguro de que quieres bloquear este documento? Se volverá permanentemente inmutable.',
		immutable: 'Inmutable',
		trashDirectory: '.quill.md/.trash/',
		remoteSessionExpired: 'Sesión remota expirada — inicia sesión nuevamente para actualizar.',
		issueCount: (params: Params) => `${params.n} elemento${params.n === 1 ? '' : 's'}`,
		dirtyCount: (params: Params) => `${params.n} sin guardar`,
		validationErrors: (params: Params) =>
			`${params.n} error${params.n === 1 ? '' : 'es'} de validación`,
		integrityReview: (params: Params) =>
			`${params.n} advertencia${params.n === 1 ? '' : 's'} de integridad`,
		fullscreen: 'Pantalla completa',
		colorLabel: (params: Params) => `Color ${params.color}`,
		export: 'Exportar',
		exportGroup: 'Exportar grupo',
		exportAll: 'Exportar todo'
	},

	app: {
		name: 'Quill.md',
		version: 'v0.0.1',
		description: 'Aplicación web local-first para gestionar issues almacenados en repositorios.',
		homeAria: 'inicio de quill.md',
		logoAlt: 'logo de quill.md'
	},

	modeBadge: {
		local: 'Local',
		remote: 'Remoto',
		remoteReadOnly: 'Solo Lectura',
		setup: 'Configuración',
		home: 'Inicio',
		firstRunSetup: 'Configuración inicial'
	},

	topbar: {
		remoteRepository: 'Repositorio remoto',
		settingsTooltip: 'Ajustes',
		openSettings: 'Abrir ajustes',
		toggleMobileNav: 'Alternar menú móvil',
		ariaLabel: 'Navegación principal'
	},

	leftrail: {
		ariaLabel: 'Navegación',
		viewsHeading: 'Vistas',
		trackersHeading: 'Categorías',
		planningHeading: 'Planificación',
		filtersHeading: 'Filtros',
		docsHeading: 'Documentación',
		view: {
			list: 'Lista',
			kanban: 'Kanban',
			gantt: 'Gantt',
			graph: 'Grafo',
			backlog: 'Backlog',
			sprint: 'Planificador Sprint',
			wiki: 'Wiki',
			adr: 'ADRs',
			todo: 'Lista To-Do',
			deploy: 'Deploy / CI',
			roles: 'Roles y acceso'
		},
		expandNav: 'Expandir navegación',
		collapseNav: 'Contraer navegación',
		integrityBadge: (params: Params) =>
			`${params.n} advertencia${params.n === 1 ? '' : 's'} de integridad`,
		integrityReview: (params: Params) =>
			`Revisar ${params.n} advertencia${params.n === 1 ? '' : 's'} de integridad`,
		integrityAria: (params: Params) =>
			`${params.n} advertencia${params.n === 1 ? '' : 's'} de integridad — revisar`
	},

	integrity: {
		bannerBody: (params: Params) =>
			`${params.n} archivo${params.n === 1 ? '' : 's'} modificado fuera de quill.md — revisa antes de guardar.`,
		editorWarning:
			'Este archivo fue modificado fuera de quill.md. Revisa el contenido antes de guardar — el id, relaciones y marcadores de sección podrían haber cambiado.',
		dismissAria: 'Ocultar advertencia de integridad'
	},

	home: {
		heroTitle: 'quill.md',
		heroSubtitle: 'La gestión que viaja con tu repositorio',
		chooseModeTitle: 'Abre una carpeta o un repositorio Git',
		chooseModeAria: 'Elige un modo',
		openLocalTitle: 'Abrir una carpeta local',
		openLocalBody:
			'Elige una carpeta de este equipo para ver y editar tus incidencias en Markdown.',
		localPrivacy: 'Tus archivos se quedan en este equipo',
		openLocalButton: 'Abrir carpeta local',
		openRemoteTitle: 'Abrir un repositorio remoto',
		openRemoteBody:
			'Consulta incidencias en GitHub o GitLab. En modo edición, cada guardado crea un commit en la rama elegida.',
		openRemoteButton: 'Abrir repositorio',
		remoteUrlLabel: 'URL del repositorio',
		remoteUrlPlaceholder: 'https://github.com/owner/repo',
		remoteBranchLabel: 'Rama',
		remoteBranchPlaceholder: 'quill-md',
		remoteOptions: 'Rama y token',
		checkingRemote: 'Comprobando acceso al repositorio…',
		remoteUnsupported: 'Introduce la URL de un repositorio de un proveedor Git compatible.',
		remoteInvalid: 'Introduce la URL completa del repositorio, con su propietario o grupo.',
		remotePatLabel: 'Token de acceso personal',
		remotePatPlaceholder: 'Pega tu token',
		remotePatHelp:
			'Obligatorio para este modo de acceso. Se guarda durante la sesión de esta pestaña.',
		remoteOptionalPatHelp: 'Opcional para repositorios públicos en modo solo lectura.',
		remoteUninitialized:
			'Este repositorio aún no tiene configuración de Quill.md. Ábrelo en modo edición con un token para configurarlo.',
		remotePatOptional: 'Repositorio público detectado. El PAT es opcional (modo solo lectura).',
		remotePatWarning:
			'Sin un Token, la carga es considerablemente más lenta debido a los límites de la API. Añade un PAT para velocidades instantáneas.',
		accessModeLabel: 'Modo de Acceso',
		modeReadOnly: 'Solo Lectura',
		modeEdit: 'Editar (requiere token)',
		restoreSessionTitle: (params: Params) => `Restaurar Sesión: Dar permiso a ${params.folder}`,
		restoreSessionBody:
			'El navegador perdió los permisos locales al recargar. Haz clic aquí para reconectar.',
		restoreSessionAction: 'Restaurar acceso',
		fsaUnavailable:
			'Tu navegador no soporta la File System Access API. Usa Chrome, Edge, Brave, Arc, Opera, o Vivaldi para el Modo de Edición Local.',

		recentFolders: {
			title: 'Carpetas recientes',
			lastOpenedAgo: (params: Params) => `Última vez abierto ${params.label}`,
			forgetLabel: (params: Params) => `Olvidar ${params.name}`
		},

		howItWorks: {
			title: 'Cómo funciona',
			pickFolder: {
				title: 'Abre tu espacio de trabajo',
				body: 'Elige una carpeta local o conecta un repositorio Git.'
			},
			browse: {
				title: 'Mira el trabajo en contexto',
				body: 'Cambia entre Lista, Kanban y Gantt según la tarea.'
			},
			edit: {
				title: 'Conserva tu Markdown',
				body: 'Las incidencias se guardan en Markdown junto a tu código.'
			}
		}
	},

	editToolbar: {
		actions: 'Acciones',
		newIssue: '+ Nuevo',
		importIssue: 'Importar .md',
		importIssueFailed: (params: Params) => `Error al importar: ${params.msg}`,
		refresh: '↻ Refrescar',
		trashButton: (params: Params) => `Papelera (${params.n})`,
		trashEmptyLabel: 'Vacía',
		trashAria: (params: Params) =>
			`La papelera contiene ${params.n} archivo${params.n === 1 ? '' : 's'}. Clic para vaciar.`,
		pushNow: (params: Params) => `Publicar ahora (${params.n})`,
		home: 'Inicio Quill.md',
		homeTooltip: 'Volver al inicio de Quill.md sin cerrar tu sesión',
		sessionMenuAria: 'Opciones de sesión',
		signOut: 'Cerrar sesión',
		lastFetchedAria: (params: Params) => `Última actualización ${params.label}`,
		lastFetched: (params: Params) => `Última sincronización: ${params.label}`,
		notYetFetched: 'No sincronizado aún',
		dismissErrorAria: 'Ocultar error',
		providerLabel: (params: Params) =>
			params.provider === 'github'
				? 'GitHub'
				: params.provider === 'gitlab'
					? 'GitLab'
					: ('Remoto' as 'Remote'),
		editBranchLabel: (params: Params) => params.branch,
		pullToRefresh: 'Refrescar remoto',
		refreshError: 'Fallo al sincronizar',
		defaultFilename: 'quill-export',
		export: 'Exportar'
	},

	exportModal: {
		title: 'Exportar Documento',
		closeAria: 'Cerrar',
		description: (params: Params) =>
			`Estás a punto de exportar ${params.count} documento(s). Selecciona el formato de salida a continuación:`,
		export: 'Exportar',
		pdf: 'Documento PDF',
		docx: 'Word (DOCX)',
		includeRelations: 'Incluir contexto de relaciones (Sprints, Epicas)'
	},

	refreshPatPrompt: {
		title: 'Actualizar remoto',
		body: 'El árbol remoto se volverá a descargar. Proporciona un Personal Access Token para que el proxy pueda autenticarse. El token solo se mantiene en memoria.',
		label: 'Personal Access Token',
		refreshing: 'Actualizando…',
		closeAria: 'Cerrar'
	},

	newIssueModal: {
		title: 'Nuevo elemento',
		closeAria: 'Cerrar diálogo de nuevo elemento',
		searchPlaceholder: 'Buscar tipos…',
		noMatch: (params: Params) => `Ningún tipo coincide con "${params.q}".`,
		fieldCount: (params: Params) => `${params.n} campo${params.n === 1 ? '' : 's'}`,
		sectionCount: (params: Params) => `${params.n} sección${params.n === 1 ? 'es' : ''}`,
		selectType: (params: Params) => `Seleccionar ${params.name}`,
		create: 'Crear'
	},

	emptyTrashModal: {
		title: '¿Vaciar papelera?',
		closeAria: 'Cerrar diálogo de vaciar papelera',
		alreadyEmpty: 'La papelera ya está vacía.',
		confirmBody: (params: Params) =>
			`Esto eliminará permanentemente ${params.n} archivo${params.n === 1 ? '' : 's'} de .quill.md/.trash/. Esta acción no se puede deshacer.`,
		confirm: 'Vaciar papelera'
	},

	collab: {
		presenceAria: 'Usuarios conectados',
		you: 'Tú',
		statusConnected: 'Sincronización activa',
		statusConnecting: 'Conectando al servidor…',
		statusDisconnected: 'Sin conexión en vivo'
	},

	editor: {
		tabs: {
			form: 'Formulario',
			write: 'Escribir',
			preview: 'Vista previa'
		},
		closeAria: 'Cerrar editor',
		titleAria: 'Título del elemento',
		status: 'Estado',
		assignee: 'Asignado a',
		sectionsAria: 'Secciones',
		noSectionsEdit: 'No hay secciones para editar.',
		noSectionsPreview: 'No hay secciones para previsualizar.',
		deleteTooltip: 'Mover a la papelera',
		unsaved: 'Cambios sin guardar',
		sharedUnsaved: 'Borrador compartido · Sin guardar',
		leaveSharedDraft: 'Salir del borrador compartido',
		remoteUnsavedEditsWarning:
			'Otro usuario tiene cambios sin guardar en este elemento. Sus cambios se incluirán cuando cualquiera de los dos guarde.',
		footerClose: 'Cerrar'
	},

	formFields: {
		issueTypeDisabledNote:
			'El tipo de elemento no se puede cambiar después de creado — crea uno nuevo en su lugar.',
		assigneePlaceholder: 'Sin asignar',
		selectPlaceholder: 'Seleccionar…',
		noIssues: 'No hay elementos',
		changeTypeTitle: '¿Cambiar tipo de elemento?',
		changeTypeBody: (params: Params) =>
			`Cambiar de "${params.old}" a "${params.new}" recargará el editor con la nueva plantilla. Los cambios no guardados se perderán.`,
		changeTypeConfirm: 'Cambiar tipo',
		changeTypeCancel: 'Cancelar',
		changeTypeAria: (params: Params) => `Confirmar cambio de ${params.old} a ${params.new}`,
		relationTypes: {
			parent: 'Padre',
			child: 'Hijo',
			blocks: 'Bloquea a',
			depends_on: 'Depende de',
			relates_to: 'Relacionado con'
		},
		addRelation: 'Añadir relación',
		removeRelationAria: 'Eliminar relación'
	},

	markdown: {
		previewAria: 'Línea de tiempo Gantt',
		renderFailed: '<p class="text-error">Error al renderizar la vista previa.</p>'
	},

	settings: {
		title: 'Ajustes',
		closeAria: 'Cerrar ajustes',
		backdropAria: 'Cerrar ajustes',
		themeHeading: 'Tema',
		themeLight: 'Claro',
		themeDark: 'Oscuro',
		themeSystem: 'Sistema',
		themeSystemHint: (params: Params) => `Siguiendo la preferencia del OS (${params.now} ahora).`,
		languageHeading: 'Idioma',
		languageEn: 'English',
		languageEs: 'Español',
		corsHeading: 'Proxy CORS',
		corsPlaceholder: '(no configurado)',
		corsNote: 'Editar este valor requiere re-guardar tu config.json. Próximamente.',
		recentHeading: 'Carpetas recientes',
		commandsHeading: 'Comandos',
		clearCache: 'Limpiar caché remota',
		clearCacheBusy: 'Limpiando…',
		clearCacheDone: 'Caché limpia. La próxima actualización descargará el árbol nuevamente.',
		clearCacheError: (params: Params) => `Error al limpiar caché: ${params.message}`,
		clearCacheRemoteTooltip: 'Limpiar el clon remoto en caché para este repositorio',
		clearCacheSignInTooltip: 'Inicia sesión en un repositorio remoto para habilitar esto',
		emptyTrash: (params: Params) =>
			`Vaciar papelera${Number(params.n) > 0 ? ` (${params.n})` : ''}`,
		emptyTrashLocalTooltip: 'Vaciar la carpeta local .quill.md/.trash/',
		emptyTrashSignInTooltip: 'Abre una carpeta local para habilitar esto',
		collabHeading: 'Colaboración en tiempo real',
		collabEnableToggle: 'Habilitar colaboración en tiempo real',
		collabServerUrl: 'URL del servidor Hocuspocus',
		collabServerUrlPlaceholder: 'wss://collab.myteam.com',
		collabDisplayName: 'Nombre a mostrar',
		collabDisplayNamePlaceholder: 'Opcional (por defecto tu nombre)',
		collabAdvisoryText:
			'Cuando está habilitado, tu navegador se conecta al servidor Hocuspocus configurado vía WebSocket. El contenido del documento se transmite cifrado con TLS hacia tu servidor. Solo usuarios con un token válido pueden unirse a la sesión de colaboración.',
		collabSaveButton: 'Guardar colaboración',
		collabSaving: 'Guardando…',
		collabSavedLocal: 'Configuración de colaboración guardada en .quill.md/config.json.',
		collabSavedRemote: (params: Params) =>
			`Configuración de colaboración guardada y subida a la rama "${params.branch}".`,
		collabSaveError: (params: Params) => `No se pudo guardar la colaboración: ${params.msg}`,
		collabUrlRequired: 'Ingresa la URL del servidor Hocuspocus antes de guardar.',
		collabUrlInvalid: 'Ingresa una URL WebSocket válida (ej. wss://collab.myteam.com).',
		collabUnsavedHint: 'Cambios sin guardar',
		collabTestButton: 'Probar conexión',
		collabTesting: 'Probando…',
		collabTestSuccess: (params: Params) =>
			`Conectado y sincronizado con ${params.url} (${params.ms} ms).`,
		collabTestAuthFailed: (params: Params) =>
			`Servidor accesible (${params.ms} ms), pero rechazó la autenticación (${params.reason}). En producción requiere un PAT válido (Modo Remoto).`,
		collabTestTeamAuthFailed: (params: Params) =>
			`Proxy accesible (${params.ms} ms), pero rechazó tu sesión de equipo (${params.reason}). Recarga o vuelve a ingresar tu código de acceso.`,
		collabTeamProxyHint: (params: Params) =>
			`Gestionado por el Proxy del equipo (${params.url}). La autenticación usa tu sesión de equipo automáticamente — no requiere PAT.`,
		collabTestUnreachable: (params: Params) =>
			`No se pudo conectar con ${params.url} (${params.reason}). Verifica que el servidor esté activo y con TLS/WSS válido.`,
		templatesHeading: 'Categorías (Plantillas)',
		newTemplate: '+ Nueva'
	},

	list: {
		pageCount: (params: Params) => `Página ${params.page} de ${params.total}`,
		countPill: (params: Params) =>
			`${params.filtered} de ${params.total} elemento${params.total === 1 ? '' : 's'}`,
		sortLabel: (params: Params) => `Ordenar: ${params.key} (${params.dir})`,
		rowAria: (params: Params) => `Abrir elemento ${params.id}: ${params.title}`,
		empty: 'No hay elementos que coincidan con el filtro actual.',
		headers: {
			id: 'id',
			title: 'título',
			type: 'tipo',
			status: 'estado',
			assignee: 'asignado a',
			labels: 'etiquetas',
			updated: 'actualizado'
		}
	},

	kanban: {
		cardAria: (params: Params) =>
			`Elemento ${params.id}: ${params.title} en columna ${params.col}. Asignado a: ${params.owner}`,
		columnNavigation: 'Columnas del tablero',
		columnCount: (params: Params) => `${params.n} ${params.n === 1 ? 'columna' : 'columnas'}`,
		previousColumns: 'Columnas anteriores',
		nextColumns: 'Columnas siguientes',
		density: 'Densidad del tablero',
		densityOptions: { compact: 'Compacta', standard: 'Normal', roomy: 'Amplia' },
		pickedUp: (params: Params) =>
			`Elemento ${params.id} recogido. Usa las flechas para mover, Espacio o Enter para soltar, Escape para cancelar.`,
		dropped: (params: Params) => `Elemento ${params.id} soltado en columna ${params.col}`,
		cancelled: (params: Params) => `Movimiento cancelado para el elemento ${params.id}.`,
		activateHint: 'Presiona F2 para abrir el editor',
		sprintLabel: 'Sprint',
		dodTitle: 'Definición de Hecho (DoD)',
		dodSubtitle: 'Por favor, verifica los siguientes requisitos antes de completar esta tarea:'
	},

	gantt: {
		navigation: 'Navegación de fechas',
		previous: 'Fechas anteriores',
		next: 'Fechas siguientes',
		zoom: 'Zoom de la línea de tiempo',
		fit: 'Ajustar al rango',
		today: 'Hoy',
		emptyTitle: 'Aún no hay elementos programados',
		emptyBody:
			'La línea de tiempo muestra elementos con fecha de inicio y fecha de fin o duración.',
		ariaLabel: 'Línea de tiempo Gantt',
		roleDescription: 'línea de tiempo gantt',
		barAria: (params: Params) => `Elemento ${params.id}: ${params.title}`,
		barDescription: (params: Params) =>
			`Estado ${params.status}, tipo ${params.type}, grupo ${params.group}. ` +
			`Inicia ${params.start ?? 'desconocido'}, ` +
			(params.end ? `termina ${params.end}.` : `duración ${params.duration ?? '?'} días.`),
		fallbackSummary: 'Tabla de planificación',
		fallbackEmpty: 'No hay elementos que coincidan con el filtro actual.',
		fallbackNotScheduled: 'No programado',
		fallbackHeaders: {
			id: 'id',
			title: 'título',
			type: 'tipo',
			status: 'estado',
			group: 'grupo',
			start: 'inicio',
			endOrDuration: 'fin / duración'
		},
		duration: (params: Params) => `${params.n} d`
	},

	filter: {
		assigneeLabel: 'Asignado a',
		moreFilters: 'Filtros',
		allStatuses: 'Cualquier estado',
		allTypes: 'Cualquier tipo',
		anyone: 'Cualquier persona',
		allSprints: 'Cualquier sprint',
		sprintLabel: 'Sprint',
		labelLabel: 'Etiqueta',
		createdLabel: 'Creación',
		updatedLabel: 'Actualización',
		activeLabel: 'Filtros aplicados',
		help: 'Afina los resultados. Los cambios se aplican al instante.',
		chip: (params: Params) => `${params.label}: ${params.value}`,
		dateChip: (params: Params) => `${params.label}: ${params.from} – ${params.to}`,
		remove: (params: Params) => `Quitar filtro: ${params.name}`,
		searchLabel: 'Buscar',
		searchPlaceholder: 'Buscar por título, contenido o ID…',
		graphSearchPlaceholder: 'Buscar por título o contenido…',
		statusLabel: 'Estado',
		statusCategoryLabel: 'Finalización',
		statusCategoryOpen: 'Sin finalizar',
		statusCategoryClosed: 'Finalizados o cancelados',
		typeLabel: 'Tipo',
		typePlaceholder: 'bug, tarea…',
		clearButton: 'Limpiar filtros',
		sprintPlaceholder: 'ej. Sprint-1',
		viewLevel: 'Agrupar por',
		flat: 'Sin agrupar',
		groupBySprint: 'Sprint',
		groupByEpic: 'Épica',
		myIssues: 'Mis incidencias',
		unassigned: 'Sin asignar',
		selectAssignees: 'Filtrar miembros…',
		assigneesSelected: (params: Params) => `${params.n} asignados`,
		assigneePopoverLabel: 'Filtrar por asignados',
		assigneeSearchLabel: 'Buscar asignados',
		assigneeSearchPlaceholder: 'Buscar miembros…',
		meBadge: 'Yo',
		setAsMeAria: (params: Params) => `Marcar a ${params.name} como yo`,
		noMatchingAssignees: 'No hay miembros coincidentes.',
		clearAssignees: 'Limpiar asignados',
		done: 'Listo',
		closeFiltersAria: 'Cerrar filtros',
		pickMeTitle: '¿Quién eres?',
		pickMeHint: 'Elige tu nombre para filtrar tus incidencias con un clic.',
		closeIdentityAria: 'Cerrar selector de identidad'
	},

	theme: {
		switchToLight: 'Cambiar a tema claro',
		switchToDark: 'Cambiar a tema oscuro'
	},

	graph: {
		toggle3d: 'Alternar modo 3D'
	},

	proxy: {
		dismissAria: 'Ocultar advertencia de proxy'
	},

	wizard: {
		headTitle: 'Configura tu proyecto',
		headBody:
			'Tu carpeta aún no tiene una configuración .quill.md/. Elige una ruta abajo para comenzar. Puedes editar o agregar plantillas más tarde desde Ajustes.',
		step1Title: '1. Elige cómo configurar plantillas',
		step2Title: '2. Elige un framework',
		step2Body:
			'Selecciona uno de los 20 frameworks estándar de la industria. Se instalará el conjunto completo de categorías y estados.',
		builtinTitle: 'Usar un framework',
		builtinBody:
			'Elige de entre los frameworks ágiles como Scrum, Kanban, XP, o SAFe. Recomendado para la mayoría.',
		builtinAria: 'Usar un framework',
		customTitle: 'Crear la tuya propia',
		customBody:
			'Crea tu propia categoría desde cero usando el nuevo Editor Visual. Define los íconos, colores y campos que necesites.',
		customAria: 'Crear tus propias plantillas',
		customTooltip: 'Próximamente — el editor de plantillas en la app es un paso futuro',
		applyButton: 'Aplicar y continuar',
		applyTooltip: 'Escribir el framework seleccionado en .quill.md/',
		applyTooltipDisabled: 'Selecciona un framework para continuar',
		applying: 'Aplicando…',
		cancel: 'Cancelar',
		noFolder: 'No hay carpeta local abierta. Usa "Abrir carpeta local" en el inicio.',
		applyError: (params: Params) => `Error al escribir la configuración: ${params.msg}`,
		selectFrameworkAria: (params: Params) => `Seleccionar framework ${params.name}`,
		frameworkIncludes: (params: Params) =>
			`Incluye ${params.templates} plantillas · ${params.statuses} estados`,
		presetCount: (params: Params) => `${params.n} opciones disponibles`,
		previewTitle: 'Vista previa del marco',
		aboutPreset: 'Acerca de este marco',
		previewEmpty: 'Elige un marco para ver qué estados y tipos de incidencia se instalarán.',
		previewStatuses: 'Estados',
		previewTypes: 'Tipos de incidencia',
		recommended: 'Recomendado'
	},
	sprint: {
		progress: 'Progreso del Sprint',
		stories: 'Historias',
		points: 'Puntos de Historia',
		progressLabel: 'Progreso',
		pointsUnit: 'pts'
	},
	wiki: {
		new: 'Nueva Página Wiki',
		empty: 'No se encontraron páginas wiki.',
		selectPage: 'Selecciona una página en la barra lateral para comenzar'
	},
	adr: {
		new: 'Nuevo ADR',
		empty: 'No se encontraron ADRs.',
		selectPage: 'Selecciona un ADR en la barra lateral para ver'
	},
	backlogView: {
		tabEpic: 'Por Epic',
		tabUseCase: 'Por Caso de Uso',
		unparented: 'Historias Sin Clasificar',
		noStories: 'No hay historias en este grupo.'
	},
	sprintPlanner: {
		selectSprint: 'Selecciona un Sprint para planificar',
		unlink: 'Desvincular',
		linkStory: 'Vincular Historia',
		noUnassigned: '¡Todas las historias de usuario están asignadas a Sprints!',
		unassignedHeader: 'Historias de Usuario Sin Asignar',
		storiesInSprint: 'Historias en Sprint',
		noSprints: 'Aún no hay Sprints creados. ¡Crea un elemento Sprint para empezar!',
		emptySprint: 'Este sprint no tiene historias. ¡Vincula algunas abajo!',
		readyToPlan: 'Listo para Planificar',
		needsRefinement: 'Requiere Refinamiento (Falta Epic)',
		linkDisabledTooltip:
			'Esta historia debe estar vinculada a una Epic antes de poder asignarse a un Sprint.'
	},
	templateEditor: {
		preview: 'Vista Previa',
		unnamed: 'Categoría Sin Nombre',
		fieldsBadge: 'Campos',
		basicInfo: 'Información Básica',
		nameLabel: 'Nombre de la Categoría',
		idLabel: 'ID del Sistema',
		idHint: 'Identificador único en disco (solo minúsculas y guiones).',
		appearance: 'Apariencia Visual',
		icon: 'Ícono Representativo',
		color: 'Color de Énfasis',
		customColor: 'Color Personalizado',
		fieldsTitle: 'Campos de Datos',
		fieldsSubtitle: 'Atributos específicos que quieres registrar para este tipo de elemento.',
		addField: 'Añadir Campo',
		fieldName: 'Nombre del Campo',
		fieldType: 'Tipo de Dato',
		required: 'Obligatorio',
		key: 'Key',
		options: 'Opciones del Selector',
		optionsHint: 'Ingresa las opciones separadas por coma.',
		noFields: 'No has añadido ningún campo dinámico todavía.',
		sectionsTitle: 'Bloques de Contenido',
		sectionsSubtitle: 'Secciones de texto largo o descripciones que conforman el elemento.',
		addSection: 'Añadir Sección',
		types: {
			text: 'Texto Corto',
			longtext: 'Texto Largo',
			date: 'Fecha',
			number: 'Número',
			select: 'Selección Única',
			'multi-select': 'Selección Múltiple',
			user: 'Usuario',
			relations: 'Relaciones'
		},
		typesHelp: 'Información de tipos de dato',
		typesHelpText:
			'• Texto Corto: Para nombres o títulos cortos.\n• Texto Largo: Para descripciones o detalles extensos.\n• Fecha: Selector de calendario.\n• Número: Cantidades, estimaciones o métricas.\n• Selección Única/Múltiple: Etiquetas y categorías predefinidas.\n• Usuario: Asignar a miembros del equipo.\n• Relaciones: Bloqueos o dependencias con otros elementos.',
		basicHelp: '¿Qué es la información básica?',
		basicHelpText:
			'El Nombre es cómo verás tu categoría en los menús (ej. "Caso de Uso"). El ID del Sistema es el identificador único en disco; se usa internamente y no debe cambiar una vez creado.',
		appearanceHelp: '¿Para qué sirve la apariencia?',
		appearanceHelpText:
			'El ícono y el color permitirán identificar visualmente los elementos de esta categoría en los tableros Kanban, diagramas Gantt y listas.',
		fieldsHelp: '¿Qué son los campos de datos?',
		fieldsHelpText:
			'Los campos son propiedades específicas (metadatos) que quieres registrar para este elemento (ej. Prioridad, Puntos de Esfuerzo, o Fecha Límite). Aparecerán en el panel derecho del elemento.',
		sectionsHelp: '¿Qué son los bloques de contenido?',
		sectionsHelpText:
			'Son las áreas principales de texto libre donde puedes escribir Markdown. Útiles para secciones como "Criterios de Aceptación", "Contexto" o "Pasos para reproducir". Aparecerán en el cuerpo central del elemento.',
		loadExample: 'Cargar Ejemplo Muestra',
		example: {
			name: 'Incidente Crítico',
			f1: 'Prioridad',
			f2: 'Fecha del Evento',
			f3: 'Reportado Por',
			f4: 'Sistemas Afectados',
			s1: 'Descripción del Fallo',
			s2: 'Pasos para Reproducir',
			s3: 'Plan de Mitigación'
		},
		relationsConfig: 'Restricciones de Relación',
		allowedTargets: 'Categorías Permitidas',
		allowedTargetsHint: 'Si no marcas ninguna, se permitirá vincular con cualquier elemento.',
		allowedRelationTypes: 'Tipos de Relación Permitidos',
		allowedRelationTypesHint:
			'Si no marcas ninguno, se permitirán todos los tipos (Padre, Hijo, Bloquea, etc.).',
		namePlaceholder: 'Ej. Requerimiento Técnico',
		idPlaceholder: 'ej. requerimiento-tecnico',
		removeField: 'Eliminar campo',
		fieldPlaceholder: 'Ej. Prioridad',
		optionsPlaceholder: 'Alta, Media, Baja',
		sectionPlaceholder: 'Nombre de la sección',
		removeSection: 'Eliminar sección'
	},
	todo: {
		placeholder: '- [ ] Tu próxima tarea...',
		newPrompt: 'Ingresa el nombre de la nueva lista To-Do:',
		renamePrompt: 'Ingresa el nuevo nombre:',
		alreadyExists: 'Ya existe una lista con este nombre.',
		deleteConfirm: '¿Estás seguro de que quieres eliminar esta lista?',
		newList: 'Nueva Lista',
		emptyLists: 'No se encontraron listas To-Do.',
		selectPage: 'Selecciona una lista de la barra lateral para comenzar'
	},
	deployProtection: {
		branchCreatedBadge: 'Rama inicializada',
		branchCreatedTitle: (params: Params) =>
			`Se creó la rama "${params.branch}" — evita ejecuciones innecesarias de deploy`,
		branchCreatedBody:
			'Si creaste este proyecto en Vercel o Cloudflare, los commits en la rama de Quill.md pueden disparar builds o workers innecesarios. Sigue los pasos o genera automáticamente la configuración.',
		pageTitle: 'Protección de Deploy y Workers',
		pageSubtitle:
			'Evita que Vercel o Cloudflare ejecuten builds o workers cuando Quill.md guarda cambios en su rama. Puedes volver aquí en cualquier momento si cambias de plataforma de deploy.',
		settingsHeading: 'Protección de Deploy (CI/CD)',
		settingsDescription:
			'Configura Vercel o Cloudflare para que los commits en la rama de Quill.md no disparen workers ni deploys innecesarios.',
		settingsOpenButton: 'Ir a Deploy / CI',
		targetBranchLabel: 'Rama objetivo',
		providerVercel: 'Vercel',
		providerCloudflare: 'Cloudflare',
		manualStepsHeading: 'Configuración manual',
		autoGenerateHeading: 'Generación automática',
		copy: 'Copiar',
		copied: 'Copiado',
		readOnlyHint:
			'Inicia sesión con un Personal Access Token (o abre el proyecto en modo local) para generar los archivos automáticamente.',
		vercelStep1:
			'Opción A (Automática / Recomendada): Agrega git.deploymentEnabled en vercel.json para desactivar los deploys en esta rama y .vercelignore para excluir .quill.md/.',
		vercelStep2:
			'Opción B (Dashboard de Vercel): Ve a Project Settings → Git → Ignored Build Step y pega el siguiente comando:',
		vercelGenerateButton: 'Generar vercel.json y .vercelignore',
		vercelGenerating: 'Generando configuración de Vercel…',
		vercelAutoHint:
			'Si ya tienes un vercel.json, conserva tu configuración actual y agrega la exclusión para esta rama, además de ignorar .quill.md/ en .vercelignore.',
		cloudflareStep1:
			'Opción A (Recomendada — Dashboard): Ve a Workers & Pages → tu proyecto → Settings → Build → Branch control y excluye esta rama de los preview builds.',
		cloudflareStep2:
			'Opción B (Build watch paths): En Settings → Build → Build watch paths, añade .quill.md/* a las rutas excluidas.',
		cloudflareStep3:
			'Opción C (Script de omisión): Genera el script auxiliar abajo y antepón este comando en tu Build command de Cloudflare:',
		cloudflareGenerateButton: 'Generar .cfignore y script de omisión',
		cloudflareGenerating: 'Generando archivos de Cloudflare…',
		cloudflareAutoHint:
			'Crea .cfignore (excluyendo .quill.md/) y scripts/skip-quill-build.sh para salir con código 0 cuando CF_PAGES_BRANCH o WORKERS_CI_BRANCH coincida con la rama de Quill.md.',
		successCommitted: (params: Params) =>
			`Generado y guardado en la rama "${params.branch}": ${params.files}`,
		successLocal: (params: Params) => `Generado localmente: ${params.files}`,
		errorGeneric: (params: Params) => `No se pudieron generar los archivos: ${params.msg}`,
		revisitHint:
			'Puedes volver a esta sección en cualquier momento desde Deploy / CI en la barra lateral o desde Ajustes.',
		dismissButton: 'Entendido, hacerlo después',
		openFullSection: 'Abrir sección completa de Deploy / CI'
	},
	conflict: {
		title: 'Resolver conflictos de sincronización',
		closeAria: 'Cerrar diálogo de resolución de conflictos',
		countBadge: (params: Params) => `${params.n} conflicto${params.n === 1 ? '' : 's'}`,
		description:
			'Otro colaborador modificó el mismo archivo en la rama remota mientras editabas. Elige qué versión conservar para cada archivo.',
		bulkLabel: 'Aplicar a todos los conflictos:',
		keepAllTheirs: 'Conservar todos los remotos',
		keepAllMine: 'Conservar todos los míos',
		badgeDelete: 'Eliminado localmente',
		badgeRemoteDeleted: 'Eliminado en remoto',
		badgeModified: 'Modificado en ambos lados',
		showPreview: 'Comparar versiones',
		hidePreview: 'Ocultar comparación',
		localLabel: 'Tu versión local',
		remoteLabel: 'Versión remota',
		deletedLocally: '(Este archivo fue eliminado localmente)',
		deletedRemotely: '(Este archivo fue eliminado en la rama remota)',
		keepTheirs: 'Conservar remoto',
		keepMine: 'Conservar el mío',
		empty: 'Todos los conflictos resueltos.',
		cancel: 'Cerrar',
		resolveButton: 'Resolver conflictos',
		autoRebasedNotice: 'Auto-rebased sobre los últimos cambios remotos.',
		localModifiedError:
			'Este archivo fue modificado externamente en disco desde que se cargó. Recarga antes de guardar para no sobrescribir cambios externos.'
	},
	environments: {
		settingsHeading: 'Entornos e Idiomas',
		settingsDescription:
			'Escala tu carpeta .quill.md/ en entornos por idioma (metadatos sincronizados) o etapas de despliegue (dev / qa / prod) con issues conectados.',
		settingsButton: 'Configurar entornos',
		wizard: {
			title: 'Configurar Entornos',
			subtitle:
				'Organiza la documentación dentro de .quill.md/envs/ para múltiples idiomas, etapas de despliegue o ámbitos personalizados sin afectar proyectos simples.',
			step1Badge: 'Paso 1 de 2 — Propósito',
			step2Badge: 'Paso 2 de 2 — Personalizar',
			choosePreset: '¿Cómo quieres organizar tus entornos?',
			presetLanguagesTitle: 'Idiomas (ej. Español e Inglés)',
			presetLanguagesDesc:
				'Mantén la documentación traducida mientras se sincronizan automáticamente estado, asignado, fechas, prioridad y sprint entre idiomas.',
			presetLanguagesBadge: 'Sincroniza metadatos',
			presetStagesTitle: 'Etapas / Ambientes (Dev, QA, Prod)',
			presetStagesDesc:
				'Gestiona el trabajo por etapa con issues vinculados entre sí manteniendo estado y avance independientes en cada etapa.',
			presetStagesBadge: 'Estado independiente',
			presetHybridTitle: 'Híbrido / Personalizado (Idiomas + Etapas)',
			presetHybridDesc:
				'Combina carpetas anidadas (ej. es/qa, es/prod, en/qa, en/prod) y elige la política de sincronización por entorno.',
			presetHybridBadge: 'Rutas flexibles',
			configureTitle: 'Revisa y personaliza tus entornos',
			syncPolicyInfo:
				'La sincronización de metadatos propaga estado, asignado, etiquetas, fechas, prioridad y story points conservando título y cuerpo en cada idioma. Solo vínculo mantiene el estado independiente por etapa.',
			fieldName: 'Nombre',
			fieldNamePlaceholder: 'ej. Español, QA, Producción',
			fieldPath: 'Ruta de carpeta (bajo .quill.md/envs/)',
			fieldPathPlaceholder: 'ej. es o es/prod',
			fieldSyncPolicy: 'Política de sincronización',
			policyMetadata: 'Sincronizar metadatos (Idiomas)',
			policyLinkedOnly: 'Solo vínculo (Etapas)',
			defaultBadge: 'Por defecto',
			setDefault: 'Definir por defecto',
			removeEnv: 'Quitar',
			addEnv: 'Agregar entorno',
			seedFromRoot:
				'Copiar y vincular los issues actuales de .quill.md/issues/ dentro de estos entornos',
			back: 'Atrás',
			cancel: 'Cancelar',
			continue: 'Continuar',
			apply: 'Crear entornos',
			errorEmptyList: 'Agrega al menos un entorno.',
			errorEmptyName: 'Cada entorno debe tener un nombre.',
			errorInvalidPath: 'Usa una ruta relativa válida (letras, números, guiones o barras).',
			errorDuplicatePath: 'Cada entorno debe tener una ruta única.'
		},
		switcher: {
			ariaLabel: 'Entorno activo',
			enable: 'Entornos',
			select: 'Cambiar entorno',
			manage: 'Administrar entornos…',
			policyMetadataShort: 'Sincronizado',
			policyLinkedOnlyShort: 'Etapa'
		},
		linked: {
			heading: 'Vinculado en otros entornos',
			empty: 'Aún no está vinculado con otros entornos.',
			cloneTo: 'Vincular a entorno…',
			cloning: 'Vinculando…',
			openInEnv: (params: Params) => `Abrir en ${params.env}`,
			autoSyncedHint: 'El estado y los metadatos se sincronizan automáticamente entre idiomas.'
		}
	}
};
