import {
	DeviceUnreachableError,
	SoapFaultError,
	TimeoutError,
} from "./errors.js";
import {
	buildSoapEnvelope,
	extractSoapFault,
	getResponseBody,
	parseSoapBody,
} from "./xml.js";

export type SoapClientOptions = {
	fetchFn?: typeof fetch;
	timeout?: number;
};

export type SoapExecuteParams = {
	host: string;
	port?: number;
	path: string;
	serviceUrn: string;
	action: string;
	args?: Record<string, string | number>;
};

const SONOS_PORT = 1400;

export class SoapClient {
	private readonly fetchFn: typeof fetch;
	private readonly timeout: number;

	constructor({ fetchFn, timeout = 15_000 }: SoapClientOptions = {}) {
		this.fetchFn = fetchFn ?? globalThis.fetch;
		this.timeout = timeout;
	}

	async execute<T>(params: SoapExecuteParams): Promise<T> {
		const { host, port = SONOS_PORT, path, serviceUrn, action, args } = params;
		const url = `http://${host}:${port}${path}`;
		const body = buildSoapEnvelope(serviceUrn, action, args);

		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), this.timeout);

		let response: Response;
		try {
			response = await this.fetchFn(url, {
				method: "POST",
				headers: {
					"Content-Type": "text/xml; charset=utf-8",
					SOAPAction: `"${serviceUrn}#${action}"`,
					Connection: "close",
				},
				body,
				signal: controller.signal,
				// Sonos speakers never redirect; treating any redirect as an error
				// prevents SOAP payloads from being forwarded to unintended hosts
				// (captive portals, network interception, MITM).
				...({ redirect: "error" } as RequestInit),
			});
		} catch (err) {
			if (err instanceof Error && err.name === "AbortError") {
				throw new TimeoutError(host, this.timeout);
			}
			throw new DeviceUnreachableError(host, err);
		} finally {
			clearTimeout(timer);
		}

		const text = await response.text();

		let soapBody: Record<string, unknown>;
		try {
			soapBody = parseSoapBody(text);
		} catch (err) {
			throw new DeviceUnreachableError(
				host,
				new Error(`Failed to parse SOAP response: ${text.slice(0, 200)}`, {
					cause: err,
				}),
			);
		}

		const fault = extractSoapFault(soapBody);
		if (fault) {
			throw new SoapFaultError(fault.errorCode, fault.errorDescription);
		}

		return getResponseBody<T>(soapBody, action);
	}
}
