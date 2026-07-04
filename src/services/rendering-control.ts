import type { SoapClient } from "../core/soap-client.js";
import { clampVolume } from "../core/utils.js";

const URN = "urn:schemas-upnp-org:service:RenderingControl:1";
const PATH = "/MediaRenderer/RenderingControl/Control";

export type Channel = "Master" | "LF" | "RF";

export class RenderingControlService {
	constructor(
		private readonly soap: SoapClient,
		private readonly host: string,
	) {}

	async getVolume(channel: Channel = "Master"): Promise<number> {
		const raw = await this.soap.execute<{ CurrentVolume: string }>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetVolume",
			args: { Channel: channel, InstanceID: 0 },
		});
		return Number(raw.CurrentVolume);
	}

	async setVolume(level: number, channel: Channel = "Master"): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "SetVolume",
			args: {
				Channel: channel,
				DesiredVolume: clampVolume(level),
				InstanceID: 0,
			},
		});
	}

	async getMute(channel: Channel = "Master"): Promise<boolean> {
		const raw = await this.soap.execute<{ CurrentMute: string }>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetMute",
			args: { Channel: channel, InstanceID: 0 },
		});
		return raw.CurrentMute === "1";
	}

	async setMute(muted: boolean, channel: Channel = "Master"): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "SetMute",
			args: { Channel: channel, DesiredMute: muted ? 1 : 0, InstanceID: 0 },
		});
	}
}
