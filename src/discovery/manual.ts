import { SoapClient } from "../core/soap-client.js";
import { extractPort } from "../core/utils.js";
import { ZoneGroupTopologyService } from "../services/zone-group-topology.js";
import type { DiscoveredDevice, DiscoveryAdapter } from "./types.js";

export type ManualDiscoveryOptions = {
	fetchFn?: typeof fetch;
	timeout?: number;
};

export class ManualDiscovery implements DiscoveryAdapter {
	private readonly fetchFn: typeof fetch;
	private readonly timeout: number;

	constructor(
		private readonly seedIp: string,
		{ fetchFn, timeout = 10_000 }: ManualDiscoveryOptions = {},
	) {
		this.fetchFn = fetchFn ?? globalThis.fetch;
		this.timeout = timeout;
	}

	async *discover(): AsyncIterable<DiscoveredDevice> {
		const soap = new SoapClient({
			fetchFn: this.fetchFn,
			timeout: this.timeout,
		});
		const topology = new ZoneGroupTopologyService(soap, this.seedIp);
		const groups = await topology.getZoneGroupState();

		const seen = new Set<string>();
		for (const group of groups) {
			for (const member of group.members) {
				if (member.invisible || seen.has(member.uuid)) continue;
				seen.add(member.uuid);

				yield {
					ip: member.ip,
					port: extractPort(member.location),
					location: member.location,
				};
			}
		}
	}

	dispose(): void {
		// Nothing to clean up
	}
}
