import type { INodeProperties } from 'n8n-workflow';

import {
	documentLocator,
	modelLocator,
	paging,
	projectLocator,
	show,
	versionNumber,
} from './common';

const onModel = ['getSummary', 'matchRules', 'applyRules'];
const onList = ['getCodes', 'getRules', 'matchRules', 'applyRules', 'makeIds'];

export const classificationProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('classification'),
		options: [
			{ name: 'Apply Rules', value: 'applyRules', action: 'Classify a model by the rules' },
			{ name: 'Get Code Lists', value: 'getSystems', action: 'Get the classification code lists' },
			{ name: 'Get Codes', value: 'getCodes', action: 'Get or search the codes of a list' },
			{ name: 'Get Rules', value: 'getRules', action: 'Get the mapping rules' },
			{ name: 'Get Summary', value: 'getSummary', action: 'Get the classification coverage of a model' },
			{ name: 'Make IDS From Rules', value: 'makeIds', action: 'Make an IDS file from the rules' },
			{ name: 'Match Rules', value: 'matchRules', action: 'Count what each rule would classify' },
			{ name: 'Set Document Code', value: 'setDocumentCode', action: 'Set the code of a document' },
		],
		default: 'getSummary',
	},
	projectLocator(show('classification')),
	modelLocator(show('classification', onModel)),
	versionNumber(show('classification', onModel)),
	{
		displayName: 'Code List Name or ID',
		name: 'systemId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getCodeLists', loadOptionsDependsOn: ['projectId.value'] },
		default: '',
		required: true,
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: show('classification', onList),
	},
	...paging('classification', ['getCodes', 'getSystems']),
	{
		displayName: 'Filters',
		name: 'codeFilters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('classification', ['getCodes']),
		options: [
			{
				displayName: 'Children Of',
				name: 'parent',
				type: 'string',
				default: '',
				description: 'Only the codes directly under this code',
			},
			{ displayName: 'Search', name: 'search', type: 'string', default: '' },
			{ displayName: 'Top Level Only', name: 'topLevel', type: 'boolean', default: false },
		],
	},
	{
		displayName: 'Only Unclassified Elements',
		name: 'onlyMissing',
		type: 'boolean',
		default: false,
		description: 'Whether to leave elements that already have a code of this list as they are',
		displayOptions: show('classification', ['matchRules', 'applyRules']),
	},
	{
		displayName: 'Preview Only',
		name: 'dryRun',
		type: 'boolean',
		default: true,
		description: 'Whether to only report the changes instead of saving a new model version',
		displayOptions: show('classification', ['applyRules']),
	},
	{
		displayName: 'Version Note',
		name: 'note',
		type: 'string',
		default: '',
		displayOptions: show('classification', ['applyRules']),
	},
	documentLocator(show('classification', ['setDocumentCode'])),
	{
		displayName: 'Classification Code',
		name: 'classificationCode',
		type: 'string',
		default: '',
		description: 'Leave empty to remove the code from the document',
		displayOptions: show('classification', ['setDocumentCode']),
	},
];
