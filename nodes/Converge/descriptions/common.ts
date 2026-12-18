import type { INodeProperties } from 'n8n-workflow';

export function show(resource: string, operation?: string[]) {
	return { show: { resource: [resource], ...(operation ? { operation } : {}) } };
}

export function locator(
	displayName: string,
	name: string,
	searchListMethod: string,
	displayOptions: INodeProperties['displayOptions'],
	required = true,
): INodeProperties {
	return {
		displayName,
		name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required,
		displayOptions,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod, searchable: true },
			},
			{ displayName: 'By ID', name: 'id', type: 'string' },
		],
	};
}

export const projectLocator = (displayOptions: INodeProperties['displayOptions']) =>
	locator('Project', 'projectId', 'searchProjects', displayOptions);

export const modelLocator = (
	displayOptions: INodeProperties['displayOptions'],
	required = true,
) => locator('Model', 'modelId', 'searchModels', displayOptions, required);

export const documentLocator = (displayOptions: INodeProperties['displayOptions']) =>
	locator('Document', 'documentId', 'searchDocuments', displayOptions);

export function versionNumber(displayOptions: INodeProperties['displayOptions']): INodeProperties {
	return {
		displayName: 'Version Number',
		name: 'versionNo',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 0,
		description: 'Which version of the file to use. 0 means the current version.',
		displayOptions,
	};
}

export function paging(resource: string, operation: string[]): INodeProperties[] {
	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			description: 'Whether to return all results or only up to a given limit',
			displayOptions: show(resource, operation),
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 50,
			description: 'Max number of results to return',
			displayOptions: { show: { resource: [resource], operation, returnAll: [false] } },
		},
	];
}

export function text(
	displayName: string,
	name: string,
	displayOptions: INodeProperties['displayOptions'],
	extra: Partial<INodeProperties> = {},
): INodeProperties {
	return {
		displayName,
		name,
		type: 'string',
		default: '',
		required: true,
		displayOptions,
		...extra,
	} as INodeProperties;
}

export function binaryProperty(displayOptions: INodeProperties['displayOptions']): INodeProperties {
	return text('Input Binary Field', 'binaryPropertyName', displayOptions, {
		default: 'data',
		hint: 'The name of the input field containing the file',
	});
}
