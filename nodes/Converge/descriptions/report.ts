import type { INodeProperties } from 'n8n-workflow';

import { modelLocator, projectLocator, show, text, versionNumber } from './common';

export const reportProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('report'),
		options: [
			{ name: 'Generate', value: 'generate', action: 'Generate a report' },
			{ name: 'Get Types', value: 'getTypes', action: 'Get the report types' },
		],
		default: 'generate',
	},
	projectLocator(show('report', ['generate'])),
	{
		displayName: 'Report Type Name or ID',
		name: 'reportType',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getReportTypes' },
		default: '',
		required: true,
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: show('report', ['generate']),
	},
	modelLocator(show('report', ['generate']), false),
	versionNumber(show('report', ['generate'])),
	{
		displayName: 'Format',
		name: 'format',
		type: 'options',
		options: [
			{ name: 'CSV', value: 'csv' },
			{ name: 'DOCX', value: 'docx' },
			{ name: 'PDF', value: 'pdf' },
			{ name: 'XLSX', value: 'xlsx' },
		],
		default: 'pdf',
		displayOptions: show('report', ['generate']),
	},
	{
		displayName: 'Save as Project Document',
		name: 'store',
		type: 'boolean',
		default: false,
		description: 'Whether to add the report to the project documents instead of returning the file',
		displayOptions: show('report', ['generate']),
	},
	text(
		'Put Output File in Field',
		'outputField',
		{ show: { resource: ['report'], operation: ['generate'], store: [false] } },
		{ default: 'data' },
	),
	{
		displayName: 'Options',
		name: 'reportOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show('report', ['generate']),
		options: [
			{
				displayName: 'Compare With Version',
				name: 'compare_to',
				type: 'number',
				default: 1,
				description: 'The older version a change report compares with',
			},
			{ displayName: 'Folder Path', name: 'folder_path', type: 'string', default: '' },
			{
				displayName: 'IFC Types',
				name: 'types',
				type: 'string',
				default: '',
				description: 'For element schedules, comma-separated',
			},
			{
				displayName: 'Since',
				name: 'since',
				type: 'string',
				default: '',
				placeholder: '2026-12-01',
				description: 'For the coordination meeting pack: date of the last meeting',
			},
		],
	},
];
