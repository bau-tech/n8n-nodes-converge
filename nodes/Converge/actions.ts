import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError, sleep } from 'n8n-workflow';

import {
	BCF,
	compact,
	convergeRequest,
	drawingsOf,
	fileNameFrom,
	listTopics,
	multipartFile,
} from './GenericFunctions';

type Result = IDataObject | IDataObject[] | INodeExecutionData;
type Handler = (ctx: IExecuteFunctions, i: number) => Promise<Result>;

const API = '/api/v1';

const param = <T = string>(ctx: IExecuteFunctions, name: string, i: number, fallback?: T) =>
	ctx.getNodeParameter(name, i, fallback) as T;

/** The value of a field or resource locator, safe to put into a URL path. */
function id(ctx: IExecuteFunctions, name: string, i: number): string {
	const value = String(ctx.getNodeParameter(name, i, '', { extractValue: true })).trim();
	if (!value) {
		throw new NodeOperationError(ctx.getNode(), `Parameter "${name}" is empty`, { itemIndex: i });
	}
	return encodeURIComponent(value);
}

const get = async (ctx: IExecuteFunctions, path: string, qs?: IDataObject) =>
	await convergeRequest(ctx, 'GET', path, qs ? { qs: compact(qs) } : {});

/** Applies Return All / Limit to lists the API hands out whole. */
function limited(ctx: IExecuteFunctions, i: number, rows: IDataObject[]): IDataObject[] {
	return param<boolean>(ctx, 'returnAll', i) ? rows : rows.slice(0, param<number>(ctx, 'limit', i));
}

/** The version the user gave, or the file's current one when it is 0. */
async function versionOf(ctx: IExecuteFunctions, i: number, container: string): Promise<number> {
	const version = param<number>(ctx, 'versionNo', i, 0);
	if (version) return version;
	return (await get(ctx, `${API}/containers/${container}`)).version_no as number;
}

async function versionPath(ctx: IExecuteFunctions, i: number): Promise<string> {
	const container = id(ctx, 'modelId', i);
	return `${API}/containers/${container}/versions/${await versionOf(ctx, i, container)}`;
}

const split = (value: unknown, separator: string) =>
	String(value ?? '')
		.split(separator)
		.map((part) => part.trim())
		.filter(Boolean);

/** The name the uploaded file gets: the one typed in, else the input file's. */
function uploadName(ctx: IExecuteFunctions, i: number): string {
	const binary = ctx.helpers.assertBinaryData(i, param(ctx, 'binaryPropertyName', i));
	const name = param(ctx, 'fileName', i, '') || binary.fileName;
	if (!name) {
		throw new NodeOperationError(ctx.getNode(), 'The input file has no name; set "File Name"', {
			itemIndex: i,
		});
	}
	return name;
}

async function upload(ctx: IExecuteFunctions, i: number, path: string): Promise<IDataObject> {
	const property = param(ctx, 'binaryPropertyName', i);
	const binary = ctx.helpers.assertBinaryData(i, property);
	const buffer = await ctx.helpers.getBinaryDataBuffer(i, property);
	const { body, headers } = multipartFile(uploadName(ctx, i), binary.mimeType, buffer);
	const response = await convergeRequest(ctx, 'POST', path, { body, headers, json: false });
	return (typeof response === 'string' ? JSON.parse(response) : response) as IDataObject;
}

/** Fetches or creates a file and hands it on as binary data. */
async function fileResult(
	ctx: IExecuteFunctions,
	i: number,
	method: 'GET' | 'POST',
	path: string,
	fallbackName: string,
	body?: IDataObject,
): Promise<INodeExecutionData> {
	const response = await convergeRequest(ctx, method, path, {
		...(body
			? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
			: {}),
		json: false,
		encoding: 'arraybuffer',
		returnFullResponse: true,
	});
	const fileName = fileNameFrom(response.headers['content-disposition'], fallbackName);
	const data = await ctx.helpers.prepareBinaryData(
		Buffer.from(response.body as Buffer),
		fileName,
		response.headers['content-type'],
	);
	return {
		json: { fileName, mimeType: data.mimeType },
		binary: { [param(ctx, 'outputField', i)]: data },
	};
}

