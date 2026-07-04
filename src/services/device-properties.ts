import type { SoapClient } from "../core/soap-client.js";

const URN = "urn:schemas-upnp-org:service:DeviceProperties:1";
const PATH = "/DeviceProperties/Control";

export class DevicePropertiesService {
	constructor(
		private readonly soap: SoapClient,
		private readonly host: string,
	) {}

	async getHouseholdId(): Promise<string> {
		const raw = await this.soap.execute<{ CurrentHouseholdID: string }>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetHouseholdID",
		});
		return raw.CurrentHouseholdID;
	}
}
