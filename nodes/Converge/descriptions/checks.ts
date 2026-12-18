import type { INodeProperties } from 'n8n-workflow';

import {
	binaryProperty,
	modelLocator,
	paging,
	projectLocator,
	show,
	text,
	versionNumber,
} from './common';

export const idsProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('ids'),
		options: [
			{ name: 'Get Many', value: 'getAll', action: 'Get many IDS files' },
			{ name: 'Get Run', value: 'getRun', action: 'Get an IDS run with its failures' },
			{ name: 'Get Runs', value: 'getRuns', action: 'Get earlier IDS runs' },
			{ name: 'Run Check', value: 'run', action: 'Check a model against an IDS file' },
			{ name: 'Upload', value: 'upload', action: 'Upload an IDS file' },
		],
		default: 'run',
	},
	projectLocator(show('ids')),
	{
		displayName: 'IDS File Name or ID',
		name: 'idsId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getIdsFiles', loadOptionsDependsOn: ['projectId.value'] },
		default: '',
		required: true,
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: show('ids', ['getRuns', 'run']),
	},
	modelLocator(show('ids', ['run'])),
	versionNumber(show('ids', ['run'])),
	text('Run ID', 'runId', show('ids', ['getRun'])),
	binaryProperty(show('ids', ['upload'])),
	...paging('ids', ['getAll', 'getRuns']),
];

export const clashProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('clash'),
		options: [
			{ name: 'Get Run', value: 'getRun', action: 'Get a clash run with its clashes' },
			{ name: 'Get Runs', value: 'getRuns', action: 'Get saved clash runs' },
			{ name: 'Review Clashes', value: 'review', action: 'Review clashes' },
		],
		default: 'getRuns',
	},
	projectLocator(show('clash')),
	modelLocator(show('clash', ['getRuns'])),
	text('Run ID', 'runId', show('clash', ['getRun', 'review'])),
	text('Clash IDs', 'clashIds', show('clash', ['review']), { description: 'Comma separated' }),
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		options: [
			{ name: 'Accepted', value: 'accepted' },
			{ name: 'Open', value: 'open' },
			{ name: 'Resolved', value: 'resolved' },
			{ name: 'Unchanged', value: '' },
		],
		default: 'resolved',
		displayOptions: show('clash', ['review']),
	},
	{
		displayName: 'Issue ID',
		name: 'topicId',
		type: 'string',
		default: '',
		description: 'Links the clashes to this issue',
		displayOptions: show('clash', ['review']),
	},
	...paging('clash', ['getRuns']),
];
