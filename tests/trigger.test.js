const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');

const { mockContext } = require('./mock');
const { ConvergeTrigger } = require('../dist/nodes/Converge/ConvergeTrigger.node');

const node = new ConvergeTrigger();
const URL = 'https://n8n.test/webhook/abc';

/** A Converge that keeps webhooks, with the context the hook methods see. */
function server(params = { event: 'documentChanged', projectId: 'p1' }) {
	let hooks = [];
	const ctx = mockContext({
		params,
		respond: ({ method, url, body }) => {
			if (method === 'POST') {
				const hook = { ...body, webhook_id: `w${ctx.requests.length}`, secret: 's3cret' };
				hooks.push(hook);
				return hook;
			}
			if (method === 'DELETE') hooks = hooks.filter((h) => !url.endsWith(h.webhook_id));
			return hooks;
		},
	});
	ctx.getNodeWebhookUrl = () => URL;
	const call = (name) => node.webhookMethods.default[name].call(ctx);
	return { ctx, call, hooks: () => hooks, add: (hook) => hooks.push(hook) };
}

test('activating registers one webhook, deactivating removes it', async () => {
	const { ctx, call, hooks, add } = server({ event: 'drawingChanged', projectId: 'p1' });
	add({ webhook_id: 'old', url: URL, event: 'document', project_id: 'p1' });
	assert.equal(await call('checkExists'), false);
	await call('create');
	assert.deepEqual(
		hooks().map((h) => [h.event, h.project_id, h.url]),
		[['document', 'p1', URL]],
	);
	assert.equal(ctx.staticData.secret, 's3cret');
	assert.equal(await call('checkExists'), true);
	await call('delete');
	assert.deepEqual(hooks(), []);
	assert.deepEqual(ctx.staticData, {});
});

test('notifications are registered without a project', async () => {
	const { call, hooks } = server({ event: 'notification' });
	await call('create');
	assert.equal(hooks()[0].project_id, null);
});

test('new project is registered without a project, new model with one', async () => {
	for (const [event, name, project] of [
		['newProject', 'project', null],
		['newModel', 'model', 'p1'],
	]) {
		const { call, hooks } = server({ event, projectId: 'p1' });
		await call('create');
		assert.deepEqual([hooks()[0].event, hooks()[0].project_id], [name, project]);
	}
});

async function receive(params, body, rows, { secret = 's3cret', age = 0 } = {}) {
	const ctx = mockContext({ params, respond: () => rows });
	ctx.staticData.secret = 's3cret';
	const rawBody = Buffer.from(JSON.stringify(body));
	const timestamp = String(Math.floor(Date.now() / 1000) - age);
	const signature = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody);
	ctx.getHeaderData = () => ({
		'x-converge-timestamp': timestamp,
		'x-converge-signature': `sha256=${signature.digest('hex')}`,
	});
	ctx.getRequestObject = () => ({ rawBody });
	ctx.getBodyData = () => body;
	const response = { status: (code) => ((ctx.status = code), response), send: () => response };
	ctx.getResponseObject = () => response;
	const result = await node.webhook.call(ctx);
	return { ctx, result, items: result.workflowData?.[0].map((i) => i.json) };
}

const changed = {
	event: 'document',
	id: 'a',
	projectId: 'p1',
	changes: ['status'],
	previousStatus: 'WIP',
};
const files = [{ container_id: 'a', doc_type: 'ifc', filename: 'a.ifc', status: 'Shared' }];
const watch = { event: 'documentChanged', changes: ['status'] };

test('a wrong or old signature starts nothing and reads nothing', async () => {
	for (const bad of [{ secret: 'other' }, { age: 3600 }]) {
		const { ctx, result } = await receive(watch, changed, files, bad);
		assert.equal(ctx.status, 401);
		assert.equal(result.workflowData, undefined);
		assert.equal(ctx.requests.length, 0);
	}
});

test('a document change starts the workflow with the file', async () => {
	const { items } = await receive(watch, changed, files);
	assert.deepEqual(items, [{ ...files[0], changes: ['status'], previousStatus: 'WIP' }]);
});

test('unwanted changes, hidden files and other kinds of file start nothing', async () => {
	for (const [params, rows] of [
		[{ ...watch, changes: ['new'] }, files],
		[watch, []],
		[{ ...watch, event: 'drawingChanged' }, files],
	]) {
		assert.equal((await receive(params, changed, rows)).items, undefined);
	}
});

test('models, issues and notifications are read by their id', async () => {
	const model = await receive({ event: 'modelReady' }, changed, files);
	assert.deepEqual(model.items, files);

	const issue = { event: 'issue', id: 't1', projectId: 'p1', change: 'created' };
	const topic = await receive({ event: 'issueChanged' }, issue, { guid: 't1' });
	assert.deepEqual(topic.items, [{ guid: 't1', change: 'created' }]);
	assert.ok(topic.ctx.requests[0].url.endsWith('/bcf/3.0/projects/p1/topics/t1'));

	const note = await receive({ event: 'notification' }, { id: 7 }, { items: [{ id: 7 }] });
	assert.deepEqual(note.items, [{ id: 7 }]);
});

test('a new model and a new project are read by their id', async () => {
	const call = { event: 'model', id: 'a', projectId: 'p1' };
	assert.deepEqual((await receive({ event: 'newModel' }, call, files)).items, files);
	const pdf = [{ container_id: 'a', doc_type: 'pdf' }];
	assert.equal((await receive({ event: 'newModel' }, call, pdf)).items, undefined);

	const joined = { event: 'project', id: 'p2', projectId: 'p2' };
	const projects = [{ project_id: 'p1' }, { project_id: 'p2', code: 'T2' }];
	const { items } = await receive({ event: 'newProject' }, joined, projects);
	assert.deepEqual(items, [projects[1]]);
});
