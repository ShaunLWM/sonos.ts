import { assert, describe, expect, it, vi } from "vitest";
import { SoapFaultError } from "../src/core/errors.js";
import type { SoapClient } from "../src/core/soap-client.js";
import { SonosDevice } from "../src/device.js";
import { SonosManager } from "../src/manager.js";

const DEVICE_IP = "192.168.1.100";
const COORDINATOR_IP = "192.168.1.200";

function makeSoapMock(result: unknown = {}): SoapClient {
	return {
		execute: vi.fn().mockResolvedValue(result),
	} as unknown as SoapClient;
}

function makeDevice(
	overrides?: Partial<ConstructorParameters<typeof SonosDevice>[0]>,
): SonosDevice {
	return new SonosDevice({
		soap: makeSoapMock(),
		uuid: "RINCON_AAA",
		name: "Living Room",
		ip: DEVICE_IP,
		model: "",
		coordinatorIp: COORDINATOR_IP,
		isCoordinator: false,
		...overrides,
	});
}

// ── SonosDevice ────────────────────────────────────────────────────────────

describe("SonosDevice", () => {
	it("routes play to coordinator IP", async () => {
		const soap = makeSoapMock();
		const device = makeDevice({ soap, coordinatorIp: COORDINATOR_IP });
		await device.play();
		const { execute } = soap as unknown as {
			execute: ReturnType<typeof vi.fn>;
		};
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({ host: COORDINATOR_IP, action: "Play" }),
		);
	});

	it("routes pause to coordinator IP", async () => {
		const soap = makeSoapMock();
		const device = makeDevice({ soap, coordinatorIp: COORDINATOR_IP });
		await device.pause();
		const { execute } = soap as unknown as {
			execute: ReturnType<typeof vi.fn>;
		};
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({ host: COORDINATOR_IP, action: "Pause" }),
		);
	});

	it("routes volume to own IP", async () => {
		const soap = {
			execute: vi.fn().mockResolvedValue({ CurrentVolume: "50" }),
		} as unknown as SoapClient;
		const device = makeDevice({
			soap,
			ip: DEVICE_IP,
			coordinatorIp: COORDINATOR_IP,
		});
		await device.getVolume();
		const { execute } = soap as unknown as {
			execute: ReturnType<typeof vi.fn>;
		};
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({ host: DEVICE_IP, action: "GetVolume" }),
		);
	});

	it("togglePlayback pauses when playing", async () => {
		const execute = vi
			.fn()
			.mockResolvedValueOnce({
				CurrentTransportState: "PLAYING",
				CurrentTransportStatus: "OK",
				CurrentSpeed: "1",
			})
			.mockResolvedValue({});
		const soap = { execute } as unknown as SoapClient;
		const device = makeDevice({ soap });
		await device.togglePlayback();
		expect(execute).toHaveBeenLastCalledWith(
			expect.objectContaining({ action: "Pause" }),
		);
	});

	it("togglePlayback plays when stopped", async () => {
		const execute = vi
			.fn()
			.mockResolvedValueOnce({
				CurrentTransportState: "STOPPED",
				CurrentTransportStatus: "OK",
				CurrentSpeed: "1",
			})
			.mockResolvedValue({});
		const soap = { execute } as unknown as SoapClient;
		const device = makeDevice({ soap });
		await device.togglePlayback();
		expect(execute).toHaveBeenLastCalledWith(
			expect.objectContaining({ action: "Play" }),
		);
	});

	it("previous falls back to seek on error 711", async () => {
		const execute = vi
			.fn()
			.mockRejectedValueOnce(new SoapFaultError(711, "Illegal seek target"))
			.mockResolvedValue({});
		const soap = { execute } as unknown as SoapClient;
		const device = makeDevice({ soap });
		await device.previous();
		expect(execute).toHaveBeenLastCalledWith(
			expect.objectContaining({
				action: "Seek",
				args: expect.objectContaining({ Target: "0:00:00" }),
			}),
		);
	});

	it("previous re-throws non-711 errors", async () => {
		const soap = {
			execute: vi
				.fn()
				.mockRejectedValue(new SoapFaultError(701, "Transition not available")),
		} as unknown as SoapClient;
		const device = makeDevice({ soap });
		await expect(device.previous()).rejects.toBeInstanceOf(SoapFaultError);
	});

	it("joinGroup sets SetAVTransportURI with x-rincon scheme", async () => {
		const soap = makeSoapMock();
		const device = makeDevice({ soap, ip: DEVICE_IP });
		const coordinator = makeDevice({ uuid: "RINCON_BBB", ip: COORDINATOR_IP });
		await device.joinGroup(coordinator);
		const { execute } = soap as unknown as {
			execute: ReturnType<typeof vi.fn>;
		};
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				host: DEVICE_IP,
				action: "SetAVTransportURI",
				args: expect.objectContaining({ CurrentURI: "x-rincon:RINCON_BBB" }),
			}),
		);
	});

	it("leaveGroup calls BecomeCoordinatorOfStandaloneGroup", async () => {
		const soap = makeSoapMock();
		const device = makeDevice({ soap });
		await device.leaveGroup();
		const { execute } = soap as unknown as {
			execute: ReturnType<typeof vi.fn>;
		};
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({ action: "BecomeCoordinatorOfStandaloneGroup" }),
		);
	});

	it("toggleMute inverts mute state", async () => {
		const execute = vi
			.fn()
			.mockResolvedValueOnce({ CurrentMute: "0" })
			.mockResolvedValue({});
		const soap = { execute } as unknown as SoapClient;
		const device = makeDevice({ soap });
		await device.toggleMute();
		expect(execute).toHaveBeenLastCalledWith(
			expect.objectContaining({
				action: "SetMute",
				args: expect.objectContaining({ DesiredMute: 1 }),
			}),
		);
	});
});

