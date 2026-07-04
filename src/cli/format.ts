import type { FavoriteItem, QueueItem, TrackInfo } from "../core/types.js";
import { albumArtUrl } from "../core/utils.js";
import type { SonosDevice } from "../device.js";
import type { SonosGroup } from "../manager.js";
import type { Format } from "./shared.js";

export function printJson(data: unknown): void {
	console.log(JSON.stringify(data, null, 2));
}

export function printDeviceList(devices: SonosDevice[], format: Format): void {
	if (format === "json") {
		printJson(
			devices.map((d) => ({
				name: d.name,
				ip: d.ip,
				uuid: d.uuid,
				isCoordinator: d.isCoordinator,
				coordinatorIp: d.coordinatorIp,
			})),
		);
		return;
	}
	if (format === "tsv") {
		for (const d of devices) {
			console.log(
				[d.name, d.ip, d.uuid, d.isCoordinator ? "coordinator" : "member"].join(
					"\t",
				),
			);
		}
		return;
	}
	if (devices.length === 0) {
		console.log("No Sonos devices found.");
		return;
	}
	console.log(`\nFound ${devices.length} device(s):\n`);
	for (const d of devices) {
		const role = d.isCoordinator
			? "(coordinator)"
			: `(follows ${d.coordinatorIp})`;
		console.log(`  ${d.name.padEnd(20)} ${d.ip.padEnd(16)} ${role}`);
	}
	console.log();
}

export function printGroupList(groups: SonosGroup[], format: Format): void {
	if (format === "json") {
		printJson(
			groups.map((g) => ({
				name: g.name,
				coordinator: { name: g.coordinator.name, ip: g.coordinator.ip },
				members: g.members.map((m) => ({ name: m.name, ip: m.ip })),
			})),
		);
		return;
	}
	if (format === "tsv") {
		for (const g of groups) {
			for (const m of g.members) {
				const role = m.uuid === g.coordinator.uuid ? "coordinator" : "member";
				console.log([g.name, role, m.name, m.ip].join("\t"));
			}
		}
		return;
	}
	if (groups.length === 0) {
		console.log("No groups found.");
		return;
	}
	console.log();
	for (const g of groups) {
		console.log(`  Group: ${g.name}`);
		for (const m of g.members) {
			const isCoord = m.uuid === g.coordinator.uuid;
			console.log(`    ${isCoord ? "★" : "·"} ${m.name} (${m.ip})`);
		}
	}
	console.log();
}

export function printStatus(
	device: SonosDevice,
	state: string,
	track: TrackInfo | null,
	volume: number,
	muted: boolean,
	format: Format,
): void {
	const artUrl = albumArtUrl(device.ip, track?.albumArtUri);

	if (format === "json") {
		printJson({
			room: device.name,
			ip: device.ip,
			state,
			volume,
			muted,
			track,
			albumArtUrl: artUrl,
		});
		return;
	}
	if (format === "tsv") {
		console.log(`room\t${device.name}`);
		console.log(`ip\t${device.ip}`);
		console.log(`state\t${state}`);
		console.log(`volume\t${volume}`);
		console.log(`muted\t${muted}`);
		if (track) {
			console.log(`title\t${track.title}`);
			console.log(`artist\t${track.artist}`);
			if (track.album) console.log(`album\t${track.album}`);
			if (artUrl) console.log(`album_art\t${artUrl}`);
			console.log(`position\t${track.position}`);
			console.log(`duration\t${track.duration}`);
		}
		return;
	}
	console.log(`\n  Room:   ${device.name} (${device.ip})`);
	console.log(`  State:  ${state}`);
	console.log(`  Volume: ${volume}${muted ? " (muted)" : ""}`);
	if (track) {
		console.log(`  Track:  ${track.title}`);
		console.log(`  Artist: ${track.artist}`);
		if (track.album) console.log(`  Album:  ${track.album}`);
		if (artUrl) console.log(`  Art:    ${artUrl}`);
		console.log(`  Time:   ${track.position} / ${track.duration}`);
	}
	console.log();
}

export function printQueue(items: QueueItem[], format: Format): void {
	if (format === "json") {
		printJson(items);
		return;
	}
	if (format === "tsv") {
		for (const item of items) {
			console.log(
				[item.position, item.title, item.artist, item.album].join("\t"),
			);
		}
		return;
	}
	if (items.length === 0) {
		console.log("Queue is empty.");
		return;
	}
	console.log(`\n  ${items.length} track(s) in queue:\n`);
	for (const item of items) {
		const num = String(item.position).padStart(3);
		console.log(`  ${num}. ${item.title} — ${item.artist}`);
	}
	console.log();
}

export function printFavorites(items: FavoriteItem[], format: Format): void {
	if (format === "json") {
		printJson(items);
		return;
	}
	if (format === "tsv") {
		for (const [i, item] of items.entries()) {
			console.log([i + 1, item.title, item.uri].join("\t"));
		}
		return;
	}
	if (items.length === 0) {
		console.log("No favorites found.");
		return;
	}
	console.log(`\n  ${items.length} favorite(s):\n`);
	for (const [i, item] of items.entries()) {
		const num = String(i + 1).padStart(3);
		console.log(`  ${num}. ${item.title}`);
	}
	console.log();
}
