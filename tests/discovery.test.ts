import { describe, expect, it, vi } from "vitest";
import { ManualDiscovery } from "../src/discovery/manual.js";

const TOPOLOGY_XML = `<ZoneGroupState>
  <ZoneGroups>
    <ZoneGroup Coordinator="RINCON_AAA" ID="RINCON_AAA:1">
      <ZoneGroupMember UUID="RINCON_AAA" Location="http://192.168.1.100:1400/xml/device_description.xml" ZoneName="Living Room" Invisible="0"/>
    </ZoneGroup>
    <ZoneGroup Coordinator="RINCON_BBB" ID="RINCON_BBB:2">
      <ZoneGroupMember UUID="RINCON_BBB" Location="http://192.168.1.101:1400/xml/device_description.xml" ZoneName="Kitchen" Invisible="0"/>
      <ZoneGroupMember UUID="RINCON_CCC" Location="http://192.168.1.102:1400/xml/device_description.xml" ZoneName="Bedroom" Invisible="0"/>
    </ZoneGroup>
    <ZoneGroup Coordinator="RINCON_DDD" ID="RINCON_DDD:3">
      <ZoneGroupMember UUID="RINCON_DDD" Location="http://192.168.1.103:1400/xml/device_description.xml" ZoneName="Sub" Invisible="1"/>
    </ZoneGroup>
  </ZoneGroups>
</ZoneGroupState>`;

function makeFetchFn(responseXml: string): typeof fetch {
	return vi.fn().mockResolvedValue(
		new Response(
			`<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <u:GetZoneGroupStateResponse xmlns:u="urn:schemas-upnp-org:service:ZoneGroupTopology:1">
      <ZoneGroupState>${responseXml.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</ZoneGroupState>
    </u:GetZoneGroupStateResponse>
  </s:Body>
</s:Envelope>`,
			{ status: 200, headers: { "Content-Type": "text/xml" } },
		),
	);
}

describe("ManualDiscovery", () => {
	it("yields one device per visible unique member", async () => {
		const fetchFn = makeFetchFn(TOPOLOGY_XML);
		const discovery = new ManualDiscovery("192.168.1.100", { fetchFn });
		const devices: unknown[] = [];
		for await (const d of discovery.discover()) {
			devices.push(d);
		}
		// 3 visible + 1 invisible (Invisible="1") -> 3
		expect(devices).toHaveLength(3);
	});

	it("yields correct IP and port for each device", async () => {
		const fetchFn = makeFetchFn(TOPOLOGY_XML);
		const discovery = new ManualDiscovery("192.168.1.100", { fetchFn });
		const devices: Array<{ ip: string; port: number; location: string }> = [];
		for await (const d of discovery.discover()) {
			devices.push(d);
		}
		const ips = devices.map((d) => d.ip).sort();
		expect(ips).toEqual(
			["192.168.1.100", "192.168.1.101", "192.168.1.102"].sort(),
		);
		expect(devices.every((d) => d.port === 1400)).toBe(true);
	});

	it("does not yield invisible members", async () => {
		const fetchFn = makeFetchFn(TOPOLOGY_XML);
		const discovery = new ManualDiscovery("192.168.1.100", { fetchFn });
		const ips: string[] = [];
		for await (const d of discovery.discover()) {
			ips.push(d.ip);
		}
		expect(ips).not.toContain("192.168.1.103");
	});

	it("does not yield duplicate members", async () => {
		// Same UUID appearing in multiple groups
		const dupXml = `<ZoneGroupState><ZoneGroups>
      <ZoneGroup Coordinator="RINCON_AAA" ID="RINCON_AAA:1">
        <ZoneGroupMember UUID="RINCON_AAA" Location="http://192.168.1.100:1400/xml/device_description.xml" ZoneName="LR" Invisible="0"/>
      </ZoneGroup>
      <ZoneGroup Coordinator="RINCON_AAA" ID="RINCON_AAA:1">
        <ZoneGroupMember UUID="RINCON_AAA" Location="http://192.168.1.100:1400/xml/device_description.xml" ZoneName="LR" Invisible="0"/>
      </ZoneGroup>
    </ZoneGroups></ZoneGroupState>`;
		const fetchFn = makeFetchFn(dupXml);
		const discovery = new ManualDiscovery("192.168.1.100", { fetchFn });
		const devices: unknown[] = [];
		for await (const d of discovery.discover()) {
			devices.push(d);
		}
		expect(devices).toHaveLength(1);
	});

	it("dispose is a no-op", () => {
		const discovery = new ManualDiscovery("192.168.1.100");
		expect(() => discovery.dispose()).not.toThrow();
	});
});
