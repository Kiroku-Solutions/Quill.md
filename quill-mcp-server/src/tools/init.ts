import { AdapterNotFoundError } from '../../../src/lib/adapters/errors.ts';
import { CONFIG_FILE_PATH, validateConfigShape } from '../../../src/lib/services/config-loader.ts';
import { FRAMEWORK_PRESETS } from '../../../src/lib/services/framework-presets.ts';
import { FRAMEWORK_PRESETS_ES } from '../../../src/lib/services/framework-presets.es.ts';
import {
	TEMPLATES_DIRECTORY,
	validateTemplateShape
} from '../../../src/lib/services/template-loader.ts';
import { WorkspaceError, type WorkspaceContext } from '../workspace.ts';

export function listPresets(language: 'en' | 'es') {
	const presets = language === 'es' ? FRAMEWORK_PRESETS_ES : FRAMEWORK_PRESETS;
	return presets.map(({ id, name, description }) => ({ id, name, description }));
}

export async function initPreset(
	workspace: WorkspaceContext,
	presetId: string,
	language: 'en' | 'es'
) {
	const presets = language === 'es' ? FRAMEWORK_PRESETS_ES : FRAMEWORK_PRESETS;
	const preset = presets.find(({ id }) => id === presetId);
	if (!preset) {
		throw new WorkspaceError(
			'INVALID_INPUT',
			'Unknown preset. Call quill_list_presets for valid IDs.',
			{
				presetId
			}
		);
	}

	const config = validateConfigShape(preset.config);
	const files = preset.templates.map((template) => {
		const filepath = `${TEMPLATES_DIRECTORY}/${template.id}.json`;
		return {
			path: filepath,
			text: JSON.stringify(validateTemplateShape(template, filepath), null, '\t') + '\n'
		};
	});
	for (const filepath of [CONFIG_FILE_PATH, ...files.map(({ path }) => path)]) {
		try {
			await workspace.adapter.readTextFile(filepath);
		} catch (error) {
			if (isMissing(error)) continue;
			throw error;
		}
		throw new WorkspaceError('ALREADY_EXISTS', `Preset would overwrite ${filepath}.`, {
			path: filepath
		});
	}

	const created: typeof files = [];
	try {
		for (const file of files) {
			await workspace.createTextFile(file.path, file.text);
			created.push(file);
		}
		await workspace.createTextFile(CONFIG_FILE_PATH, JSON.stringify(config, null, '\t') + '\n');
	} catch (error) {
		for (const file of created.reverse()) {
			try {
				if ((await workspace.adapter.readTextFile(file.path)) === file.text) {
					await workspace.adapter.removeFile(file.path);
				}
			} catch (cleanupError) {
				console.error('Could not roll back preset file:', file.path, cleanupError);
			}
		}
		throw error;
	}
	return { presetId, language, templates: preset.templates.map(({ id }) => id) };
}

export function isMissing(error: unknown): boolean {
	return (
		error instanceof AdapterNotFoundError ||
		(error instanceof Error && 'code' in error && error.code === 'ENOENT')
	);
}
