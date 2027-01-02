import { loadConfig } from '../../../src/lib/services/config-loader.ts';
import {
	loadTemplates,
	TEMPLATES_DIRECTORY,
	validateTemplateShape
} from '../../../src/lib/services/template-loader.ts';
import { WorkspaceError, type WorkspaceContext } from '../workspace.ts';
import { isMissing } from './init.ts';

export async function getTemplates(workspace: WorkspaceContext) {
	try {
		return await loadTemplates(workspace.adapter);
	} catch (error) {
		if (error instanceof Error && isMissing(error.cause)) return [];
		throw error;
	}
}

export async function createTemplate(
	workspace: WorkspaceContext,
	templateJson: string | undefined,
	templateObject: Record<string, unknown> | undefined
) {
	if ((templateJson === undefined) === (templateObject === undefined)) {
		throw new WorkspaceError('INVALID_INPUT', 'Provide exactly one of template or templateJson.');
	}

	let input: unknown = templateObject;
	if (templateJson !== undefined) {
		try {
			input = JSON.parse(templateJson);
		} catch {
			throw new WorkspaceError('INVALID_INPUT', 'templateJson must contain valid JSON.');
		}
	}
	const template = validateTemplateShape(input);
	if (!/^[a-z0-9-]+$/.test(template.id)) {
		throw new WorkspaceError(
			'INVALID_INPUT',
			'Template ID must contain only lowercase letters, digits, and hyphens.'
		);
	}
	const config = await loadConfig(workspace.adapter);
	if (!config.statuses.some(({ id }) => id === template.default_status)) {
		throw new WorkspaceError(
			'INVALID_INPUT',
			'Template default_status must reference a project status.'
		);
	}
	const existing = await getTemplates(workspace);
	if (existing.some(({ id }) => id === template.id)) {
		throw new WorkspaceError('ALREADY_EXISTS', `Template ${template.id} already exists.`);
	}
	const path = `${TEMPLATES_DIRECTORY}/${template.id}.json`;
	await workspace.createTextFile(path, JSON.stringify(template, null, '\t') + '\n');
	return { id: template.id, path };
}
