import { XMLParser } from "fast-xml-parser";
import type {
	BrowseResult,
	DIDLItem,
	ZoneGroup,
	ZoneGroupMember,
} from "./types.js";
import { extractIp } from "./utils.js";

const SOAP_NS = "http://schemas.xmlsoap.org/soap/envelope/";
const SOAP_ENC = "http://schemas.xmlsoap.org/soap/encoding/";

export function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export function buildBroadcastMetadata(title: string): string {
	const t = escapeXml(title);
	return (
		`<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"` +
		` xmlns:dc="http://purl.org/dc/elements/1.1/"` +
		` xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">` +
		`<item id="1" parentID="0" restricted="true">` +
		`<dc:title>${t}</dc:title>` +
		`<upnp:class>object.item.audioItem.audioBroadcast</upnp:class>` +
		`</item></DIDL-Lite>`
	);
}

export function buildSoapEnvelope(
	serviceUrn: string,
	action: string,
	args: Record<string, string | number> = {},
): string {
	// Sonos requires args sorted alphabetically
	const sortedKeys = Object.keys(args).sort();
	const argsXml = sortedKeys
		.map((k) => `<${k}>${escapeXml(String(args[k]))}</${k}>`)
		.join("");

	return [
		`<?xml version="1.0" encoding="utf-8"?>`,
		`<s:Envelope xmlns:s="${SOAP_NS}" s:encodingStyle="${SOAP_ENC}">`,
		`<s:Body>`,
		`<u:${action} xmlns:u="${serviceUrn}">${argsXml}</u:${action}>`,
		`</s:Body>`,
		`</s:Envelope>`,
	].join("");
}

const responseParser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: "@_",
	allowBooleanAttributes: true,
	parseTagValue: false,
	isArray: (name) =>
		["item", "container", "ZoneGroup", "ZoneGroupMember", "Satellite"].includes(
			name,
		),
});

export function parseSoapBody(xml: string): Record<string, unknown> {
	const parsed = responseParser.parse(xml) as Record<string, unknown>;
	const envelope = parsed["s:Envelope"] as Record<string, unknown> | undefined;
	if (!envelope) throw new Error("Missing s:Envelope in SOAP response");
	const body = envelope["s:Body"] as Record<string, unknown> | undefined;
	if (!body) throw new Error("Missing s:Body in SOAP response");
	return body;
}

export type SoapFault = {
	errorCode: number;
	errorDescription: string;
};

export function extractSoapFault(
	body: Record<string, unknown>,
): SoapFault | null {
	const fault = body["s:Fault"] as Record<string, unknown> | undefined;
	if (!fault) return null;

	const detail = fault.detail as Record<string, unknown> | undefined;
	const upnpError =
		(detail?.UPnPError as Record<string, unknown> | undefined) ?? {};

	const errorCode = Number(upnpError.errorCode ?? -1);
	const errorDescription = String(
		upnpError.errorDescription ?? "Unknown error",
	);
	return { errorCode, errorDescription };
}

export function getResponseBody<T>(
	body: Record<string, unknown>,
	action: string,
): T {
	// Response element is named <u:{action}Response> or could use any prefix
	const responseKey = Object.keys(body).find((k) =>
		k.toLowerCase().endsWith(`${action.toLowerCase()}response`),
	);
	if (!responseKey) {
		throw new Error(
			`Response element for action "${action}" not found in body`,
		);
	}
	return body[responseKey] as T;
}

export function parseDIDL(xml: string): DIDLItem[] {
	if (!xml || xml.trim() === "" || xml === "NOT_IMPLEMENTED") return [];

	let parsed: Record<string, unknown>;
	try {
		parsed = responseParser.parse(xml) as Record<string, unknown>;
	} catch {
		return [];
	}

	const didl =
		(parsed["DIDL-Lite"] as Record<string, unknown> | undefined) ?? {};
	const rawItems = (didl.item as unknown[]) ?? [];

	return rawItems.map((raw) => {
		const item = raw as Record<string, unknown>;
		const res =
			(item.res as Record<string, unknown> | string | undefined) ?? {};
		const resText =
			typeof res === "string"
				? res
				: ((res["#text"] as string | undefined) ?? "");
		const duration =
			typeof res === "string"
				? undefined
				: (res["@_duration"] as string | undefined);

		const albumArtUri = item["upnp:albumArtURI"] as string | undefined;
		const resMd = item["r:resMD"] as string | undefined;
		return {
			id: (item["@_id"] as string) ?? "",
			parentId: (item["@_parentID"] as string) ?? "",
			title: (item["dc:title"] as string) ?? "",
			artist: (item["dc:creator"] as string) ?? "",
			album: (item["upnp:album"] as string) ?? "",
			...(albumArtUri !== undefined ? { albumArtUri } : {}),
			...(duration !== undefined ? { duration } : {}),
			uri: resText,
			upnpClass: (item["upnp:class"] as string) ?? "",
			...(resMd !== undefined ? { resMd } : {}),
		};
	});
}

export function parseBrowseResult(
	result: string,
	numberReturned: string,
	totalMatches: string,
): BrowseResult {
	return {
		items: parseDIDL(result),
		totalMatches: Number(totalMatches),
		numberReturned: Number(numberReturned),
	};
}

export function parseZoneGroupState(xml: string): ZoneGroup[] {
	if (!xml || xml.trim() === "") return [];

	let parsed: Record<string, unknown>;
	try {
		parsed = responseParser.parse(xml) as Record<string, unknown>;
	} catch {
		return [];
	}

	// The XML may have a <ZoneGroupState> wrapper or be bare <ZoneGroups>
	const root =
		(parsed.ZoneGroupState as Record<string, unknown> | undefined) ?? parsed;
	const zoneGroupsEl =
		(root.ZoneGroups as Record<string, unknown> | undefined) ?? root;
	const rawGroups = (zoneGroupsEl.ZoneGroup as unknown[]) ?? [];

	return rawGroups.map((raw) => {
		const group = raw as Record<string, unknown>;
		const coordinatorUuid = (group["@_Coordinator"] as string) ?? "";
		const groupId = (group["@_ID"] as string) ?? "";
		const rawMembers = (group.ZoneGroupMember as unknown[]) ?? [];

		const members: ZoneGroupMember[] = rawMembers.map((m) => {
			const member = m as Record<string, unknown>;
			const location = (member["@_Location"] as string) ?? "";
			const ip = extractIp(location);
			return {
				uuid: (member["@_UUID"] as string) ?? "",
				location,
				zoneName: (member["@_ZoneName"] as string) ?? "",
				ip,
				invisible: (member["@_Invisible"] as string) === "1",
			};
		});

		const coordinator =
			members.find((m) => m.uuid === coordinatorUuid) ?? members[0];

		if (!coordinator) {
			throw new Error(`No coordinator found for group ${groupId}`);
		}

		return { id: groupId, coordinator, members };
	});
}
