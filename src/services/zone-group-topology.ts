import type { SoapClient } from "../core/soap-client.js";
import type { ZoneGroup } from "../core/types.js";
import { parseZoneGroupState } from "../core/xml.js";

const URN = "urn:schemas-upnp-org:service:ZoneGroupTopology:1";
const PATH = "/ZoneGroupTopology/Control";

export class ZoneGroupTopologyService {
	constructor(
		private readonly soap: SoapClient,
		private readonly host: string,
	) {}

	async getZoneGroupState(): Promise<ZoneGroup[]> {
		const raw = await this.soap.execute<{ ZoneGroupState: string }>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetZoneGroupState",
		});

		return parseZoneGroupState(raw.ZoneGroupState);
	}
}
