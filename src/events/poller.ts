import type {
	PositionInfo,
	TrackInfo,
	TransportState,
	Unsubscribe,
} from "../core/types.js";
import type { SonosDevice } from "../device.js";

export type StatePollerOptions = {
	interval?: number; // Active polling interval ms (default 2000)
	idleInterval?: number; // Idle polling interval ms (default 5000)
	trackPosition?: boolean; // Include position info in polls (default true)
};

type Listener<T> = (value: T) => void;

function changed<T extends Record<string, unknown>>(
	a: T | null,
	b: T,
	keys: (keyof T & string)[],
): boolean {
	if (a === null) return true;
	return keys.some(
		(k) =>
			(a as Record<string, unknown>)[k] !== (b as Record<string, unknown>)[k],
	);
}

export class StatePoller {
	private readonly device: SonosDevice;
	private readonly interval: number;
	private readonly idleInterval: number;
	private readonly trackPosition: boolean;

	private timerId: ReturnType<typeof setTimeout> | null = null;
	private running = false;

	private prevTransport: TransportState | null = null;
	private prevVolume: number | null = null;
	private prevTrackUri: string | null = null;
	private prevPosition: PositionInfo | null = null;

	private readonly transportListeners = new Set<Listener<TransportState>>();
	private readonly volumeListeners = new Set<Listener<number>>();
	private readonly trackListeners = new Set<Listener<TrackInfo>>();
	private readonly positionListeners = new Set<Listener<PositionInfo>>();
	private readonly errorListeners = new Set<Listener<Error>>();

	constructor(device: SonosDevice, options: StatePollerOptions = {}) {
		this.device = device;
		this.interval = options.interval ?? 2_000;
		this.idleInterval = options.idleInterval ?? 5_000;
		this.trackPosition = options.trackPosition ?? true;
	}

	start(): void {
		if (this.running) return;
		this.running = true;
		void this._scheduleNext(0);
	}

	stop(): void {
		this.running = false;
		if (this.timerId !== null) {
			clearTimeout(this.timerId);
			this.timerId = null;
		}
	}

	/** Note: `speed` in the emitted `TransportState` is always `1` — the poller
	 *  uses `getPlaybackState()` which returns only the state string. */
	onTransportChange(cb: Listener<TransportState>): Unsubscribe {
		this.transportListeners.add(cb);
		return () => this.transportListeners.delete(cb);
	}

	onVolumeChange(cb: Listener<number>): Unsubscribe {
		this.volumeListeners.add(cb);
		return () => this.volumeListeners.delete(cb);
	}

	onTrackChange(cb: Listener<TrackInfo>): Unsubscribe {
		this.trackListeners.add(cb);
		return () => this.trackListeners.delete(cb);
	}

	onPositionChange(cb: Listener<PositionInfo>): Unsubscribe {
		this.positionListeners.add(cb);
		return () => this.positionListeners.delete(cb);
	}

	onError(cb: Listener<Error>): Unsubscribe {
		this.errorListeners.add(cb);
		return () => this.errorListeners.delete(cb);
	}

	private _scheduleNext(delay: number): void {
		this.timerId = setTimeout(() => {
			void this._poll();
		}, delay);
	}

	private async _poll(): Promise<void> {
		if (!this.running) return;

		let nextDelay = this.idleInterval;

		try {
			const [transport, volume, positionInfo] = await Promise.all([
				this.device
					.getPlaybackState()
					.then((state): TransportState => ({ state, speed: 1 })),
				this.device.getVolume(),
				this.trackPosition
					? this.device.getPositionInfo()
					: Promise.resolve(null),
			]);

			// Transport state change
			if (changed(this.prevTransport, transport, ["state", "speed"])) {
				this.prevTransport = transport;
				for (const cb of this.transportListeners) cb(transport);
			}

			// Volume change
			if (this.prevVolume !== volume) {
				this.prevVolume = volume;
				for (const cb of this.volumeListeners) cb(volume);
			}

			// Track + position changes
			if (positionInfo) {
				const trackInfo = positionInfo.trackInfo;

				if (trackInfo && positionInfo.uri !== this.prevTrackUri) {
					this.prevTrackUri = positionInfo.uri;
					for (const cb of this.trackListeners) cb(trackInfo);
				}

				if (
					changed(this.prevPosition, positionInfo, ["relativeTime", "track"])
				) {
					this.prevPosition = positionInfo;
					for (const cb of this.positionListeners) cb(positionInfo);
				}
			}

			// Use shorter interval when actively playing
			if (transport.state === "PLAYING") {
				nextDelay = this.interval;
			}
		} catch (err) {
			const error = err instanceof Error ? err : new Error(String(err));
			for (const cb of this.errorListeners) cb(error);
		}

		if (this.running) {
			this._scheduleNext(nextDelay);
		}
	}
}
