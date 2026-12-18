const { test } = require('node:test');
const assert = require('node:assert/strict');

const { mockContext } = require('./mock');
const { Converge } = require('../dist/nodes/Converge/Converge.node');
const { handlers } = require('../dist/nodes/Converge/actions');
const { fileNameFrom, multipartFile, serverMessage } = require('../dist/nodes/Converge/GenericFunctions');

const run = (name, ctx) => handlers[name](ctx, 0);
const path = (request) => new URL(request.url).pathname;

test('every operation offered in the UI has a handler, and the other way round', () => {
	const offered = [];
	for (const property of new Converge().description.properties) {
		if (property.name !== 'operation') continue;
		const [resource] = property.displayOptions.show.resource;
		offered.push(...property.options.map((option) => `${resource}:${option.value}`));
	}
	assert.deepEqual(offered.sort(), Object.keys(handlers).sort());
});

test('the multipart body is readable by a standard parser', async () => {
	const data = Buffer.from([0, 255, 13, 10, 45, 45, 1]);
	const { body, headers } = multipartFile('Haus "A" ä.ifc', 'application/x-step', data);
	const form = await new Response(body, { headers }).formData();
	const file = form.get('file');
	assert.equal(file.name, 'Haus "A" ä.ifc');
	assert.equal(file.type, 'application/x-step');
	assert.deepEqual(Buffer.from(await file.arrayBuffer()), data);
});

test('download file names are decoded', () => {
	assert.equal(fileNameFrom("attachment; filename*=UTF-8''Geb%C3%A4ude.ifc", 'x'), 'Gebäude.ifc');
	assert.equal(fileNameFrom('attachment; filename="a b.pdf"', 'x'), 'a b.pdf');
	assert.equal(fileNameFrom(undefined, 'x'), 'x');
});

test('the base URL loses its trailing slash', async () => {
	const ctx = mockContext({ params: { returnAll: true }, respond: () => [] });
	await run('project:getAll', ctx);
	assert.equal(ctx.requests[0].url, 'https://converge.test/api/v1/projects');
});

test('elements are fetched page by page with the current version', async () => {
	const all = Array.from({ length: 1500 }, (_, n) => ({ n }));
	const ctx = mockContext({
		params: { modelId: 'm1', returnAll: true, filters: { where_property: 'A.b=1\n\nC.d' } },
		respond: ({ url, qs }) =>
			url.endsWith('/containers/m1')
				? { version_no: 3 }
				: { total: all.length, items: all.slice(qs.offset, qs.offset + qs.limit) },
	});
	const rows = await run('model:getElements', ctx);
	assert.equal(rows.length, 1500);
	assert.equal(ctx.requests.length, 3);
	assert.equal(path(ctx.requests[1]), '/api/v1/containers/m1/versions/3/elements');
	assert.deepEqual(ctx.requests[1].qs.where_property, ['A.b=1', 'C.d']);
});

test('upload adds a version when the name already exists', async () => {
	const ctx = mockContext({
		params: { projectId: 'p1', binaryPropertyName: 'data', addVersion: true },
		binary: { fileName: 'Haus.ifc', mimeType: 'application/x-step', content: 'ISO' },
		respond: ({ method }) =>
			method === 'GET' ? [{ filename: 'haus.ifc', container_id: 'c9' }] : '{"version_no":2}',
	});
	assert.deepEqual(await run('document:upload', ctx), { version_no: 2 });
	assert.equal(path(ctx.requests[1]), '/api/v1/containers/c9/versions');
});

test('a sign-off names the version that was checked, a withdrawal does not', async () => {
	const give = mockContext({
		params: { documentId: 'c1', gate: 'approve', withdraw: false, gateVersion: 4 },
	});
	await run('document:setGate', give);
	assert.deepEqual([give.requests[0].method, give.requests[0].qs], ['POST', { version_no: 4 }]);

	const take = mockContext({ params: { documentId: 'c1', gate: 'approve', withdraw: true } });
	await run('document:setGate', take);
	assert.deepEqual([take.requests[0].method, take.requests[0].qs], ['DELETE', undefined]);
});

test('issue filters are quoted and ids cannot leave their path segment', async () => {
	const ctx = mockContext({
		params: { projectId: 'p1', limit: 5, filters: { assigned_to: "o'neil@x.de" } },
		respond: () => [],
	});
	await run('issue:getAll', ctx);
	assert.equal(ctx.requests[0].qs.$filter, "assigned_to eq 'o''neil@x.de'");

	const bad = mockContext({ params: { projectId: 'p1', topicId: '../../x' } });
	await run('issue:get', bad);
	assert.equal(path(bad.requests[0]), '/bcf/3.0/projects/p1/topics/..%2F..%2Fx');
});

