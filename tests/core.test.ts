import { assert, describe, expect, it, vi } from "vitest";
import {
	DeviceUnreachableError,
	SoapFaultError,
	TimeoutError,
} from "../src/core/errors.js";
import { SoapClient } from "../src/core/soap-client.js";
import {
	buildSoapEnvelope,
	escapeXml,
	extractSoapFault,
	getResponseBody,
	parseDIDL,
	parseSoapBody,
	parseZoneGroupState,
} from "../src/core/xml.js";

// ── escapeXml ──────────────────────────────────────────────────────────────

describe("escapeXml", () => {
	it("escapes all special chars", () => {
		expect(escapeXml(`<foo bar="baz" it's & done>`)).toBe(
			"&lt;foo bar=&quot;baz&quot; it&apos;s &amp; done&gt;",
		);
	});

	it("leaves plain strings unchanged", () => {
		expect(escapeXml("hello world")).toBe("hello world");
	});
});

// ── buildSoapEnvelope ──────────────────────────────────────────────────────

describe("buildSoapEnvelope", () => {
	it("builds a valid SOAP envelope", () => {
		const xml = buildSoapEnvelope(
			"urn:schemas-upnp-org:service:AVTransport:1",
			"Play",
			{ InstanceID: 0, Speed: "1" },
		);
		expect(xml).toContain(
			`xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"`,
		);
		expect(xml).toContain(
			`<u:Play xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">`,
		);
		expect(xml).toContain(`<InstanceID>0</InstanceID>`);
		expect(xml).toContain(`<Speed>1</Speed>`);
	});

	it("sorts args alphabetically", () => {
		const xml = buildSoapEnvelope("urn:test", "Test", {
			Zebra: "z",
			Alpha: "a",
			Middle: "m",
		});
		const alphaPos = xml.indexOf("<Alpha>");
		const middlePos = xml.indexOf("<Middle>");
		const zebraPos = xml.indexOf("<Zebra>");
		expect(alphaPos).toBeLessThan(middlePos);
		expect(middlePos).toBeLessThan(zebraPos);
	});

	it("builds with no args", () => {
		const xml = buildSoapEnvelope("urn:test", "GetState");
		expect(xml).toContain('<u:GetState xmlns:u="urn:test"></u:GetState>');
	});

	it("escapes special chars in values", () => {
		const xml = buildSoapEnvelope("urn:test", "Play", {
			Uri: "x-file://foo&bar<baz>",
		});
		expect(xml).toContain("<Uri>x-file://foo&amp;bar&lt;baz&gt;</Uri>");
	});
});

// ── parseSoapBody ──────────────────────────────────────────────────────────

describe("parseSoapBody", () => {
	it("extracts the body from a SOAP response", () => {
		const xml = `<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <u:PlayResponse xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"/>
  </s:Body>
</s:Envelope>`;
		const body = parseSoapBody(xml);
		expect(body).toHaveProperty("u:PlayResponse");
	});

	it("throws on missing envelope", () => {
		expect(() => parseSoapBody("<notEnvelope/>")).toThrow("Missing s:Envelope");
	});
});

// ── extractSoapFault ───────────────────────────────────────────────────────

describe("extractSoapFault", () => {
	it("returns null when no fault present", () => {
		expect(extractSoapFault({ "u:PlayResponse": {} })).toBeNull();
	});

	it("extracts UPnP error code and description", () => {
		const body = parseSoapBody(`<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <s:Fault>
      <faultcode>s:Client</faultcode>
      <faultstring>UPnPError</faultstring>
      <detail>
        <UPnPError>
          <errorCode>701</errorCode>
          <errorDescription>Transition not available</errorDescription>
        </UPnPError>
      </detail>
    </s:Fault>
  </s:Body>
</s:Envelope>`);
		const fault = extractSoapFault(body);
		expect(fault).not.toBeNull();
		expect(fault?.errorCode).toBe(701);
		expect(fault?.errorDescription).toBe("Transition not available");
	});
});

// ── getResponseBody ────────────────────────────────────────────────────────

