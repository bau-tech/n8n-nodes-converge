import type { INodeProperties } from 'n8n-workflow';

import { paging, projectLocator, show, text } from './common';

const dynamic = (displayName: string, name: string, loadOptionsMethod: string): INodeProperties => ({
	displayName,
	name,
	type: 'options',
	typeOptions: { loadOptionsMethod, loadOptionsDependsOn: ['projectId.value'] },
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
});

const fields: INodeProperties[] = [
	{ displayName: 'Assigned To (Email)', name: 'assigned_to', type: 'string', default: '' },
	{
		displayName: 'Description',
		name: 'description',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
	},
	{ displayName: 'Due Date', name: 'due_date', type: 'dateTime', default: '' },
	{
		displayName: 'Labels',
		name: 'labels',
		type: 'string',
		default: '',
		description: 'Comma-separated',
	},
	dynamic('Priority Name or ID', 'priority', 'getTopicPriorities'),
	{ displayName: 'Stage', name: 'stage', type: 'string', default: '' },
	dynamic('Status Name or ID', 'topic_status', 'getTopicStatuses'),
	dynamic('Type Name or ID', 'topic_type', 'getTopicTypes'),
];

export const issueProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('issue'),
		options: [
			{ name: 'Add Comment', value: 'addComment', action: 'Comment on an issue' },
			{ name: 'Create', value: 'create', action: 'Create an issue' },
			{ name: 'Get', value: 'get', action: 'Get an issue' },
			{ name: 'Get Comments', value: 'getComments', action: 'Get the comments of an issue' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many issues' },
			{ name: 'Update', value: 'update', action: 'Update an issue' },
		],
		default: 'getAll',
	},
	projectLocator(show('issue')),
	text('Issue ID', 'topicId', show('issue', ['addComment', 'get', 'getComments', 'update'])),
	text('Title', 'title', show('issue', ['create'])),
	text('Comment', 'comment', show('issue', ['addComment']), { typeOptions: { rows: 4 } }),
	...paging('issue', ['getAll', 'getComments']),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('issue', ['getAll']),
		options: [
			{ displayName: 'Assigned To (Email)', name: 'assigned_to', type: 'string', default: '' },
			dynamic('Status Name or ID', 'topic_status', 'getTopicStatuses'),
			dynamic('Type Name or ID', 'topic_type', 'getTopicTypes'),
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('issue', ['create']),
		options: fields,
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('issue', ['update']),
		options: [...fields, { displayName: 'Title', name: 'title', type: 'string', default: '' }],
	},
];
