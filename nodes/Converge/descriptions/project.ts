import type { INodeProperties } from 'n8n-workflow';

import { paging, projectLocator, show } from './common';

export const projectProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('project'),
		options: [
			{ name: 'Get', value: 'get', action: 'Get a project' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many projects' },
			{ name: 'Get Members', value: 'getMembers', action: 'Get the members of a project' },
			{ name: 'Get Workspaces', value: 'getWorkspaces', action: 'Get workspaces' },
		],
		default: 'getAll',
	},
	projectLocator(show('project', ['get', 'getMembers'])),
	...paging('project', ['getAll', 'getMembers', 'getWorkspaces']),
];