test('execute pairs results with their input item', async () => {
	const ctx = mockContext({
		params: { resource: 'project', operation: 'getAll', returnAll: false, limit: 1 },
		respond: () => [{ a: 1 }, { a: 2 }],
	});
	const [out] = await new Converge().execute.call(ctx);
	assert.deepEqual(out, [{ json: { a: 1 }, pairedItem: { item: 0 } }]);
});

test("the server's reason for a refusal is found, also in a download's bytes", () => {
	const body = { message: 'You have no role on this project' };
	assert.equal(serverMessage({ response: { data: body } }), body.message);
	const bytes = Buffer.from(JSON.stringify(body));
	assert.equal(serverMessage({ cause: { response: { data: bytes } } }), body.message);
	assert.equal(serverMessage({ response: { data: '<html>' } }), undefined);
	assert.equal(serverMessage(new Error('socket hang up')), undefined);
});

test("a failure n8n has already wrapped still shows the server's reason", async () => {
	const { NodeApiError } = require('n8n-workflow');
	const reason = 'You have no role on this project';
	const ctx = mockContext({ params: { returnAll: true } });
	ctx.helpers.httpRequestWithAuthentication = async () => {
		const axiosLike = Object.assign(new Error('Request failed with status code 403'), {
			response: { status: 403, data: { message: reason } },
		});
		throw new NodeApiError(ctx.getNode(), axiosLike, { httpCode: '403' });
	};
	await assert.rejects(run('project:getAll', ctx), { message: reason });
});

test('drawing generation asks for the chosen views and waits for the documents', async () => {
	const ctx = mockContext({
		params: {
			modelId: 'm1',
			versionNo: 2,
			views: ['plans', 'elevations'],
			storeys: [],
			wait: true,
			drawingOptions: { paper: 'A1', timeout: 60 },
		},
		respond: ({ url, method }) => {
			if (url.endsWith('/drawings/options')) return { storeys: [{ name: 'EG' }, { name: 'OG' }] };
			if (method === 'POST') return { job_id: 'j1' };
			return { status: 'complete', documents: [] };
		},
	});
	assert.equal((await run('drawing:generate', ctx)).status, 'complete');
	assert.deepEqual(ctx.requests[1].body, {
		paper: 'A1',
		storeys: ['EG', 'OG'],
		ceiling_plans: false,
		sections: false,
		elevations: true,
		schedules: false,
	});
	assert.equal(path(ctx.requests[2]), '/api/v1/drawings/jobs/j1');
});

test('a failed drawing job is an error with its reason', async () => {
	const ctx = mockContext({
		params: { modelId: 'm1', versionNo: 1, views: ['sections'], wait: true },
		respond: ({ method }) =>
			method === 'POST' ? { job_id: 'j1' } : { status: 'failed', error: 'engine stopped' },
	});
	await assert.rejects(run('drawing:generate', ctx), /engine stopped/);
});

test('drawings are picked out of the documents, and the register is one row per drawing', async () => {
	const rows = [
		{ filename: 'a.pdf', doc_type: 'drawing' },
		{ filename: 'a.dxf', doc_type: 'drawing' },
		{ filename: 'b.pdf', doc_type: 'document' },
	];
	const list = mockContext({
		params: { projectId: 'p1', returnAll: true, pdfOnly: true },
		respond: () => rows,
	});
	assert.deepEqual(await run('drawing:getAll', list), [rows[0]]);

	const register = mockContext({
		params: { projectId: 'p1', registerFormat: 'json', modelName: 'Haus A' },
		respond: () => ({ models: [{ model: 'Haus A', drawings: [{ number: 'n1' }] }] }),
	});
	assert.deepEqual(await run('drawing:getRegister', register), [{ model: 'Haus A', number: 'n1' }]);
	assert.equal(new URL(register.requests[0].url).searchParams.get('model'), 'Haus A');
});

test('codes are read page by page, and the top level is an empty parent', async () => {
	const all = Array.from({ length: 700 }, (_, n) => ({ code: String(n) }));
	const ctx = mockContext({
		params: { systemId: 's1', returnAll: true, codeFilters: { topLevel: true, search: '' } },
		respond: ({ qs }) => ({ total: all.length, codes: all.slice(qs.offset, qs.offset + qs.limit) }),
	});
	assert.equal((await run('classification:getCodes', ctx)).length, 700);
	assert.deepEqual(ctx.requests[1].qs, { parent: '', limit: 500, offset: 500 });
});

test('applying rules is a preview unless switched off', async () => {
	const ctx = mockContext({
		params: {
			projectId: 'p1',
			modelId: 'm1',
			versionNo: 3,
			systemId: 's1',
			onlyMissing: false,
			dryRun: true,
		},
	});
	await run('classification:applyRules', ctx);
	assert.equal(path(ctx.requests[0]), '/api/v1/projects/p1/classification/rules/apply');
	assert.deepEqual(ctx.requests[0].body, {
		container_id: 'm1',
		version_no: 3,
		system_id: 's1',
		only_missing: false,
		dry_run: true,
	});
});
