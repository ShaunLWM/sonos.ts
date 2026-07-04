import type { SoapClient } from "../core/soap-client.js";
import type { BrowseResult } from "../core/types.js";
import { parseBrowseResult } from "../core/xml.js";

const URN = "urn:schemas-upnp-org:service:ContentDirectory:1";
const PATH = "/MediaServer/ContentDirectory/Control";

export const QUEUE_OBJECT_ID = "Q:0";
export const FAVORITES_OBJECT_ID = "FV:2";

export class ContentDirectoryService {
	constructor(
		private readonly soap: SoapClient,
		private readonly host: string,
	) {}

	async browse(
		objectId: string,
		start = 0,
		count = 100,
	): Promise<BrowseResult> {
		const raw = await this.soap.execute<{
			Result: string;
			NumberReturned: string;
			TotalMatches: string;
			UpdateID: string;
		}>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "Browse",
			args: {
				BrowseFlag: "BrowseDirectChildren",
				Filter: "*",
				ObjectID: objectId,
				RequestedCount: count,
				SortCriteria: "",
				StartingIndex: start,
			},
		});

		return parseBrowseResult(raw.Result, raw.NumberReturned, raw.TotalMatches);
	}
}
