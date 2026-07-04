import type { SoapClient } from "../core/soap-client.js";
import { clampVolume } from "../core/utils.js";

const URN = "urn:schemas-upnp-org:service:GroupRenderingControl:1";
const PATH = "/MediaRenderer/GroupRenderingControl/Control";

export class GroupRenderingControlService {
	constructor(
		private readonly soap: SoapClient,
		private readonly host: string,
	) {}

	async getGroupVolume(): Promise<number> {
		const raw = await this.soap.execute<{ CurrentVolume: string }>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetGroupVolume",
			args: { InstanceID: 0 },
		});
		return Number(raw.CurrentVolume);
	}

	async setGroupVolume(level: number): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "SetGroupVolume",
			args: { DesiredVolume: clampVolume(level), InstanceID: 0 },
		});
	}

	async getGroupMute(): Promise<boolean> {
		const raw = await this.soap.execute<{ CurrentMute: string }>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetGroupMute",
			args: { InstanceID: 0 },
		});
		return raw.CurrentMute === "1";
	}

	async setGroupMute(muted: boolean): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "SetGroupMute",
			args: { DesiredMute: muted ? 1 : 0, InstanceID: 0 },
		});
	}
}
