import type {
	IDataObject,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { locator } from './descriptions/common';
import { convergeRequest, drawingsOf, listTopics } from './GenericFunctions';
import { searchProjects } from './methods';
import { diffDocuments, diffIssues, diffModels, diffNotifications, type Diff } from './triggerDiff';

export class ConvergeTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Converge Trigger',
		name: 'convergeTrigger',
		icon: 'file:converge.svg',
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts a workflow when something changes in Converge',
		defaults: { name: 'Converge Trigger' },
		polling: true,
		usableAsTool: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'convergeApi', required: true }],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Document Changed', value: 'documentChanged' },
					{ name: 'Drawing Changed', value: 'drawingChanged' },
					{ name: 'Issue Created or Updated', value: 'issueChanged' },
					{ name: 'Model Ready', value: 'modelReady' },
					{ name: 'New Notification', value: 'notification' },
				],
				default: 'documentChanged',
			},
			locator('Project', 'projectId', 'searchProjects', { hide: { event: ['notification'] } }),
			{
				displayName: 'Changes',
				name: 'changes',
				type: 'multiOptions',
				options: [
					{ name: 'New Document', value: 'new' },
					{ name: 'New Version', value: 'newVersion' },
					{ name: 'Sign-Off or Suitability', value: 'signOff' },
					{ name: 'Status', value: 'status' },
				],
				default: ['new', 'newVersion', 'status'],
				displayOptions: { show: { event: ['documentChanged', 'drawingChanged'] } },
			},
			{
				displayName: 'PDF Only',
				name: 'pdfOnly',
				type: 'boolean',
				default: true,
				description: 'Whether to leave out the DXF and CSV files that accompany the drawings',
				displayOptions: { show: { event: ['drawingChanged'] } },
			},
		],
	};

	methods = { listSearch: { searchProjects } };

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const event = this.getNodeParameter('event') as string;
		const project =
			event === 'notification'
				? ''
				: String(this.getNodeParameter('projectId', '', { extractValue: true }));
		if (event !== 'notification' && !project) {
			throw new NodeOperationError(this.getNode(), 'Choose a project');
		}

		// What was seen belongs to one event and project: changing either starts over.
		const data = this.getWorkflowStaticData('node');
		const key = `${event}:${project}`;
		const previous = data.key === key ? (data.seen as IDataObject | undefined) : undefined;

		let diff: Diff;
		if (event === 'notification') {
			const response = await convergeRequest(this, 'GET', '/api/v1/me/notifications', {
				qs: { limit: 200 },
			});
			diff = diffNotifications(response.items as IDataObject[], previous);
		} else if (event === 'issueChanged') {
			diff = diffIssues(await listTopics(this, encodeURIComponent(project), undefined), previous);
		} else {
			const rows = (await convergeRequest(
				this,
				'GET',
				`/api/v1/projects/${encodeURIComponent(project)}/containers`,
			)) as IDataObject[];
			if (event === 'modelReady') diff = diffModels(rows, previous);
			else {
				const files =
					event === 'drawingChanged'
						? drawingsOf(rows, this.getNodeParameter('pdfOnly', true) as boolean)
						: rows;
				diff = diffDocuments(files, previous, this.getNodeParameter('changes') as string[]);
			}
		}

		// A test run shows an example and leaves the remembered state alone.
		if (this.getMode() === 'manual') {
			return diff.sample ? [this.helpers.returnJsonArray([diff.sample])] : null;
		}

		data.key = key;
		data.seen = diff.seen;
		// The first poll only takes stock, so existing data does not flood the workflow.
		if (!previous || !diff.changed.length) return null;
		return [this.helpers.returnJsonArray(diff.changed)];
	}
}
