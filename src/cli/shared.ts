import { DiscoveryError } from "../core/errors.js";
import type { SonosDevice } from "../device.js";
import { SsdpDiscovery } from "../discovery/ssdp.js";
import { SonosManager } from "../manager.js";

export type GlobalOptions = {
	ip?: string;
	timeout?: string;
	format?: string;
};

export type Format = "plain" | "json" | "tsv";

export function resolveFormat(opts: GlobalOptions): Format {
	switch (opts.format?.toLowerCase()) {
		case "json":
			return "json";
		case "tsv":
			return "tsv";
		default:
			return "plain";
	}
}

function validateIp(ip: string): void {
	const parts = ip.split(".");
	const valid =
		parts.length === 4 &&
		parts.every((p) => /^\d+$/.test(p) && Number(p) <= 255);
	if (!valid) {
		throw new Error(
			`Invalid IP address: "${ip}". Expected a numeric IPv4 address (e.g. 192.168.1.100).`,
		);
	}
}

function parseTimeout(raw: string | undefined): number {
	if (raw === undefined) return 5_000;
	const n = Number(raw);
	if (Number.isNaN(n) || n < 100) {
		throw new Error(`--timeout must be a number ≥ 100 (got "${raw}").`);
	}
	return n;
}

export async function createManager(
	opts: GlobalOptions,
): Promise<SonosManager> {
	const timeout = parseTimeout(opts.timeout);

	if (opts.ip) {
		validateIp(opts.ip);
		const manager = new SonosManager({ timeout });
		await manager.connectToDevice(opts.ip);
		return manager;
	}

	// Try SSDP; fall back with a clear message if dgram isn't available
	try {
		const manager = new SonosManager({
			discovery: new SsdpDiscovery(),
			timeout,
		});
		await manager.discover(timeout);
		return manager;
	} catch (err) {
		const isUnavailable =
			err instanceof DiscoveryError && err.code === "DGRAM_UNAVAILABLE";
		if (isUnavailable) {
			console.error(
				"SSDP discovery requires Node.js. Use --ip <speaker-ip> to specify a device.\n" +
					"Example: sonos --ip 192.168.1.100 discover",
			);
			process.exit(1);
		}
		throw err;
	}
}

export async function withManager(
	opts: GlobalOptions,
	fn: (manager: SonosManager) => Promise<void>,
): Promise<void> {
	let manager: SonosManager | undefined;
	try {
		manager = await createManager(opts);
		await fn(manager);
	} catch (err) {
		handleError(err);
	} finally {
		manager?.dispose();
	}
}

// NOTE: process.exit() calls inside resolveDevice intentionally bypass the
// finally block in withManager. For a CLI process this is fine — the OS
// reclaims resources on exit. Do not reuse resolveDevice in library code.
export async function resolveDevice(
	manager: SonosManager,
	roomQuery?: string,
): Promise<SonosDevice> {
	const devices = manager.getDevices();

	if (devices.length === 0) {
		console.error("No Sonos devices found on the network.");
		process.exit(1);
	}

	if (roomQuery) {
		const result = manager.findDevice(roomQuery);
		if (result.kind === "found") {
			return result.device;
		} else if (result.kind === "ambiguous") {
			console.error(
				`Ambiguous room "${roomQuery}". Did you mean one of: ${result.matches.map((d) => `"${d.name}"`).join(", ")}?`,
			);
			process.exit(1);
		} else {
			const available = devices.map((d) => `"${d.name}"`).join(", ");
			console.error(
				`Room "${roomQuery}" not found. Available rooms: ${available}`,
			);
			process.exit(1);
		}
	}

	if (devices.length === 1) {
		const device = devices[0];
		if (device) return device;
	}

	const available = devices.map((d) => `"${d.name}"`).join(", ");
	console.error(
		`Multiple rooms found. Specify --room <name>.\nAvailable: ${available}`,
	);
	process.exit(1);
}

export function handleError(err: unknown): never {
	const msg = err instanceof Error ? err.message : String(err);
	console.error(`Error: ${msg}`);
	process.exit(1);
}
