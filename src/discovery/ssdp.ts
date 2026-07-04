import { DiscoveryError } from "../core/errors.js";
import { extractIp, extractPort } from "../core/utils.js";
import type { DiscoveredDevice, DiscoveryAdapter } from "./types.js";

const SSDP_MULTICAST = "239.255.255.250";
const SSDP_PORT = 1900;
const SEARCH_TARGET = "urn:schemas-upnp-org:device:ZonePlayer:1";

const M_SEARCH = [
	"M-SEARCH * HTTP/1.1",
	`HOST: ${SSDP_MULTICAST}:${SSDP_PORT}`,
	'MAN: "ssdp:discover"',
	"MX: 1",
	`ST: ${SEARCH_TARGET}`,
	"",
	"",
].join("\r\n");

function parseLocation(response: string): string | null {
	for (const line of response.split("\r\n")) {
		if (line.toLowerCase().startsWith("location:")) {
			return line.slice("location:".length).trim();
		}
	}
	return null;
}

export class SsdpDiscovery implements DiscoveryAdapter {
	private socket: import("node:dgram").Socket | null = null;

	async *discover(timeout = 5_000): AsyncIterable<DiscoveredDevice> {
		if (this.socket) {
			throw new DiscoveryError(
				"SsdpDiscovery is already running — call dispose() before starting a new scan.",
				{ code: "ALREADY_RUNNING" },
			);
		}

		let dgram: typeof import("node:dgram");
		try {
			dgram = await import("node:dgram");
		} catch {
			throw new DiscoveryError(
				"SSDP discovery requires Node.js (dgram module unavailable). " +
					"Use ManualDiscovery or provide a custom DiscoveryAdapter instead.",
				{ code: "DGRAM_UNAVAILABLE" },
			);
		}

		const seen = new Set<string>();
		const queue: DiscoveredDevice[] = [];
		// Use object wrapper so TypeScript tracks mutations inside closures
		const signal = { resolve: null as (() => void) | null };
		let socketError: Error | null = null;

		const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
		this.socket = socket;

		socket.on("message", (msg: Buffer) => {
			const text = msg.toString("utf8");
			const location = parseLocation(text);
			if (!location || seen.has(location)) return;
			seen.add(location);

			const ip = extractIp(location);
			const port = extractPort(location);
			if (!ip) return;

			queue.push({ ip, port, location });
			signal.resolve?.();
			signal.resolve = null;
		});

		await new Promise<void>((res, rej) => {
			socket.once("error", rej);
			socket.bind(0, () => {
				// Replace bind-phase error handler with a persistent one that
				// surfaces post-bind errors (ENETUNREACH, etc.) to the generator.
				socket.removeListener("error", rej);
				socket.on("error", (err: Error) => {
					socketError = err;
					signal.resolve?.();
					signal.resolve = null;
				});
				socket.setBroadcast(true);
				res();
			});
		});

		// Send M-SEARCH 3 times with delays between retransmissions for UDP reliability
		const msgBuf = Buffer.from(M_SEARCH);
		for (let i = 0; i < 3; i++) {
			await new Promise<void>((res, rej) => {
				socket.send(msgBuf, SSDP_PORT, SSDP_MULTICAST, (err) => {
					if (err) rej(err);
					else res();
				});
			});
			if (i < 2) await new Promise<void>((res) => setTimeout(res, 200));
		}

		const deadline = Date.now() + timeout;

		try {
			while (Date.now() < deadline) {
				if (socketError) throw socketError;
				if (queue.length > 0) {
					const item = queue.shift();
					if (item !== undefined) yield item;
					continue;
				}

				const remaining = deadline - Date.now();
				if (remaining <= 0) break;

				await Promise.race([
					new Promise<void>((res) => {
						signal.resolve = res;
					}),
					new Promise<void>((res) => setTimeout(res, remaining)),
				]);
			}

			// Drain any remaining items
			while (queue.length > 0) {
				const item = queue.shift();
				if (item !== undefined) yield item;
			}
		} finally {
			signal.resolve?.();
			this.dispose();
		}
	}

	dispose(): void {
		if (this.socket) {
			try {
				this.socket.close();
			} catch {
				// already closed
			}
			this.socket = null;
		}
	}
}
