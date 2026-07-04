// ── Core ────────────────────────────────────────────────────────────────────

export {
	DeviceUnreachableError,
	DiscoveryError,
	SoapFaultError,
	SonosError,
	TimeoutError,
} from "./core/errors.js";
export type {
	SoapClientOptions,
	SoapExecuteParams,
} from "./core/soap-client.js";
export { SoapClient } from "./core/soap-client.js";
export type {
	BrowseResult,
	DIDLItem,
	FavoriteItem,
	PlaybackState,
	PositionInfo,
	QueueItem,
	SeekUnit,
	TrackInfo,
	TransportState,
	Unsubscribe,
	ZoneGroup,
	ZoneGroupMember,
} from "./core/types.js";
export type { SonosDeviceInit } from "./device.js";
// ── Device & Manager ─────────────────────────────────────────────────────────
export { SonosDevice } from "./device.js";
export type { ManualDiscoveryOptions } from "./discovery/manual.js";
export { ManualDiscovery } from "./discovery/manual.js";
export { SsdpDiscovery } from "./discovery/ssdp.js";
// ── Discovery ────────────────────────────────────────────────────────────────
export type { DiscoveredDevice, DiscoveryAdapter } from "./discovery/types.js";
export type { StatePollerOptions } from "./events/poller.js";
// ── Events ───────────────────────────────────────────────────────────────────
export { StatePoller } from "./events/poller.js";
export type {
	FindDeviceResult,
	SonosGroup,
	SonosManagerOptions,
} from "./manager.js";
export { SonosManager } from "./manager.js";
export type { AddURIToQueueResult } from "./services/av-transport.js";
// ── Services ─────────────────────────────────────────────────────────────────
export { AVTransportService } from "./services/av-transport.js";
export {
	ContentDirectoryService,
	FAVORITES_OBJECT_ID,
	QUEUE_OBJECT_ID,
} from "./services/content-directory.js";
export { DevicePropertiesService } from "./services/device-properties.js";
export { GroupRenderingControlService } from "./services/group-rendering-control.js";
export type { Channel } from "./services/rendering-control.js";
export { RenderingControlService } from "./services/rendering-control.js";
export { ZoneGroupTopologyService } from "./services/zone-group-topology.js";
