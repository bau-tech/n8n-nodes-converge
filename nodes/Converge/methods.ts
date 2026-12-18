import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodePropertyOptions,
} from 'n8n-workflow';

import { BCF, convergeRequest } from './GenericFunctions';

const matches = (text: string, filter?: string) =>
	!filter || text.toLowerCase().includes(filter.toLowerCase());

function currentProject(ctx: ILoadOptionsFunctions): string {
	return ctx.getNodeParameter('projectId', '', { extractValue: true }) as string;
}

export async function searchProjects(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const rows = (await convergeRequest(this, 'GET', '/api/v1/projects')) as IDataObject[];
	return {
		results: rows
			.map((p) => ({ name: `${p.code} - ${p.name}`, value: p.project_id as string }))
			.filter((p) => matches(p.name, filter)),
	};
}

async function containers(ctx: ILoadOptionsFunctions, ifcOnly: boolean, filter?: string) {
	const projectId = currentProject(ctx);
	if (!projectId) return { results: [] };
	const rows = (await convergeRequest(
		ctx,
		'GET',
		`/api/v1/projects/${projectId}/containers`,
	)) as IDataObject[];
	return {
		results: rows
			.filter((c) => (!ifcOnly || c.doc_type === 'ifc') && matches(String(c.filename), filter))
			.map((c) => ({
				name: `${c.filename} (${c.status}, ${c.revision_code})`,
				value: c.container_id as string,
			})),
	};
}

export async function searchModels(this: ILoadOptionsFunctions, filter?: string) {
	return await containers(this, true, filter);
}

export async function searchDocuments(this: ILoadOptionsFunctions, filter?: string) {
	return await containers(this, false, filter);
}

async function extension(ctx: ILoadOptionsFunctions, key: string): Promise<INodePropertyOptions[]> {
	const projectId = currentProject(ctx);
	if (!projectId) return [];
	const extensions = (await convergeRequest(
		ctx,
		'GET',
		`${BCF}/projects/${projectId}/extensions`,
	)) as IDataObject;
	return ((extensions[key] as string[]) ?? []).map((v) => ({ name: v, value: v }));
}

export async function getTopicTypes(this: ILoadOptionsFunctions) {
	return await extension(this, 'topic_type');
}

export async function getTopicStatuses(this: ILoadOptionsFunctions) {
	return await extension(this, 'topic_status');
}

export async function getTopicPriorities(this: ILoadOptionsFunctions) {
	return await extension(this, 'priority');
}

export async function getReportTypes(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const rows = (await convergeRequest(this, 'GET', '/api/v1/reports')) as IDataObject[];
	return rows.map((r) => ({ name: String(r.title), value: String(r.type) }));
}

export async function getSuitabilityCodes(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	const codes = (await convergeRequest(this, 'GET', '/api/v1/suitability-codes')) as IDataObject;
	return Object.entries(codes).map(([code, text]) => ({ name: `${code} - ${text}`, value: code }));
}

export async function getIdsFiles(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const project = currentProject(this);
	if (!project) return [];
	const rows = (await convergeRequest(
		this,
		'GET',
		`/api/v1/projects/${project}/ids`,
	)) as IDataObject[];
	return rows.map((r) => ({
		name: String(r.title ?? r.filename ?? r.ids_id),
		value: String(r.ids_id),
	}));
}

export async function getStoreys(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const model = this.getNodeParameter('modelId', '', { extractValue: true }) as string;
	if (!model) return [];
	const path = `/api/v1/containers/${encodeURIComponent(model)}`;
	const version =
		(this.getNodeParameter('versionNo', 0) as number) ||
		((await convergeRequest(this, 'GET', path)) as IDataObject).version_no;
	const options = (await convergeRequest(
		this,
		'GET',
		`${path}/versions/${version}/drawings/options`,
	)) as IDataObject;
	return (options.storeys as IDataObject[]).map((s) => ({
		name: String(s.name),
		value: String(s.name),
	}));
}

export async function getCodeLists(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const project = currentProject(this);
	if (!project) return [];
	const rows = (await convergeRequest(this, 'GET', '/api/v1/classification/systems', {
		qs: { project_id: project },
	})) as IDataObject[];
	return rows.map((r) => ({
		name: [r.name, r.edition].filter(Boolean).join(' '),
		value: String(r.system_id),
	}));
}