describe("getResponseBody", () => {
	it("extracts response by action name", () => {
		const body = {
			"u:GetVolumeResponse": { CurrentVolume: "42" },
		};
		const result = getResponseBody<{ CurrentVolume: string }>(
			body,
			"GetVolume",
		);
		expect(result.CurrentVolume).toBe("42");
	});

	it("is case-insensitive for action matching", () => {
		const body = { "u:GetPositionInfoResponse": { Track: "1" } };
		const result = getResponseBody<{ Track: string }>(body, "getpositioninfo");
		expect(result.Track).toBe("1");
	});

	it("throws when response element not found", () => {
		expect(() => getResponseBody({}, "Play")).toThrow("not found");
	});
});

// ── parseDIDL ──────────────────────────────────────────────────────────────

describe("parseDIDL", () => {
	const sampleDIDL = `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">
  <item id="Q:0/1" parentID="Q:0" restricted="true">
    <res protocolInfo="x-rincon-mp3radio:*:audio/mpeg:*" duration="0:03:45">x-file-cifs://192.168.1.1/music/song.mp3</res>
    <dc:title>Test Song</dc:title>
    <dc:creator>Test Artist</dc:creator>
    <upnp:album>Test Album</upnp:album>
    <upnp:albumArtURI>http://art.example.com/cover.jpg</upnp:albumArtURI>
    <upnp:class>object.item.audioItem.musicTrack</upnp:class>
  </item>
</DIDL-Lite>`;

	it("parses a single DIDL item", () => {
		const items = parseDIDL(sampleDIDL);
		expect(items).toHaveLength(1);
		const item = items[0];
		assert(item !== undefined);
		expect(item.title).toBe("Test Song");
		expect(item.artist).toBe("Test Artist");
		expect(item.album).toBe("Test Album");
		expect(item.albumArtUri).toBe("http://art.example.com/cover.jpg");
		expect(item.uri).toBe("x-file-cifs://192.168.1.1/music/song.mp3");
		expect(item.duration).toBe("0:03:45");
		expect(item.id).toBe("Q:0/1");
		expect(item.parentId).toBe("Q:0");
	});

	it("returns empty array for empty input", () => {
		expect(parseDIDL("")).toHaveLength(0);
		expect(parseDIDL("NOT_IMPLEMENTED")).toHaveLength(0);
	});

	it("parses multiple items", () => {
		const xml = `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">
  <item id="Q:0/1" parentID="Q:0" restricted="true"><dc:title>Song 1</dc:title><dc:creator>A</dc:creator><upnp:album>B</upnp:album><upnp:class>object.item.audioItem.musicTrack</upnp:class><res>uri1</res></item>
  <item id="Q:0/2" parentID="Q:0" restricted="true"><dc:title>Song 2</dc:title><dc:creator>A</dc:creator><upnp:album>B</upnp:album><upnp:class>object.item.audioItem.musicTrack</upnp:class><res>uri2</res></item>
</DIDL-Lite>`;
		expect(parseDIDL(xml)).toHaveLength(2);
	});
});

// ── parseZoneGroupState ────────────────────────────────────────────────────

describe("parseZoneGroupState", () => {
	const sampleXml = `<ZoneGroupState>
  <ZoneGroups>
    <ZoneGroup Coordinator="RINCON_AAA" ID="RINCON_AAA:1">
      <ZoneGroupMember UUID="RINCON_AAA" Location="http://192.168.1.100:1400/xml/device_description.xml" ZoneName="Living Room" Invisible="0"/>
    </ZoneGroup>
    <ZoneGroup Coordinator="RINCON_BBB" ID="RINCON_BBB:2">
      <ZoneGroupMember UUID="RINCON_BBB" Location="http://192.168.1.101:1400/xml/device_description.xml" ZoneName="Kitchen" Invisible="0"/>
      <ZoneGroupMember UUID="RINCON_CCC" Location="http://192.168.1.102:1400/xml/device_description.xml" ZoneName="Bedroom" Invisible="0"/>
    </ZoneGroup>
  </ZoneGroups>
</ZoneGroupState>`;

	it("parses two groups correctly", () => {
		const groups = parseZoneGroupState(sampleXml);
		expect(groups).toHaveLength(2);
	});

	it("identifies coordinator and members", () => {
		const groups = parseZoneGroupState(sampleXml);
		const kitchen = groups.find((g) => g.coordinator.uuid === "RINCON_BBB");
		assert(kitchen !== undefined);
		expect(kitchen.members).toHaveLength(2);
		expect(kitchen.coordinator.zoneName).toBe("Kitchen");
	});

	it("extracts IP from location URL", () => {
		const groups = parseZoneGroupState(sampleXml);
		expect(groups[0]?.coordinator.ip).toBe("192.168.1.100");
	});

	it("returns empty array for empty input", () => {
		expect(parseZoneGroupState("")).toHaveLength(0);
	});
});

