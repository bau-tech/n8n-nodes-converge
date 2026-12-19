import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export type Context =
	| IExecuteFunctions
	| IHookFunctions
	| ILoadOptionsFunctions
	| IWebhookFunctions;

export const BCF = '/bcf/3.0';

/** One authenticated call to the Converge API. */
export async function convergeRequest(
	ctx: Context,
	method: IHttpRequestMethods,
	path: string,
	options: Partial<IHttpRequestOptions> = {},
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
	const credentials = await ctx.getCredentials('convergeApi');
	const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');
	const request: IHttpRequestOptions = {
		method,
		url: `${baseUrl}${path}`,
		json: true,
		arrayFormat: 'repeat',
		...options,
	};
	try {
		return await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'convergeApi', request);
	} catch (error) {
		// n8n's helper has usually wrapped the failure already, and re-wrapping hands the same
		// object back and ignores a message option, so the message is set on the result.
		const apiError = new NodeApiError(ctx.getNode(), error as JsonObject);
		const message = serverMessage(error);
		if (message) apiError.message = message;
		throw apiError;
	}
}

/**
 * Converge says why it refused in the response body; n8n's generic text ("check your
 * credentials" for every 403) would hide it. Downloads deliver that body as bytes.
 */
export function serverMessage(error: unknown): string | undefined {
	type Failure = {
		context?: { data?: unknown };
		response?: { data?: unknown; body?: unknown };
		cause?: Failure;
	};
	const failure = error as Failure;
	const response = failure?.response ?? failure?.cause?.response;
	let body: unknown = failure?.context?.data ?? response?.data ?? response?.body;
	if (Buffer.isBuffer(body) || body instanceof ArrayBuffer) {
		body = Buffer.from(body as ArrayBuffer).toString('utf8');
	}
	if (typeof body === 'string') {
		try {
			body = JSON.parse(body);
		} catch {
			return undefined;
		}
	}
	const message = (body as { message?: unknown })?.message;
	return typeof message === 'string' && message ? message : undefined;
}

/** Drops unset values, so optional fields are not sent as empty strings. */
export function compact(input: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(input).filter(([, v]) => v !== '' && v !== undefined && v !== null),
	);
}

/** All issues of a project, or the first `limit`, newest first. */
export async function listTopics(
	ctx: Context,
	projectId: string,
	limit: number | undefined,
	filter = '',
): Promise<IDataObject[]> {
	const page = 500;
	const out: IDataObject[] = [];
	for (;;) {
		const top = limit === undefined ? page : Math.min(page, limit - out.length);
		const rows = (await convergeRequest(ctx, 'GET', `${BCF}/projects/${projectId}/topics`, {
			qs: compact({ $top: top, $skip: out.length, $filter: filter }),
		})) as IDataObject[];
		out.push(...rows);
		if (rows.length < top || (limit !== undefined && out.length >= limit)) return out;
	}
}

/** Builds a multipart/form-data body holding one file, without extra dependencies. */
export function multipartFile(fileName: string, mimeType: string, data: Buffer) {
	const boundary = `----converge${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
	const safeName = fileName.replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/"/g, '%22');
	const head =
		`--${boundary}\r\n` +
		`Content-Disposition: form-data; name="file"; filename="${safeName}"\r\n` +
		`Content-Type: ${mimeType}\r\n\r\n`;
	return {
		body: Buffer.concat([Buffer.from(head), data, Buffer.from(`\r\n--${boundary}--\r\n`)]),
		headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
	};
}

/** The file name a download response announces (RFC 5987 form first). */
export function fileNameFrom(disposition: string | undefined, fallback: string): string {
	const encoded = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition ?? '')?.[1];
	if (encoded) {
		try {
			return decodeURIComponent(encoded.replace(/"/g, ''));
		} catch {
			return encoded;
		}
	}
	return /filename="?([^";]+)"?/i.exec(disposition ?? '')?.[1] ?? fallback;
}

/** The generated drawings among a project's files; each drawing's PDF has its DXF or CSV beside it. */
export function drawingsOf(rows: IDataObject[], pdfOnly: boolean): IDataObject[] {
	return rows.filter(
		(row) =>
			row.doc_type === 'drawing' &&
			(!pdfOnly || String(row.filename).toLowerCase().endsWith('.pdf')),
	);
}
