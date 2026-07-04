export class SonosError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "SonosError";
	}
}

export class SoapFaultError extends SonosError {
	readonly errorCode: number;
	readonly errorDescription: string;

	constructor(errorCode: number, errorDescription: string) {
		super(`UPnP error ${errorCode}: ${errorDescription}`);
		this.name = "SoapFaultError";
		this.errorCode = errorCode;
		this.errorDescription = errorDescription;
	}
}

export class TimeoutError extends SonosError {
	constructor(host: string, timeoutMs: number) {
		super(`Request to ${host} timed out after ${timeoutMs}ms`);
		this.name = "TimeoutError";
	}
}

export class DeviceUnreachableError extends SonosError {
	constructor(host: string, cause?: unknown) {
		super(`Device at ${host} is unreachable`, { cause });
		this.name = "DeviceUnreachableError";
	}
}

export class DiscoveryError extends SonosError {
	readonly code?: string;

	constructor(message: string, options?: { code?: string; cause?: unknown }) {
		super(message, { cause: options?.cause });
		this.name = "DiscoveryError";
		if (options?.code !== undefined) this.code = options.code;
	}
}
