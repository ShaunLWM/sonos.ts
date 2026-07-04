import { SoapClient } from "./core/soap-client.js";
import type { ZoneGroup } from "./core/types.js";
import { SonosDevice } from "./device.js";
import type { DiscoveryAdapter } from "./discovery/types.js";
import { ZoneGroupTopologyService } from "./services/zone-group-topology.js";

export type SonosManagerOptions = {
	discovery?: DiscoveryAdapter;
	fetchFn?: typeof fetch;
	timeout?: number;
};

export type SonosGroup = {
	coordinator: SonosDevice;
	members: SonosDevice[];
	name: string;
};

export type FindDeviceResult =
	| { kind: "found"; device: SonosDevice }
	| { kind: "ambiguous"; matches: SonosDevice[] }
	| { kind: "not_found" };

export class SonosManager {
	private readonly soap: SoapClient;
	private readonly discovery: DiscoveryAdapter | undefined;
	private readonly devices = new Map<string, SonosDevice>();
	private groups: ZoneGroup[] = [];

	constructor({ discovery, fetchFn, timeout }: SonosManagerOptions = {}) {
		this.soap = new SoapClient({
			...(fetchFn !== undefined ? { fetchFn } : {}),
			...(timeout !== undefined ? { timeout } : {}),
		});
		this.discovery = discovery;
	}

	async discover(timeout = 5_000): Promise<SonosDevice[]> {
		if (!this.discovery) {
			throw new Error(
				"No discovery adapter provided. Pass a discovery adapter to SonosManager " +
					"or use connectToDevice(ip) if you know a speaker IP.",
			);
		}

		const seenIps = new Set<string>();
		let topologyLoaded = false;

		for await (const found of this.discovery.discover(timeout)) {
			if (seenIps.has(found.ip)) continue;
			seenIps.add(found.ip);

			if (!topologyLoaded) {
				try {
					await this._loadTopology(found.ip);
					topologyLoaded = true;
				} catch {
					// Try next device
				}
			}
		}

		if (!topologyLoaded && seenIps.size > 0) {
			// Fallback: try each found IP
			for (const ip of seenIps) {
				try {
					await this._loadTopology(ip);
					topologyLoaded = true;
					break;
				} catch {
					// continue
				}
			}
		}

		return this.getDevices();
	}

	async connectToDevice(ip: string): Promise<SonosDevice[]> {
		await this._loadTopology(ip);
		return this.getDevices();
	}

	private async _loadTopology(seedIp: string): Promise<void> {
		const topology = new ZoneGroupTopologyService(this.soap, seedIp);
		this.groups = await topology.getZoneGroupState();

		for (const group of this.groups) {
			const coordinatorIp = group.coordinator.ip;
			const coordinatorUuid = group.coordinator.uuid;

			for (const member of group.members) {
				if (member.invisible) continue;

				const existing = this.devices.get(member.uuid);
				if (existing) {
					// Update coordinator references in case of topology change
					existing.coordinatorIp = coordinatorIp;
					existing.coordinatorUuid = coordinatorUuid;
					existing.isCoordinator = member.uuid === group.coordinator.uuid;
					continue;
				}

				this.devices.set(
					member.uuid,
					new SonosDevice({
						soap: this.soap,
						uuid: member.uuid,
						name: member.zoneName,
						ip: member.ip,
						model: "",
						coordinatorIp,
						coordinatorUuid,
						isCoordinator: member.uuid === group.coordinator.uuid,
					}),
				);
			}
		}
	}

	async refreshTopology(): Promise<void> {
		const anyDevice = this.devices.values().next().value;
		if (!anyDevice)
			throw new Error(
				"No devices loaded. Run discover() or connectToDevice() first.",
			);
		await this._loadTopology(anyDevice.ip);
	}

	getDevices(): SonosDevice[] {
		return [...this.devices.values()];
	}

	getGroups(): SonosGroup[] {
		return this.groups.map((group) => {
			const coordinator = this.devices.get(group.coordinator.uuid);
			if (!coordinator) {
				throw new Error(
					`Coordinator ${group.coordinator.uuid} not found in device map`,
				);
			}
			return {
				coordinator,
				members: group.members
					.filter((m) => !m.invisible)
					.map((m) => {
						const device = this.devices.get(m.uuid);
						if (!device)
							throw new Error(`Device ${m.uuid} not found in device map`);
						return device;
					}),
				name: group.coordinator.zoneName,
			};
		});
	}

	getDeviceByName(name: string): SonosDevice | undefined {
		const lower = name.toLowerCase();
		return [...this.devices.values()].find(
			(d) => d.name.toLowerCase() === lower,
		);
	}

	findDevice(query: string): FindDeviceResult {
		const lower = query.toLowerCase();

		// 1. Exact case-insensitive match
		const exact = [...this.devices.values()].find(
			(d) => d.name.toLowerCase() === lower,
		);
		if (exact) return { kind: "found", device: exact };

		// 2. Substring match
		const partial = [...this.devices.values()].filter((d) =>
			d.name.toLowerCase().includes(lower),
		);
		if (partial.length === 1) {
			const device = partial[0];
			if (device) return { kind: "found", device };
		}
		if (partial.length > 1) return { kind: "ambiguous", matches: partial };

		return { kind: "not_found" };
	}

	dispose(): void {
		this.discovery?.dispose();
		this.devices.clear();
		this.groups = [];
	}
}
