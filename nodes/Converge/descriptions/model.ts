import type { INodeProperties } from 'n8n-workflow';

import { modelLocator, paging, projectLocator, show, text, versionNumber } from './common';

const whereProperty: INodeProperties = {
	displayName: 'Property Filters',
	name: 'where_property',
	type: 'string',
	typeOptions: { rows: 3 },
	default: '',
	placeholder: 'Pset_WallCommon.IsExternal=true',
	description:
		'One filter per line: Pset.Property, or followed by =, !=, >, >=, <, <= and a value. All must match.',
};

const ifcTypes: INodeProperties = {
	displayName: 'IFC Types',
	name: 'type',
	type: 'string',
	default: '',
	placeholder: 'IFCWALL,IFCSLAB',
};

const oneVersion = [
	'aggregate',
	'getElement',
	'getElements',
	'getPropertyNames',
	'getStatus',
	'getSummary',
	'getTypes',
];

export const modelProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('model'),
		options: [
			{ name: 'Aggregate', value: 'aggregate', action: 'Group and sum model elements' },
			{ name: 'Compare Versions', value: 'compare', action: 'Compare two model versions' },
			{ name: 'Get Element', value: 'getElement', action: 'Get one element' },
			{ name: 'Get Elements', value: 'getElements', action: 'Get elements of a model' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many models' },
			{ name: 'Get Property Names', value: 'getPropertyNames', action: 'Get property names' },
			{ name: 'Get Status', value: 'getStatus', action: 'Get the processing status of a model' },
			{ name: 'Get Summary', value: 'getSummary', action: 'Get the headline numbers of a model' },
			{ name: 'Get Type Counts', value: 'getTypes', action: 'Get element counts by IFC type' },
		],
		default: 'getAll',
	},
	projectLocator(show('model')),
	modelLocator(show('model', [...oneVersion, 'compare'])),
	versionNumber(show('model', oneVersion)),
	...paging('model', ['getAll', 'getElements']),
	text('GlobalId', 'globalId', show('model', ['getElement'])),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('model', ['getElements']),
		options: [
			{ displayName: 'Has Geometry', name: 'has_geometry', type: 'boolean', default: true },
			ifcTypes,
			{
				displayName: 'Include',
				name: 'include',
				type: 'multiOptions',
				options: [
					{ name: 'Materials', value: 'materials' },
					{ name: 'Properties', value: 'properties' },
					{ name: 'Quantities', value: 'quantities' },
				],
				default: [],
			},
			whereProperty,
			{
				displayName: 'Search',
				name: 'q',
				type: 'string',
				default: '',
				description: 'Part of the name or object type, or an exact GlobalId',
			},
			{ displayName: 'Storey', name: 'storey', type: 'string', default: '' },
		],
	},
	text('Group By', 'group', show('model', ['aggregate']), {
		default: 'ifc_type',
		description:
			'Up to three, comma separated: ifc_type, storey, building, predefined_type, object_type, material, type_object or Pset.Property',
	}),
	text('Metric', 'metric', show('model', ['aggregate']), {
		default: 'count',
		description: 'One of count, volume, area, weight, length or a numeric Pset.Property',
	}),
	{
		displayName: 'Options',
		name: 'aggregateOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show('model', ['aggregate']),
		options: [
			ifcTypes,
			{
				displayName: 'Max Groups',
				name: 'maxGroups',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 500 },
				default: 60,
			},
			{
				displayName: 'Only Elements With Geometry',
				name: 'geometryOnly',
				type: 'boolean',
				default: true,
			},
			whereProperty,
			{ displayName: 'Storey', name: 'storey', type: 'string', default: '' },
		],
	},
	text('From Version', 'fromVersion', show('model', ['compare']), { type: 'number', default: 1 }),
	text('To Version', 'toVersion', show('model', ['compare']), { type: 'number', default: 2 }),
	{
		displayName: 'Options',
		name: 'compareOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show('model', ['compare']),
		options: [
			{
				displayName: 'Change Kind',
				name: 'kind',
				type: 'options',
				options: [
					{ name: 'Added', value: 'added' },
					{ name: 'Deleted', value: 'deleted' },
					{ name: 'Modified', value: 'modified' },
				],
				default: 'modified',
			},
			{ displayName: 'Include IDs', name: 'include_ids', type: 'boolean', default: false },
			{
				displayName: 'Max Elements',
				name: 'maxElements',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 2000 },
				default: 200,
			},
			{
				displayName: 'Mode',
				name: 'mode',
				type: 'options',
				options: [
					{ name: 'Data', value: 'data' },
					{ name: 'Geometry', value: 'geometry' },
					{ name: 'Geometry and Data', value: 'both' },
				],
				default: 'both',
			},
		],
	},
];