// ── SonosManager ───────────────────────────────────────────────────────────

const TOPOLOGY_SOAP_RESPONSE = `<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <u:GetZoneGroupStateResponse xmlns:u="urn:schemas-upnp-org:service:ZoneGroupTopology:1">
      <ZoneGroupState>&lt;ZoneGroupState&gt;&lt;ZoneGroups&gt;&lt;ZoneGroup Coordinator=&quot;RINCON_AAA&quot; ID=&quot;RINCON_AAA:1&quot;&gt;&lt;ZoneGroupMember UUID=&quot;RINCON_AAA&quot; Location=&quot;http://192.168.1.100:1400/xml/device_description.xml&quot; ZoneName=&quot;Living Room&quot; Invisible=&quot;0&quot;/&gt;&lt;/ZoneGroup&gt;&lt;ZoneGroup Coordinator=&quot;RINCON_BBB&quot; ID=&quot;RINCON_BBB:2&quot;&gt;&lt;ZoneGroupMember UUID=&quot;RINCON_BBB&quot; Location=&quot;http://192.168.1.101:1400/xml/device_description.xml&quot; ZoneName=&quot;Kitchen&quot; Invisible=&quot;0&quot;/&gt;&lt;ZoneGroupMember UUID=&quot;RINCON_CCC&quot; Location=&quot;http://192.168.1.102:1400/xml/device_description.xml&quot; ZoneName=&quot;Bedroom&quot; Invisible=&quot;0&quot;/&gt;&lt;/ZoneGroup&gt;&lt;/ZoneGroups&gt;&lt;/ZoneGroupState&gt;</ZoneGroupState>
    </u:GetZoneGroupStateResponse>
  </s:Body>
</s:Envelope>`;

describe("SonosManager", () => {
	function makeManager() {
		const fetchFn = vi.fn().mockResolvedValue(
			new Response(TOPOLOGY_SOAP_RESPONSE, {
				status: 200,
				headers: { "Content-Type": "text/xml" },
			}),
		);
		const manager = new SonosManager({ fetchFn });
		return { manager, fetchFn };
	}

	it("connectToDevice loads topology and returns devices", async () => {
		const { manager } = makeManager();
		const devices = await manager.connectToDevice("192.168.1.100");
		expect(devices).toHaveLength(3);
		const names = devices.map((d) => d.name).sort();
		expect(names).toEqual(["Bedroom", "Kitchen", "Living Room"].sort());
	});

	it("getDeviceByName finds exact match case-insensitively", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		const device = manager.getDeviceByName("kitchen");
		expect(device?.name).toBe("Kitchen");
	});

	it("findDevice falls back to substring match", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		const result = manager.findDevice("living");
		assert(result.kind === "found");
		expect(result.device.name).toBe("Living Room");
	});

	it("findDevice returns ambiguous for multi-match query", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		// "o" matches Kitchen, Bedroom, and Living Room
		const result = manager.findDevice("o");
		assert(result.kind === "ambiguous");
		expect(result.matches.length).toBeGreaterThan(1);
	});

	it("findDevice returns not_found for no match", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		const result = manager.findDevice("zzznomatch");
		expect(result.kind).toBe("not_found");
	});

	it("getGroups returns coordinator-aware group structure", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		const groups = manager.getGroups();
		expect(groups).toHaveLength(2);
		const kitchenGroup = groups.find((g) => g.coordinator.name === "Kitchen");
		assert(kitchenGroup !== undefined);
		expect(kitchenGroup.members).toHaveLength(2);
	});

	it("sets coordinator IP correctly for grouped devices", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		const bedroom = manager.getDeviceByName("Bedroom");
		assert(bedroom !== undefined);
		// Bedroom is in Kitchen's group, coordinator is Kitchen (RINCON_BBB at 192.168.1.101)
		expect(bedroom.coordinatorIp).toBe("192.168.1.101");
		expect(bedroom.isCoordinator).toBe(false);
	});

	it("sets isCoordinator=true for group coordinator", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		const kitchen = manager.getDeviceByName("Kitchen");
		assert(kitchen !== undefined);
		expect(kitchen.isCoordinator).toBe(true);
	});

	it("dispose clears devices", async () => {
		const { manager } = makeManager();
		await manager.connectToDevice("192.168.1.100");
		manager.dispose();
		expect(manager.getDevices()).toHaveLength(0);
	});

	it("discover throws when no discovery adapter provided", async () => {
		const manager = new SonosManager();
		await expect(manager.discover()).rejects.toThrow("No discovery adapter");
	});
});
