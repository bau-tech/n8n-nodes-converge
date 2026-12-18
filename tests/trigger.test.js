const { test } = require('node:test');
const assert = require('node:assert/strict');

const { mockContext } = require('./mock');
const { ConvergeTrigger } = require('../dist/nodes/Converge/ConvergeTrigger.node');

const poll = (ctx) => new ConvergeTrigger().poll.call(ctx);

const doc = (container_id, version_no, status, extra = {}) => ({
	container_id,
	version_no,
	status,
	doc_type: 'ifc',
	model_status: 'ready',
	...extra,
});

function documents(event, extra = {}) {
	let rows = [];
	const ctx = mockContext({
		params: { event, projectId: 'p1', changes: ['new', 'newVersion', 'status'], ...extra },
		respond: () => rows,
	});
	return { ctx, set: (next) => (rows = next) };
}

test('the first poll only takes stock', async () => {
	const { ctx, set } = documents('documentChanged');
	set([doc('a', 1, 'WIP')]);
	assert.equal(await poll(ctx), null);
	assert.equal(await poll(ctx), null);
});

test('new files, versions and status moves are reported once', async () => {
	const { ctx, set } = documents('documentChanged');
	set([doc('a', 1, 'WIP')]);
	await poll(ctx);
	set([doc('a', 2, 'Shared'), doc('b', 1, 'WIP')]);
	const [out] = await poll(ctx);
	assert.deepEqual(
		out.map((i) => [i.json.container_id, i.json.changes]),
		[
			['a', ['newVersion', 'status']],
			['b', ['new']],
		],
	);
	assert.equal(await poll(ctx), null);
});

test('a version that falls back to the released one is not announced again', async () => {
	const { ctx, set } = documents('documentChanged', { changes: ['new', 'newVersion'] });
	set([doc('a', 2, 'WIP')]);
	await poll(ctx);
	for (const version of [1, 2]) {
		set([doc('a', version, 'WIP')]);
		assert.equal(await poll(ctx), null);
	}
});

test('a model is reported when its parse finishes', async () => {
	const { ctx, set } = documents('modelReady');
	set([doc('a', 1, 'WIP', { model_status: 'parsing' })]);
	await poll(ctx);
	set([doc('a', 1, 'WIP')]);
	const [out] = await poll(ctx);
	assert.equal(out.length, 1);
	assert.equal(await poll(ctx), null);
});

test('issues and notifications report only what is new', async () => {
	let topics = [{ guid: 't1', creation_date: '2026-01-01' }];
	const issues = mockContext({
		params: { event: 'issueChanged', projectId: 'p1' },
		respond: () => topics,
	});
	await poll(issues);
	topics = [{ guid: 't1', creation_date: '2026-01-01', modified_date: '2026-02-01' }];
	assert.equal((await poll(issues))[0][0].json.change, 'updated');

	let items = [{ id: 5 }];
	const notes = mockContext({ params: { event: 'notification' }, respond: () => ({ items }) });
	await poll(notes);
	items = [{ id: 7 }, { id: 6 }, { id: 5 }];
	assert.deepEqual(
		(await poll(notes))[0].map((i) => i.json.id),
		[6, 7],
	);
});

test('a manual test run shows an example without changing what was seen', async () => {
	const { ctx, set } = documents('documentChanged');
	ctx.mode = 'manual';
	set([doc('a', 1, 'WIP')]);
	const [out] = await poll(ctx);
	assert.equal(out[0].json.container_id, 'a');
	assert.deepEqual(ctx.staticData, {});
});

test('the drawing event leaves other files and, by default, the DXF out', async () => {
	const { ctx, set } = documents('drawingChanged');
	set([]);
	await poll(ctx);
	const drawing = (id, filename) => doc(id, 1, 'WIP', { doc_type: 'drawing', filename });
	set([drawing('p', 'x.pdf'), drawing('d', 'x.dxf'), doc('m', 1, 'WIP', { filename: 'x.ifc' })]);
	const [out] = await poll(ctx);
	assert.deepEqual(
		out.map((i) => i.json.container_id),
		['p'],
	);
});