const issueFields = (fields: IDataObject): IDataObject => {
	const out = compact(fields);
	if (out.labels !== undefined) out.labels = split(out.labels, ',');
	return out;
};

const projectPath = (ctx: IExecuteFunctions, i: number) =>
	`${API}/projects/${id(ctx, 'projectId', i)}`;

const documentPath = (ctx: IExecuteFunctions, i: number) =>
	`${API}/containers/${id(ctx, 'documentId', i)}`;

const topicsPath = (ctx: IExecuteFunctions, i: number) =>
	`${BCF}/projects/${id(ctx, 'projectId', i)}/topics`;

const topicPath = (ctx: IExecuteFunctions, i: number) =>
	`${topicsPath(ctx, i)}/${id(ctx, 'topicId', i)}`;

/** Waits for a drawing job, which Converge runs in the background. */
async function finishedDrawings(
	ctx: IExecuteFunctions,
	i: number,
	jobId: string,
	seconds: number,
): Promise<IDataObject> {
	const deadline = Date.now() + seconds * 1000;
	for (;;) {
		const job = (await get(ctx, `${API}/drawings/jobs/${jobId}`)) as IDataObject;
		if (job.status === 'complete') return job;
		if (job.status === 'failed') {
			throw new NodeOperationError(ctx.getNode(), `Drawing failed: ${job.error}`, {
				itemIndex: i,
			});
		}
		if (Date.now() >= deadline) {
			throw new NodeOperationError(
				ctx.getNode(),
				`The drawings were not finished after ${seconds} s (job ${jobId} is still running)`,
				{ itemIndex: i },
			);
		}
		await sleep(3000);
	}
}

/** A project's mapping rules of one code list, run against a model version. */
async function ruleRun(ctx: IExecuteFunctions, i: number, action: 'match' | 'apply') {
	const container = id(ctx, 'modelId', i);
	return (await convergeRequest(
		ctx,
		'POST',
		`${projectPath(ctx, i)}/classification/rules/${action}`,
		{
			body: compact({
				container_id: decodeURIComponent(container),
				version_no: await versionOf(ctx, i, container),
				system_id: param(ctx, 'systemId', i),
				only_missing: param<boolean>(ctx, 'onlyMissing', i),
				...(action === 'apply'
					? { dry_run: param<boolean>(ctx, 'dryRun', i), note: param(ctx, 'note', i, '') }
					: {}),
			}),
		},
	)) as IDataObject;
}

