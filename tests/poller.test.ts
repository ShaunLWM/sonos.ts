import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaybackState, PositionInfo } from "../src/core/types.js";
import type { SonosDevice } from "../src/device.js";
import { StatePoller } from "../src/events/poller.js";

const EMPTY_POSITION: PositionInfo = {
	track: 1,
	trackDuration: "0:03:00",
	trackMetaData: "",
	relativeTime: "0:00:10",
	uri: "x-file://test.mp3",
};

function makeDevice(overrides?: {
	state?: PlaybackState;
	volume?: number;
	position?: Partial<PositionInfo>;
}): SonosDevice {
	return {
		getPlaybackState: vi.fn().mockResolvedValue(overrides?.state ?? "STOPPED"),
		getVolume: vi.fn().mockResolvedValue(overrides?.volume ?? 30),
		getPositionInfo: vi
			.fn()
			.mockResolvedValue({ ...EMPTY_POSITION, ...(overrides?.position ?? {}) }),
	} as unknown as SonosDevice;
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

async function tick(): Promise<void> {
	// Advance past the immediate 0ms schedule and let async work settle
	await vi.advanceTimersByTimeAsync(1);
}

describe("StatePoller", () => {
	it("fires transport callback on first poll", async () => {
		const device = makeDevice({ state: "PLAYING" });
		const poller = new StatePoller(device, { interval: 2000 });
		const cb = vi.fn();

		poller.onTransportChange(cb);
		poller.start();
		await tick();

		expect(cb).toHaveBeenCalledWith({ state: "PLAYING", speed: 1 });
	});

	it("fires volume callback on first poll", async () => {
		const device = makeDevice({ volume: 50 });
		const poller = new StatePoller(device, { interval: 2000 });
		const cb = vi.fn();

		poller.onVolumeChange(cb);
		poller.start();
		await tick();

		expect(cb).toHaveBeenCalledWith(50);
	});

	it("does not re-emit transport when state is unchanged", async () => {
		const device = makeDevice({ state: "PLAYING" });
		const poller = new StatePoller(device, { interval: 100 });
		const cb = vi.fn();

		poller.onTransportChange(cb);
		poller.start();

		await tick(); // first poll → emits
		await vi.advanceTimersByTimeAsync(100); // second poll → same state, no emit

		expect(cb).toHaveBeenCalledTimes(1);
		poller.stop();
	});

	it("emits volume when it changes between polls", async () => {
		let volume = 30;
		const device = {
			getPlaybackState: vi.fn().mockResolvedValue("STOPPED" as PlaybackState),
			getVolume: vi.fn().mockImplementation(() => Promise.resolve(volume)),
			getPositionInfo: vi.fn().mockResolvedValue(EMPTY_POSITION),
		} as unknown as SonosDevice;

		const cb = vi.fn();
		const poller = new StatePoller(device, {
			interval: 100,
			idleInterval: 100,
		});
		poller.onVolumeChange(cb);
		poller.start();

		await tick();
		expect(cb).toHaveBeenCalledTimes(1);
		expect(cb).toHaveBeenLastCalledWith(30);

		volume = 75;
		await vi.advanceTimersByTimeAsync(100);
		expect(cb).toHaveBeenCalledTimes(2);
		expect(cb).toHaveBeenLastCalledWith(75);

		poller.stop();
	});

	it("unsubscribe stops future emissions", async () => {
		const device = makeDevice({ state: "PLAYING" });
		const poller = new StatePoller(device, { interval: 100 });
		const cb = vi.fn();

		const unsub = poller.onTransportChange(cb);
		poller.start();
		await tick();
		expect(cb).toHaveBeenCalledTimes(1);

		unsub();

		// Change the mock to return a different state so it would emit
		vi.mocked(device.getPlaybackState).mockResolvedValue("PAUSED_PLAYBACK");
		await vi.advanceTimersByTimeAsync(100);
		// Still 1 — unsubscribed
		expect(cb).toHaveBeenCalledTimes(1);

		poller.stop();
	});

	it("stop halts polling", async () => {
		const device = makeDevice();
		const poller = new StatePoller(device, {
			interval: 100,
			idleInterval: 100,
		});
		const volumeSpy = vi.mocked(device.getVolume);

		poller.start();
		await tick();
		const callsBefore = volumeSpy.mock.calls.length;

		poller.stop();
		await vi.advanceTimersByTimeAsync(300);
		expect(volumeSpy.mock.calls.length).toBe(callsBefore);
	});

	it("start is idempotent — double start does not double poll", async () => {
		const device = makeDevice();
		const poller = new StatePoller(device, { interval: 100 });
		const volumeSpy = vi.mocked(device.getVolume);

		poller.start();
		poller.start();
		await tick();
		// Only one poll should have fired
		expect(volumeSpy).toHaveBeenCalledTimes(1);
		poller.stop();
	});

	it("does not rethrow device errors", async () => {
		const device = {
			getPlaybackState: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
			getVolume: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
			getPositionInfo: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
		} as unknown as SonosDevice;

		const poller = new StatePoller(device, { interval: 100 });
		poller.start();
		await expect(tick()).resolves.not.toThrow();
		poller.stop();
	});

	it("emits to onError when device throws", async () => {
		const device = {
			getPlaybackState: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
			getVolume: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
			getPositionInfo: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
		} as unknown as SonosDevice;

		const poller = new StatePoller(device, { interval: 100 });
		const errCb = vi.fn();
		poller.onError(errCb);
		poller.start();
		await tick();
		expect(errCb).toHaveBeenCalledWith(expect.any(Error));
		poller.stop();
	});

	it("uses idle interval when not playing", async () => {
		const device = makeDevice({ state: "STOPPED" });
		const volumeSpy = vi.mocked(device.getVolume);
		const poller = new StatePoller(device, {
			interval: 100,
			idleInterval: 1000,
		});

		poller.start();
		await tick(); // first poll
		expect(volumeSpy).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(500); // not enough for idle interval
		expect(volumeSpy).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(600); // now past idle interval
		expect(volumeSpy).toHaveBeenCalledTimes(2);

		poller.stop();
	});
});
