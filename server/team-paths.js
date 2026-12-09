/** @param {unknown} path */
export function quillPath(path) {
	return (
		typeof path === 'string' &&
		path.length < 1024 &&
		path.startsWith('.quill.md/') &&
		// Git paths must exclude control characters, including NUL and line breaks.
		// eslint-disable-next-line no-control-regex
		!/[\\:\x00-\x1f\x7f]/.test(path) &&
		path
			.split('/')
			.every((part) => part && part !== '.' && part !== '..' && part.toLowerCase() !== '.git')
	);
}
/** @param {string} role @param {string} path @param {string|null} [root] */
export function allowedPath(role, path, root = null) {
	if (!quillPath(path) || (root && !path.startsWith(root + '/'))) return false;
	if (role === 'admin') return true;
	return (
		role === 'editor' &&
		/^\.quill\.md\/(?:envs\/(?:[^/]+\/)+)?issues\/(?:open\/|closed\/)?[^/]+\.md$/.test(path)
	);
}

/** @param {string} path @param {string|null} root */
export function sharedPath(path, root) {
	return (
		quillPath(path) &&
		(!root ||
			path.startsWith(root + '/') ||
			path === '.quill.md/config.json' ||
			path.startsWith('.quill.md/templates/'))
	);
}
/** @param {string} branch */
export function validBranch(branch) {
	return (
		typeof branch === 'string' &&
		branch.length <= 200 &&
		branch
			.split('/')
			.every(
				(part) =>
					/^[\w-][\w.-]*$/.test(part) &&
					!part.endsWith('.') &&
					!part.endsWith('.lock') &&
					!part.includes('..')
			)
	);
}
/** @param {string} root */
export function validRoot(root) {
	return (
		quillPath(root) &&
		/^\.quill\.md\/(?:envs\/(?:[^/]+\/)+)?issues(?:\/(?:open|closed))?$/.test(root)
	);
}
