import { describe, expect, it, vi } from "vitest";
import type { SoapClient } from "../src/core/soap-client.js";
import { AVTransportService } from "../src/services/av-transport.js";
import { ContentDirectoryService } from "../src/services/content-directory.js";
import { DevicePropertiesService } from "../src/services/device-properties.js";
import { GroupRenderingControlService } from "../src/services/group-rendering-control.js";
import { RenderingControlService } from "../src/services/rendering-control.js";
import { ZoneGroupTopologyService } from "../src/services/zone-group-topology.js";

const HOST = "192.168.1.100";

function makeSoap(result: unknown = {}): {
	mock: SoapClient;
	execute: ReturnType<typeof vi.fn>;
} {
	const execute = vi.fn().mockResolvedValue(result);
	return { mock: { execute } as unknown as SoapClient, execute };
}

// ── AVTransportService ─────────────────────────────────────────────────────

describe("AVTransportService", () => {
	it("play sends correct action and args", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(mock, HOST).play();
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "Play",
				args: expect.objectContaining({ InstanceID: 0, Speed: "1" }),
			}),
		);
	});

	it("play passes custom speed", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(mock, HOST).play(2);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ Speed: "2" }),
			}),
		);
	});

	it("pause sends correct action", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(mock, HOST).pause();
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({ action: "Pause" }),
		);
	});

	it("next sends correct action", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(mock, HOST).next();
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({ action: "Next" }),
		);
	});

	it("seek sends unit and target", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(mock, HOST).seek("0:01:30", "REL_TIME");
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "Seek",
				args: expect.objectContaining({ Target: "0:01:30", Unit: "REL_TIME" }),
			}),
		);
	});

	it("getTransportInfo maps state correctly", async () => {
		const { mock } = makeSoap({
			CurrentTransportState: "PLAYING",
			CurrentTransportStatus: "OK",
			CurrentSpeed: "1",
		});
		const state = await new AVTransportService(mock, HOST).getTransportInfo();
		expect(state.state).toBe("PLAYING");
		expect(state.speed).toBe(1);
	});

	it("getTransportInfo defaults to STOPPED for unknown state", async () => {
		const { mock } = makeSoap({
			CurrentTransportState: "UNKNOWN_STATE",
			CurrentTransportStatus: "OK",
			CurrentSpeed: "1",
		});
		const state = await new AVTransportService(mock, HOST).getTransportInfo();
		expect(state.state).toBe("STOPPED");
	});

	it("setAVTransportURI passes URI and metadata", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(mock, HOST).setAVTransportURI(
			"x-rincon:RINCON_AAA",
			"<metadata/>",
		);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "SetAVTransportURI",
				args: expect.objectContaining({
					CurrentURI: "x-rincon:RINCON_AAA",
					CurrentURIMetaData: "<metadata/>",
				}),
			}),
		);
	});

	it("addURIToQueue returns parsed result", async () => {
		const { mock } = makeSoap({
			FirstTrackNumberEnqueued: "3",
			NumTracksAdded: "1",
			NewQueueLength: "3",
		});
		const result = await new AVTransportService(mock, HOST).addURIToQueue(
			"x-file://song.mp3",
		);
		expect(result.firstTrackNumberEnqueued).toBe(3);
		expect(result.numTracksAdded).toBe(1);
		expect(result.newQueueLength).toBe(3);
	});

	it("removeTrackFromQueue sends objectId", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(mock, HOST).removeTrackFromQueue("Q:0/2");
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "RemoveTrackFromQueue",
				args: expect.objectContaining({ ObjectID: "Q:0/2" }),
			}),
		);
	});

	it("becomeCoordinatorOfStandaloneGroup sends correct action", async () => {
		const { mock, execute } = makeSoap();
		await new AVTransportService(
			mock,
			HOST,
		).becomeCoordinatorOfStandaloneGroup();
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({ action: "BecomeCoordinatorOfStandaloneGroup" }),
		);
	});
});

// ── RenderingControlService ────────────────────────────────────────────────