export const handlers: Record<string, Handler> = {
	'project:getAll': async (ctx, i) => limited(ctx, i, await get(ctx, `${API}/projects`)),
	'project:get': async (ctx, i) => await get(ctx, projectPath(ctx, i)),
	'project:getMembers': async (ctx, i) =>
		limited(ctx, i, await get(ctx, `${projectPath(ctx, i)}/members`)),
	'project:getWorkspaces': async (ctx, i) =>
		limited(ctx, i, await get(ctx, `${API}/workspaces`)),

	'model:getAll': async (ctx, i) => {
		const rows = (await get(ctx, `${projectPath(ctx, i)}/containers`)) as IDataObject[];
		const models = rows.filter((row) => row.doc_type === 'ifc');
		return limited(ctx, i, models);
	},
	'model:getStatus': async (ctx, i) => await get(ctx, `${await versionPath(ctx, i)}/model`),
	'model:getSummary': async (ctx, i) =>
		await get(ctx, `${await versionPath(ctx, i)}/model/summary`),
	'model:getTypes': async (ctx, i) => await get(ctx, `${await versionPath(ctx, i)}/model/types`),
	'model:getPropertyNames': async (ctx, i) =>
		await get(ctx, `${await versionPath(ctx, i)}/property-names`),
	'model:getElement': async (ctx, i) => {
		const globalId = id(ctx, 'globalId', i);
		return await get(ctx, `${await versionPath(ctx, i)}/elements/${globalId}`);
	},
	'model:getElements': async (ctx, i) => {
		const path = `${await versionPath(ctx, i)}/elements`;
		const filters = param<IDataObject>(ctx, 'filters', i, {});
		const qs: IDataObject = {
			...filters,
			include: ((filters.include as string[]) ?? []).join(','),
			where_property: split(filters.where_property, '\n'),
		};
		const max = param<boolean>(ctx, 'returnAll', i) ? Infinity : param<number>(ctx, 'limit', i);
		const out: IDataObject[] = [];
		for (;;) {
			const limit = Math.min(1000, max - out.length);
			const page = await get(ctx, path, { ...qs, limit, offset: out.length });
			out.push(...(page.items as IDataObject[]));
			if (!page.items.length || out.length >= Math.min(max, page.total)) return out;
		}
	},
	'model:aggregate': async (ctx, i) => {
		const path = `${await versionPath(ctx, i)}/model/aggregate`;
		const options = param<IDataObject>(ctx, 'aggregateOptions', i, {});
		const { geometryOnly, where_property, maxGroups, ...rest } = options;
		return await get(ctx, path, {
			...rest,
			limit: maxGroups,
			group: param(ctx, 'group', i),
			metric: param(ctx, 'metric', i),
			scope: geometryOnly === false ? 'all' : 'geometry',
			where_property: split(where_property, '\n'),
		});
	},
	'model:compare': async (ctx, i) => {
		const { maxElements, ...options } = param<IDataObject>(ctx, 'compareOptions', i, {});
		return await get(ctx, `${API}/containers/${id(ctx, 'modelId', i)}/compare`, {
			...options,
			limit: maxElements,
			from_version: param<number>(ctx, 'fromVersion', i),
			to_version: param<number>(ctx, 'toVersion', i),
		});
	},

	'document:getAll': async (ctx, i) => {
		const filters = param<IDataObject>(ctx, 'filters', i, {});
		return limited(ctx, i, await get(ctx, `${projectPath(ctx, i)}/containers`, filters));
	},
	'document:get': async (ctx, i) => await get(ctx, documentPath(ctx, i)),
	'document:getVersions': async (ctx, i) =>
		limited(ctx, i, await get(ctx, `${documentPath(ctx, i)}/versions`)),
	'document:getHistory': async (ctx, i) =>
		limited(ctx, i, await get(ctx, `${documentPath(ctx, i)}/events`)),
	'document:download': async (ctx, i) => {
		const version = param<number>(ctx, 'versionNo', i, 0);
		const base = documentPath(ctx, i);
		const path = version ? `${base}/versions/${version}/file` : `${base}/file`;
		return await fileResult(ctx, i, 'GET', path, id(ctx, 'documentId', i));
	},
	'document:upload': async (ctx, i) => {
		let path = `${projectPath(ctx, i)}/containers`;
		if (param<boolean>(ctx, 'addVersion', i)) {
			const name = uploadName(ctx, i).toLowerCase();
			const rows = (await get(ctx, path, { q: uploadName(ctx, i) })) as IDataObject[];
			const existing = rows.find((row) => String(row.filename).toLowerCase() === name);
			if (existing) path = `${API}/containers/${existing.container_id}/versions`;
		}
		return await upload(ctx, i, path);
	},
	'document:uploadVersion': async (ctx, i) =>
		await upload(ctx, i, `${documentPath(ctx, i)}/versions`),
	'document:move': async (ctx, i) =>
		await convergeRequest(ctx, 'POST', `${documentPath(ctx, i)}/move`, {
			body: compact({
				...param<IDataObject>(ctx, 'moveOptions', i, {}),
				status: param(ctx, 'status', i),
			}),
		}),
	'document:setGate': async (ctx, i) => {
		const path = `${documentPath(ctx, i)}/${param(ctx, 'gate', i)}`;
		if (param<boolean>(ctx, 'withdraw', i)) return await convergeRequest(ctx, 'DELETE', path);
		return await convergeRequest(ctx, 'POST', path, {
			qs: { version_no: param<number>(ctx, 'gateVersion', i) },
		});
	},
	'document:setSuitability': async (ctx, i) =>
		await convergeRequest(ctx, 'PATCH', `${documentPath(ctx, i)}/suitability`, {
			body: { code: param(ctx, 'code', i) },
		}),

	'drawing:generate': async (ctx, i) => {
		const path = `${await versionPath(ctx, i)}/drawings`;
		const views = param<string[]>(ctx, 'views', i);
		const { timeout, ...options } = param<IDataObject>(ctx, 'drawingOptions', i, {});
		let storeys = param<string[]>(ctx, 'storeys', i, []);
		// Ceiling plans are drawn of the same storeys as floor plans.
		const plans = views.includes('plans') || views.includes('ceiling_plans');
		if (plans && !storeys.length) {
			const available = (await get(ctx, `${path}/options`)) as IDataObject;
			storeys = (available.storeys as IDataObject[]).map((s) => String(s.name));
		}
		const started = (await convergeRequest(ctx, 'POST', path, {
			body: {
				...options,
				storeys: plans ? storeys : [],
				ceiling_plans: views.includes('ceiling_plans'),
				sections: views.includes('sections'),
				elevations: views.includes('elevations'),
				schedules: views.includes('schedules'),
			},
		})) as IDataObject;
		if (!param<boolean>(ctx, 'wait', i)) return started;
		return await finishedDrawings(ctx, i, String(started.job_id), Number(timeout ?? 600));
	},
	'drawing:getJob': async (ctx, i) =>
		await get(ctx, `${API}/drawings/jobs/${id(ctx, 'jobId', i)}`),
	'drawing:getAll': async (ctx, i) => {
		const rows = (await get(ctx, `${projectPath(ctx, i)}/containers`)) as IDataObject[];
		return limited(ctx, i, drawingsOf(rows, param<boolean>(ctx, 'pdfOnly', i)));
	},
	'drawing:getRegister': async (ctx, i) => {
		const format = param(ctx, 'registerFormat', i);
		const query = compact({ format, model: param(ctx, 'modelName', i, '') });
		const search = new URLSearchParams(query as Record<string, string>).toString();
		const path = `${projectPath(ctx, i)}/drawings/register?${search}`;
		if (format !== 'json') {
			return await fileResult(ctx, i, 'GET', path, `drawing-register.${format}`);
		}
		const register = (await get(ctx, path)) as IDataObject;
		return (register.models as IDataObject[]).flatMap((group) =>
			(group.drawings as IDataObject[]).map((drawing) => ({ model: group.model, ...drawing })),
		);
	},

	'classification:getSummary': async (ctx, i) =>
		await get(ctx, `${await versionPath(ctx, i)}/classification`),
	'classification:getSystems': async (ctx, i) =>
		limited(
			ctx,
			i,
			await get(ctx, `${API}/classification/systems`, {
				project_id: decodeURIComponent(id(ctx, 'projectId', i)),
			}),
		),
	'classification:getCodes': async (ctx, i) => {
		const path = `${API}/classification/systems/${id(ctx, 'systemId', i)}/codes`;
		const filters = param<IDataObject>(ctx, 'codeFilters', i, {});
		const qs: IDataObject = compact({ search: filters.search, parent: filters.parent });
		// An empty parent asks for the top level, so it is added after the empty values are dropped.
		if (filters.topLevel) qs.parent = '';
		const max = param<boolean>(ctx, 'returnAll', i) ? Infinity : param<number>(ctx, 'limit', i);
		const out: IDataObject[] = [];
		for (;;) {
			const limit = Math.min(500, max - out.length);
			const page = (await convergeRequest(ctx, 'GET', path, {
				qs: { ...qs, limit, offset: out.length },
			})) as IDataObject;
			const codes = page.codes as IDataObject[];
			out.push(...codes);
			if (!codes.length || out.length >= Math.min(max, page.total as number)) return out;
		}
	},
	'classification:getRules': async (ctx, i) =>
		await get(ctx, `${projectPath(ctx, i)}/classification/rules`, {
			system_id: param(ctx, 'systemId', i),
		}),
	'classification:matchRules': async (ctx, i) => await ruleRun(ctx, i, 'match'),
	'classification:applyRules': async (ctx, i) => await ruleRun(ctx, i, 'apply'),
	'classification:makeIds': async (ctx, i) =>
		await convergeRequest(ctx, 'POST', `${projectPath(ctx, i)}/classification/rules/ids`, {
			body: { system_id: param(ctx, 'systemId', i) },
		}),
	'classification:setDocumentCode': async (ctx, i) =>
		await convergeRequest(ctx, 'PATCH', `${documentPath(ctx, i)}/classification`, {
			body: { code: param(ctx, 'classificationCode', i, '') },
		}),

	'issue:getAll': async (ctx, i) => {
		const filters = compact(param<IDataObject>(ctx, 'filters', i, {}));
		const filter = Object.entries(filters)
			.map(([key, value]) => `${key} eq '${String(value).replace(/'/g, "''")}'`)
			.join(' and ');
		const limit = param<boolean>(ctx, 'returnAll', i) ? undefined : param<number>(ctx, 'limit', i);
		return await listTopics(ctx, id(ctx, 'projectId', i), limit, filter);
	},
	'issue:get': async (ctx, i) => await get(ctx, topicPath(ctx, i)),
	'issue:create': async (ctx, i) =>
		await convergeRequest(ctx, 'POST', topicsPath(ctx, i), {
			body: {
				...issueFields(param<IDataObject>(ctx, 'additionalFields', i, {})),
				title: param(ctx, 'title', i),
			},
		}),
	'issue:update': async (ctx, i) => {
		const body = issueFields(param<IDataObject>(ctx, 'updateFields', i, {}));
		if (!Object.keys(body).length) {
			throw new NodeOperationError(ctx.getNode(), 'Add at least one field to update', {
				itemIndex: i,
			});
		}
		return await convergeRequest(ctx, 'PUT', topicPath(ctx, i), { body });
	},
	'issue:getComments': async (ctx, i) =>
		limited(ctx, i, await get(ctx, `${topicPath(ctx, i)}/comments`)),
	'issue:addComment': async (ctx, i) =>
		await convergeRequest(ctx, 'POST', `${topicPath(ctx, i)}/comments`, {
			body: { comment: param(ctx, 'comment', i) },
		}),

	'ids:getAll': async (ctx, i) => limited(ctx, i, await get(ctx, `${projectPath(ctx, i)}/ids`)),
	'ids:upload': async (ctx, i) => await upload(ctx, i, `${projectPath(ctx, i)}/ids`),
	'ids:run': async (ctx, i) => {
		const container = id(ctx, 'modelId', i);
		return await convergeRequest(ctx, 'POST', `${API}/ids/${id(ctx, 'idsId', i)}/run`, {
			qs: {
				container_id: decodeURIComponent(container),
				version_no: await versionOf(ctx, i, container),
			},
		});
	},
	'ids:getRuns': async (ctx, i) =>
		limited(ctx, i, await get(ctx, `${API}/ids/${id(ctx, 'idsId', i)}/runs`)),
	'ids:getRun': async (ctx, i) => await get(ctx, `${API}/ids/runs/${id(ctx, 'runId', i)}`),

	'clash:getRuns': async (ctx, i) =>
		limited(ctx, i, await get(ctx, `${API}/containers/${id(ctx, 'modelId', i)}/clash-runs`)),
	'clash:getRun': async (ctx, i) => await get(ctx, `${API}/clash-runs/${id(ctx, 'runId', i)}`),
	'clash:review': async (ctx, i) =>
		await convergeRequest(ctx, 'PATCH', `${API}/clash-runs/${id(ctx, 'runId', i)}/review`, {
			body: compact({
				clash_ids: split(param(ctx, 'clashIds', i), ','),
				status: param(ctx, 'status', i),
				topic_guid: param(ctx, 'topicId', i, ''),
			}),
		}),

	'report:getTypes': async (ctx) => await get(ctx, `${API}/reports`),
	'report:generate': async (ctx, i) => {
		const store = param<boolean>(ctx, 'store', i);
		const reportType = param(ctx, 'reportType', i);
		const format = param(ctx, 'format', i);
		const body = compact({
			...param<IDataObject>(ctx, 'reportOptions', i, {}),
			report_type: reportType,
			project_id: decodeURIComponent(id(ctx, 'projectId', i)),
			model_id: String(ctx.getNodeParameter('modelId', i, '', { extractValue: true })),
			version_no: param<number>(ctx, 'versionNo', i, 0) || undefined,
			output_format: format,
			download: !store,
		});
		const path = `${API}/reports/generate`;
		if (store) return await convergeRequest(ctx, 'POST', path, { body });
		return await fileResult(ctx, i, 'POST', path, `${reportType}.${format}`, body);
	},
};
