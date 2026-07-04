import { SoapFaultError } from "./core/errors.js";
import type { SoapClient } from "./core/soap-client.js";
import type {
	FavoriteItem,
	PlaybackState,
	PositionInfo,
	QueueItem,
	TrackInfo,
} from "./core/types.js";
import { AVTransportService } from "./services/av-transport.js";
import {
	ContentDirectoryService,
	FAVORITES_OBJECT_ID,
	QUEUE_OBJECT_ID,
} from "./services/content-directory.js";
import { GroupRenderingControlService } from "./services/group-rendering-control.js";
import { RenderingControlService } from "./services/rendering-control.js";

export type SonosDeviceInit = {
	soap: SoapClient;
	uuid: string;
	name: string;
	ip: string;
	model: string;
	coordinatorIp: string;
	coordinatorUuid: string;
	isCoordinator: boolean;
};

export class SonosDevice {
	private readonly soap: SoapClient;

	readonly uuid: string;
	readonly name: string;
	readonly ip: string;
	readonly model: string;
	isCoordinator: boolean;
	coordinatorIp: string;
	coordinatorUuid: string;

	constructor(init: SonosDeviceInit) {
		this.soap = init.soap;
		this.uuid = init.uuid;
		this.name = init.name;
		this.ip = init.ip;
		this.model = init.model;
		this.isCoordinator = init.isCoordinator;
		this.coordinatorIp = init.coordinatorIp;
		this.coordinatorUuid = init.coordinatorUuid;
	}

	// ── Direct service access ──────────────────────────────────────────────

	get avTransport(): AVTransportService {
		return new AVTransportService(this.soap, this.ip);
	}

	get renderingControl(): RenderingControlService {
		return new RenderingControlService(this.soap, this.ip);
	}

	get groupRenderingControl(): GroupRenderingControlService {
		return new GroupRenderingControlService(this.soap, this.coordinatorIp);
	}

	get contentDirectory(): ContentDirectoryService {
		return new ContentDirectoryService(this.soap, this.ip);
	}

	// ── Coordinator-aware transport (routes to group coordinator) ─────────

	private get coordinatorTransport(): AVTransportService {
		return new AVTransportService(this.soap, this.coordinatorIp);
	}

	private get coordinatorContentDir(): ContentDirectoryService {
		return new ContentDirectoryService(this.soap, this.coordinatorIp);
	}

	async play(): Promise<void> {
		await this.coordinatorTransport.play();
	}

	async pause(): Promise<void> {
		await this.coordinatorTransport.pause();
	}

	async stop(): Promise<void> {
		await this.coordinatorTransport.stop();
	}

	async togglePlayback(): Promise<void> {
		const state = await this.getPlaybackState();
		if (state === "PLAYING") {
			await this.pause();
		} else {
			await this.play();
		}
	}

	async next(): Promise<void> {
		await this.coordinatorTransport.next();
	}

	async previous(): Promise<void> {
		try {
			await this.coordinatorTransport.previous();
		} catch (err) {
			// Error 711 = "Illegal seek target" — seek to beginning instead
			if (err instanceof SoapFaultError && err.errorCode === 711) {
				await this.coordinatorTransport.seek("0:00:00", "REL_TIME");
			} else {
				throw err;
			}
		}
	}

	async seek(target: string): Promise<void> {
		await this.coordinatorTransport.seek(target, "REL_TIME");
	}

	async getPlaybackState(): Promise<PlaybackState> {
		const info = await this.coordinatorTransport.getTransportInfo();
		return info.state;
	}

	async getPositionInfo(): Promise<PositionInfo> {
		return this.coordinatorTransport.getPositionInfo();
	}

	async getCurrentTrack(): Promise<TrackInfo | null> {
		const pos = await this.coordinatorTransport.getPositionInfo();
		return pos.trackInfo ?? null;
	}

	async playUri(uri: string, metadata = ""): Promise<void> {
		await this.coordinatorTransport.setAVTransportURI(uri, metadata);
		await this.coordinatorTransport.play();
	}

	// ── Volume & mute (per-speaker) ────────────────────────────────────────

	async getVolume(): Promise<number> {
		return this.renderingControl.getVolume();
	}

	async setVolume(level: number): Promise<void> {
		return this.renderingControl.setVolume(level);
	}

	async getMute(): Promise<boolean> {
		return this.renderingControl.getMute();
	}

