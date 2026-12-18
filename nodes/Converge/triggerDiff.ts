import type { IDataObject } from 'n8n-workflow';

export interface Diff {
	/** What to remember for the next poll. */
	seen: IDataObject;
	changed: IDataObject[];
	/** Shown when the node is tested by hand. */
	sample?: IDataObject;
}

const latest = (rows: IDataObject[], field: string): IDataObject | undefined =>
	[...rows].sort((a, b) => String(b[field] ?? '').localeCompare(String(a[field] ?? '')))[0];

export function diffDocuments(
	rows: IDataObject[],
	previous: IDataObject | undefined,
	wanted: string[],
): Diff {
	// Entries that are no longer visible are kept, so they are not "new" when they reappear.
	const seen: IDataObject = { ...previous };
	const changed: IDataObject[] = [];
	for (const row of rows) {
		const id = String(row.container_id);
		const signOff = [row.reviewed, row.approved, row.verified, row.suitability_code].join('|');
		const old = previous?.[id] as IDataObject | undefined;
		const changes: string[] = [];
		let version = Number(row.version_no);
		if (!old) changes.push('new');
		else {
			if (version > Number(old.version)) changes.push('newVersion');
			// Someone who may not see new work in progress is shown the released version for a
			// while: remember the highest version, so it is not announced twice.
			version = Math.max(version, Number(old.version));
			if (row.status !== old.status) changes.push('status');
			if (signOff !== old.signOff) changes.push('signOff');
		}
		seen[id] = { version, status: row.status, signOff };
		if (changes.some((change) => wanted.includes(change))) {
			changed.push({ ...row, changes, previousStatus: old?.status ?? null });
		}
	}
	return { seen, changed, sample: latest(rows, 'updated_at') };
}

export function diffModels(rows: IDataObject[], previous: IDataObject | undefined): Diff {
	const seen: IDataObject = { ...previous };
	const ready = rows.filter((row) => row.doc_type === 'ifc' && row.model_status === 'ready');
	const changed = ready.filter(
		(row) => Number(row.version_no) > Number(previous?.[String(row.container_id)] ?? 0),
	);
	for (const row of changed) seen[String(row.container_id)] = row.version_no;
	return { seen, changed, sample: latest(ready, 'updated_at') };
}

export function diffIssues(rows: IDataObject[], previous: IDataObject | undefined): Diff {
	const seen: IDataObject = { ...previous };
	const changed: IDataObject[] = [];
	for (const row of rows) {
		const id = String(row.guid);
		const stamp = String(row.modified_date ?? row.creation_date);
		if (previous?.[id] !== stamp) {
			changed.push({ ...row, change: previous?.[id] ? 'updated' : 'created' });
		}
		seen[id] = stamp;
	}
	return { seen, changed, sample: latest(rows, 'creation_date') };
}

export function diffNotifications(rows: IDataObject[], previous: IDataObject | undefined): Diff {
	const lastId = Number(previous?.lastId ?? 0);
	const changed = rows.filter((row) => Number(row.id) > lastId).reverse();
	return {
		seen: { lastId: Math.max(lastId, ...rows.map((row) => Number(row.id))) },
		changed,
		sample: rows[0],
	};
}