describe("RenderingControlService", () => {
	it("getVolume returns number", async () => {
		const { mock } = makeSoap({ CurrentVolume: "45" });
		const vol = await new RenderingControlService(mock, HOST).getVolume();
		expect(vol).toBe(45);
	});

	it("setVolume clamps to 0-100", async () => {
		const { mock, execute } = makeSoap();
		await new RenderingControlService(mock, HOST).setVolume(150);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ DesiredVolume: 100 }),
			}),
		);
		await new RenderingControlService(mock, HOST).setVolume(-5);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ DesiredVolume: 0 }),
			}),
		);
	});

	it("getMute returns true for muted", async () => {
		const { mock } = makeSoap({ CurrentMute: "1" });
		expect(await new RenderingControlService(mock, HOST).getMute()).toBe(true);
	});

	it("getMute returns false for unmuted", async () => {
		const { mock } = makeSoap({ CurrentMute: "0" });
		expect(await new RenderingControlService(mock, HOST).getMute()).toBe(false);
	});

	it("setMute sends 1 for true", async () => {
		const { mock, execute } = makeSoap();
		await new RenderingControlService(mock, HOST).setMute(true);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ DesiredMute: 1 }),
			}),
		);
	});

	it("setMute sends 0 for false", async () => {
		const { mock, execute } = makeSoap();
		await new RenderingControlService(mock, HOST).setMute(false);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ DesiredMute: 0 }),
			}),
		);
	});

	it("accepts LF/RF channel", async () => {
		const { mock, execute } = makeSoap({ CurrentVolume: "30" });
		await new RenderingControlService(mock, HOST).getVolume("LF");
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ Channel: "LF" }),
			}),
		);
	});
});

// ── GroupRenderingControlService ───────────────────────────────────────────

describe("GroupRenderingControlService", () => {
	it("getGroupVolume returns number", async () => {
		const { mock } = makeSoap({ CurrentVolume: "60" });
		expect(
			await new GroupRenderingControlService(mock, HOST).getGroupVolume(),
		).toBe(60);
	});

	it("setGroupVolume clamps", async () => {
		const { mock, execute } = makeSoap();
		await new GroupRenderingControlService(mock, HOST).setGroupVolume(200);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ DesiredVolume: 100 }),
			}),
		);
	});

	it("getGroupMute returns boolean", async () => {
		const { mock } = makeSoap({ CurrentMute: "1" });
		expect(
			await new GroupRenderingControlService(mock, HOST).getGroupMute(),
		).toBe(true);
	});

	it("setGroupMute sends correct value", async () => {
		const { mock, execute } = makeSoap();
		await new GroupRenderingControlService(mock, HOST).setGroupMute(false);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				args: expect.objectContaining({ DesiredMute: 0 }),
			}),
		);
	});
});

// ── ContentDirectoryService ────────────────────────────────────────────────

describe("ContentDirectoryService", () => {
	const sampleResult = `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"><item id="Q:0/1" parentID="Q:0" restricted="true"><dc:title>Test</dc:title><dc:creator>Artist</dc:creator><upnp:album>Album</upnp:album><upnp:class>object.item.audioItem.musicTrack</upnp:class><res>x-file://test.mp3</res></item></DIDL-Lite>`;

	it("browse returns parsed DIDL items", async () => {
		const { mock } = makeSoap({
			Result: sampleResult,
			NumberReturned: "1",
			TotalMatches: "1",
			UpdateID: "1",
		});
		const result = await new ContentDirectoryService(mock, HOST).browse("Q:0");
		expect(result.items).toHaveLength(1);
		expect(result.items[0]?.title).toBe("Test");
		expect(result.totalMatches).toBe(1);
	});

	it("browse sends correct objectId and pagination args", async () => {
		const { mock, execute } = makeSoap({
			Result:
				'<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"/>',
			NumberReturned: "0",
			TotalMatches: "0",
			UpdateID: "1",
		});
		await new ContentDirectoryService(mock, HOST).browse("FV:2", 10, 25);
		expect(execute).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "Browse",
				args: expect.objectContaining({
					ObjectID: "FV:2",
					StartingIndex: 10,
					RequestedCount: 25,
				}),
			}),
		);
	});
});

// ── ZoneGroupTopologyService ───────────────────────────────────────────────

describe("ZoneGroupTopologyService", () => {
	const sampleState = `<ZoneGroupState><ZoneGroups><ZoneGroup Coordinator="RINCON_AAA" ID="RINCON_AAA:1"><ZoneGroupMember UUID="RINCON_AAA" Location="http://192.168.1.100:1400/xml/device_description.xml" ZoneName="Living Room" Invisible="0"/></ZoneGroup></ZoneGroups></ZoneGroupState>`;

	it("getZoneGroupState returns parsed groups", async () => {
		const { mock } = makeSoap({ ZoneGroupState: sampleState });
		const groups = await new ZoneGroupTopologyService(
			mock,
			HOST,
		).getZoneGroupState();
		expect(groups).toHaveLength(1);
		expect(groups[0]?.coordinator.zoneName).toBe("Living Room");
		expect(groups[0]?.coordinator.ip).toBe("192.168.1.100");
	});
});

// ── DevicePropertiesService ────────────────────────────────────────────────

describe("DevicePropertiesService", () => {
	it("getHouseholdId returns the ID string", async () => {
		const { mock } = makeSoap({ CurrentHouseholdID: "Sonos_XYZABC123" });
		const id = await new DevicePropertiesService(mock, HOST).getHouseholdId();
		expect(id).toBe("Sonos_XYZABC123");
	});
});
