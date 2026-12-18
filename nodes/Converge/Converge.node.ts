import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { handlers } from './actions';
import { clashProperties, idsProperties } from './descriptions/checks';
import { classificationProperties } from './descriptions/classification';
import { documentProperties } from './descriptions/document';
import { drawingProperties } from './descriptions/drawing';
import { issueProperties } from './descriptions/issue';
import { modelProperties } from './descriptions/model';
import { projectProperties } from './descriptions/project';
import { reportProperties } from './descriptions/report';
import * as methods from './methods';

export class Converge implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Converge',
		name: 'converge',
		icon: 'file:converge.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Work with IFC models, documents, issues and checks in Converge',
		defaults: { name: 'Converge' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'convergeApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Clash', value: 'clash' },
					{ name: 'Classification', value: 'classification' },
					{ name: 'Document', value: 'document' },
					{ name: 'Drawing', value: 'drawing' },
					{ name: 'IDS Check', value: 'ids' },
					{ name: 'Issue', value: 'issue' },
					{ name: 'Model', value: 'model' },
					{ name: 'Project', value: 'project' },
					{ name: 'Report', value: 'report' },
				],
				default: 'project',
			},
			...projectProperties,
			...modelProperties,
			...documentProperties,
			...drawingProperties,
			...issueProperties,
			...idsProperties,
			...clashProperties,
			...classificationProperties,
			...reportProperties,
		],
	};

	methods = {
		listSearch: {
			searchProjects: methods.searchProjects,
			searchModels: methods.searchModels,
			searchDocuments: methods.searchDocuments,
		},
		loadOptions: {
			getTopicTypes: methods.getTopicTypes,
			getTopicStatuses: methods.getTopicStatuses,
			getTopicPriorities: methods.getTopicPriorities,
			getReportTypes: methods.getReportTypes,
			getSuitabilityCodes: methods.getSuitabilityCodes,
			getIdsFiles: methods.getIdsFiles,
			getStoreys: methods.getStoreys,
			getCodeLists: methods.getCodeLists,
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const result = await handlers[`${resource}:${operation}`](this, i);
				const pairedItem = { item: i };

				if (Array.isArray(result)) {
					out.push(...result.map((json) => ({ json, pairedItem })));
				} else if (result && 'binary' in result) {
					out.push({ ...(result as INodeExecutionData), pairedItem });
				} else {
					// Calls that answer "204 No Content" have nothing to pass on.
					out.push({ json: (result as IDataObject) || { success: true }, pairedItem });
				}
			} catch (error) {
				if (!this.continueOnFail()) {
					if (error instanceof NodeOperationError) {
						throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
					}
					throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
				}
				out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
			}
		}

		return [out];
	}
}