	async setMute(muted: boolean): Promise<void> {
		return this.renderingControl.setMute(muted);
	}

	async toggleMute(): Promise<void> {
		const muted = await this.getMute();
		await this.setMute(!muted);
	}

	// ── Group volume & mute (coordinator-routed via groupRenderingControl) ──

	async getGroupVolume(): Promise<number> {
		return this.groupRenderingControl.getGroupVolume();
	}

	async setGroupVolume(level: number): Promise<void> {
		return this.groupRenderingControl.setGroupVolume(level);
	}

	async getGroupMute(): Promise<boolean> {
		return this.groupRenderingControl.getGroupMute();
	}

	async setGroupMute(muted: boolean): Promise<void> {
		return this.groupRenderingControl.setGroupMute(muted);
	}

	async toggleGroupMute(): Promise<void> {
		const muted = await this.getGroupMute();
		await this.setGroupMute(!muted);
	}

	// ── Input sources ──────────────────────────────────────────────────────

	async switchToLineIn(sourceUuid?: string): Promise<void> {
		const uuid = sourceUuid ?? this.uuid;
		await this.coordinatorTransport.setAVTransportURI(
			`x-rincon-stream:${uuid}`,
		);
		await this.coordinatorTransport.play();
	}

	// ── Queue ──────────────────────────────────────────────────────────────

	async getQueue(start = 0, count = 100): Promise<QueueItem[]> {
		const result = await this.coordinatorContentDir.browse(
			QUEUE_OBJECT_ID,
			start,
			count,
		);
		return result.items.map((item, i) => ({
			title: item.title,
			artist: item.artist,
			album: item.album,
			...(item.albumArtUri !== undefined
				? { albumArtUri: item.albumArtUri }
				: {}),
			uri: item.uri,
			position: start + i + 1,
		}));
	}

	async clearQueue(): Promise<void> {
		await this.coordinatorTransport.removeAllTracksFromQueue();
	}

	async playQueuePosition(position: number): Promise<void> {
		// Ensure transport is set to the queue before seeking by track number
		await this.coordinatorTransport.setAVTransportURI(
			`x-rincon-queue:${this.coordinatorUuid}#0`,
		);
		await this.coordinatorTransport.seek(String(position), "TRACK_NR");
		await this.coordinatorTransport.play();
	}

	async removeQueueTrack(position: number): Promise<void> {
		// Sonos queue ObjectIDs are zero-based; position is 1-based
		await this.coordinatorTransport.removeTrackFromQueue(`Q:0/${position - 1}`);
	}

	// ── Favorites ──────────────────────────────────────────────────────────

	async getFavorites(): Promise<FavoriteItem[]> {
		const result = await this.coordinatorContentDir.browse(
			FAVORITES_OBJECT_ID,
			0,
			100,
		);
		return result.items.map((item) => ({
			title: item.title,
			uri: item.uri,
			metadata: item.resMd ?? "",
			...(item.albumArtUri !== undefined
				? { albumArtUri: item.albumArtUri }
				: {}),
		}));
	}

	async playFavorite(fav: FavoriteItem): Promise<void> {
		// Container favorites (Spotify playlists, service albums, etc.) cannot be
		// set directly as AVTransport URI — Sonos rejects them with UPnP 714.
		// Clear the queue, enqueue the container, then seek to the first new track.
		if (fav.uri.startsWith("x-rincon-cpcontainer:")) {
			await this.coordinatorTransport.removeAllTracksFromQueue();
			const result = await this.coordinatorTransport.addURIToQueue(
				fav.uri,
				fav.metadata,
			);
			const trackNr =
				result.firstTrackNumberEnqueued > 0
					? result.firstTrackNumberEnqueued
					: 1;
			await this.coordinatorTransport.seek(String(trackNr), "TRACK_NR");
			await this.coordinatorTransport.play();
		} else {
			await this.playUri(fav.uri, fav.metadata);
		}
	}

	// ── Group operations ───────────────────────────────────────────────────

	async joinGroup(coordinator: SonosDevice): Promise<void> {
		await this.avTransport.setAVTransportURI(`x-rincon:${coordinator.uuid}`);
	}

	async leaveGroup(): Promise<void> {
		await this.avTransport.becomeCoordinatorOfStandaloneGroup();
	}

	toString(): string {
		return `SonosDevice(${this.name} @ ${this.ip})`;
	}
}
