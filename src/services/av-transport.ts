import type { SoapClient } from "../core/soap-client.js";
import type { PositionInfo, SeekUnit, TransportState } from "../core/types.js";
import { parseDIDL } from "../core/xml.js";

const URN = "urn:schemas-upnp-org:service:AVTransport:1";
const PATH = "/MediaRenderer/AVTransport/Control";

type RawPositionInfo = {
	Track: string;
	TrackDuration: string;
	TrackMetaData: string;
	TrackURI: string;
	RelTime: string;
	AbsTime: string;
	RelCount: string;
	AbsCount: string;
};

type RawTransportInfo = {
	CurrentTransportState: string;
	CurrentTransportStatus: string;
	CurrentSpeed: string;
};

export type AddURIToQueueResult = {
	firstTrackNumberEnqueued: number;
	numTracksAdded: number;
	newQueueLength: number;
};

export class AVTransportService {
	constructor(
		private readonly soap: SoapClient,
		private readonly host: string,
	) {}

	async play(speed = 1): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "Play",
			args: { InstanceID: 0, Speed: String(speed) },
		});
	}

	async pause(): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "Pause",
			args: { InstanceID: 0 },
		});
	}

	async stop(): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "Stop",
			args: { InstanceID: 0 },
		});
	}

	async next(): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "Next",
			args: { InstanceID: 0 },
		});
	}

	async previous(): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "Previous",
			args: { InstanceID: 0 },
		});
	}

	async seek(target: string, unit: SeekUnit = "REL_TIME"): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "Seek",
			args: { InstanceID: 0, Target: target, Unit: unit },
		});
	}

	async getPositionInfo(): Promise<PositionInfo> {
		const raw = await this.soap.execute<RawPositionInfo>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetPositionInfo",
			args: { InstanceID: 0 },
		});

		const metaItems = parseDIDL(raw.TrackMetaData);
		const meta = metaItems[0];

		return {
			track: Number(raw.Track),
			trackDuration: raw.TrackDuration,
			trackMetaData: raw.TrackMetaData,
			relativeTime: raw.RelTime,
			uri: raw.TrackURI,
			...(meta && {
				trackInfo: {
					title: meta.title,
					artist: meta.artist,
					album: meta.album,
					...(meta.albumArtUri !== undefined
						? { albumArtUri: meta.albumArtUri }
						: {}),
					duration: raw.TrackDuration,
					position: raw.RelTime,
					uri: raw.TrackURI,
					queuePosition: Number(raw.Track),
				},
			}),
		};
	}

	async getTransportInfo(): Promise<TransportState> {
		const raw = await this.soap.execute<RawTransportInfo>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "GetTransportInfo",
			args: { InstanceID: 0 },
		});

		const stateMap: Record<string, TransportState["state"]> = {
			PLAYING: "PLAYING",
			PAUSED_PLAYBACK: "PAUSED_PLAYBACK",
			STOPPED: "STOPPED",
			TRANSITIONING: "TRANSITIONING",
		};

		return {
			state: stateMap[raw.CurrentTransportState] ?? "STOPPED",
			speed: Number(raw.CurrentSpeed) || 1,
		};
	}

	async setAVTransportURI(uri: string, metadata = ""): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "SetAVTransportURI",
			args: { CurrentURI: uri, CurrentURIMetaData: metadata, InstanceID: 0 },
		});
	}

	async addURIToQueue(
		uri: string,
		metadata = "",
		position = 0,
		enqueueAsNext = false,
	): Promise<AddURIToQueueResult> {
		const raw = await this.soap.execute<{
			FirstTrackNumberEnqueued: string;
			NumTracksAdded: string;
			NewQueueLength: string;
		}>({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "AddURIToQueue",
			args: {
				DesiredFirstTrackNumberEnqueued: position,
				EnqueueAsNext: enqueueAsNext ? 1 : 0,
				EnqueuedURI: uri,
				EnqueuedURIMetaData: metadata,
				InstanceID: 0,
			},
		});

		return {
			firstTrackNumberEnqueued: Number(raw.FirstTrackNumberEnqueued),
			numTracksAdded: Number(raw.NumTracksAdded),
			newQueueLength: Number(raw.NewQueueLength),
		};
	}

	async removeAllTracksFromQueue(): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "RemoveAllTracksFromQueue",
			args: { InstanceID: 0 },
		});
	}

	async removeTrackFromQueue(objectId: string): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "RemoveTrackFromQueue",
			args: { InstanceID: 0, ObjectID: objectId, UpdateID: 0 },
		});
	}

	async becomeCoordinatorOfStandaloneGroup(): Promise<void> {
		await this.soap.execute({
			host: this.host,
			path: PATH,
			serviceUrn: URN,
			action: "BecomeCoordinatorOfStandaloneGroup",
			args: { InstanceID: 0 },
		});
	}
}