// ── SoapClient ──────────────────────────────────────────────────────────────

describe("SoapClient", () => {
	const makeSuccessResponse = (
		action: string,
		fields: Record<string, string>,
	) => {
		const body = Object.entries(fields)
			.map(([k, v]) => `<${k}>${v}</${k}>`)
			.join("");
		return new Response(
			`<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:${action}Response>${body}</u:${action}Response></s:Body></s:Envelope>`,
			{ status: 200, headers: { "Content-Type": "text/xml" } },
		);
	};

	const makeFaultResponse = (errorCode: number, errorDescription: string) =>
		new Response(
			`<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault><faultcode>s:Client</faultcode><faultstring>UPnPError</faultstring><detail><UPnPError><errorCode>${errorCode}</errorCode><errorDescription>${errorDescription}</errorDescription></UPnPError></detail></s:Fault></s:Body></s:Envelope>`,
			{ status: 500, headers: { "Content-Type": "text/xml" } },
		);

	it("executes a SOAP action and returns typed result", async () => {
		const fetchFn = vi
			.fn()
			.mockResolvedValue(
				makeSuccessResponse("GetVolume", { CurrentVolume: "42" }),
			);
		const client = new SoapClient({ fetchFn });
		const result = await client.execute<{ CurrentVolume: string }>({
			host: "192.168.1.100",
			path: "/MediaRenderer/RenderingControl/Control",
			serviceUrn: "urn:schemas-upnp-org:service:RenderingControl:1",
			action: "GetVolume",
			args: { Channel: "Master", InstanceID: 0 },
		});
		expect(result.CurrentVolume).toBe("42");
	});

	it("sends correct headers", async () => {
		const fetchFn = vi.fn().mockResolvedValue(makeSuccessResponse("Play", {}));
		const client = new SoapClient({ fetchFn });
		await client.execute({
			host: "192.168.1.100",
			path: "/MediaRenderer/AVTransport/Control",
			serviceUrn: "urn:schemas-upnp-org:service:AVTransport:1",
			action: "Play",
			args: { InstanceID: 0, Speed: "1" },
		});
		const [url, options] = fetchFn.mock.calls[0] as [string, RequestInit];
		expect(url).toBe(
			"http://192.168.1.100:1400/MediaRenderer/AVTransport/Control",
		);
		expect((options.headers as Record<string, string>).SOAPAction).toBe(
			'"urn:schemas-upnp-org:service:AVTransport:1#Play"',
		);
		expect((options.headers as Record<string, string>).Connection).toBe(
			"close",
		);
	});

	it("throws SoapFaultError on UPnP fault", async () => {
		const fetchFn = vi
			.fn()
			.mockResolvedValue(makeFaultResponse(701, "Transition not available"));
		const client = new SoapClient({ fetchFn });
		await expect(
			client.execute({
				host: "192.168.1.100",
				path: "/MediaRenderer/AVTransport/Control",
				serviceUrn: "urn:schemas-upnp-org:service:AVTransport:1",
				action: "Play",
			}),
		).rejects.toBeInstanceOf(SoapFaultError);
	});

	it("throws TimeoutError when fetch is aborted", async () => {
		const fetchFn = vi.fn().mockImplementation(
			(_url: string, options: RequestInit) =>
				new Promise((_, reject) => {
					options.signal?.addEventListener("abort", () => {
						const err = new Error("The operation was aborted");
						err.name = "AbortError";
						reject(err);
					});
				}),
		);
		const client = new SoapClient({ fetchFn, timeout: 50 });
		await expect(
			client.execute({
				host: "192.168.1.100",
				path: "/test",
				serviceUrn: "urn:test",
				action: "Test",
			}),
		).rejects.toBeInstanceOf(TimeoutError);
	});

	it("throws DeviceUnreachableError on network failure", async () => {
		const fetchFn = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
		const client = new SoapClient({ fetchFn });
		await expect(
			client.execute({
				host: "192.168.1.100",
				path: "/test",
				serviceUrn: "urn:test",
				action: "Test",
			}),
		).rejects.toBeInstanceOf(DeviceUnreachableError);
	});
});
