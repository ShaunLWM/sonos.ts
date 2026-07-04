import { SonosManager, SsdpDiscovery } from "../src/index.js";

const manager = new SonosManager({ discovery: new SsdpDiscovery() });
const devices = await manager.discover(5_000);

if (devices.length === 0) {
	console.log("No Sonos devices found.");
	process.exit(1);
}

const device = devices[0];
if (!device) process.exit(1);

console.log(`Connected to: ${device.name} (${device.ip})`);
console.log(`Coordinator: ${device.isCoordinator ? "yes" : `no (follows ${device.coordinatorIp})`}`);

// ── Playback state ─────────────────────────────────────────────────────────

const [state, track, volume, muted] = await Promise.all([
	device.getPlaybackState(),
	device.getCurrentTrack(),
	device.getVolume(),
	device.getMute(),
]);

console.log("\n── Status ────────────────────────────────────");
console.log("State:  ", state);
console.log("Volume: ", volume, muted ? "(muted)" : "");
if (track) {
	console.log("Track:  ", track.title);
	console.log("Artist: ", track.artist);
	console.log("Album:  ", track.album ?? "-");
	console.log("Time:   ", `${track.position} / ${track.duration}`);
}

// ── Queue ──────────────────────────────────────────────────────────────────

const queue = await device.getQueue();
console.log(`\n── Queue (${queue.length} tracks) ─────────────────────`);
for (const item of queue.slice(0, 5)) {
	console.log(`  ${String(item.position).padStart(3)}. ${item.title} — ${item.artist}`);
}
if (queue.length > 5) console.log(`  ... and ${queue.length - 5} more`);

// ── Favorites ──────────────────────────────────────────────────────────────

const favs = await device.getFavorites();
console.log(`\n── Favorites (${favs.length}) ─────────────────────────`);
for (const [i, fav] of favs.slice(0, 5).entries()) {
	console.log(`  ${String(i + 1).padStart(3)}. ${fav.title}`);
}

// ── Groups ─────────────────────────────────────────────────────────────────

const groups = manager.getGroups();
console.log(`\n── Groups (${groups.length}) ───────────────────────────`);
for (const g of groups) {
	console.log(`  ${g.name}`);
	for (const m of g.members) {
		const role = m.uuid === g.coordinator.uuid ? "★" : "·";
		console.log(`    ${role} ${m.name} (${m.ip})`);
	}
}

// ── Group volume ───────────────────────────────────────────────────────────

const groupVolume = await device.getGroupVolume();
const groupMuted = await device.getGroupMute();
console.log(`\n── Group volume: ${groupVolume}${groupMuted ? " (muted)" : ""}`);

// ── Playback control examples (commented out — uncomment to use) ───────────

// await device.play();
// await device.pause();
// await device.next();
// await device.previous();
// await device.setVolume(40);
// await device.setGroupVolume(40);
// await device.toggleMute();

// Play a specific queue position:
// await device.playQueuePosition(3);

// Remove a track from the queue:
// await device.removeQueueTrack(2);

// Play a favorite by index:
// const fav = favs[0];
// if (fav) await device.playFavorite(fav);

// Play an arbitrary URI:
// await device.playUri("x-file-cifs://nas/music/track.mp3");

// Switch to line-in:
// await device.switchToLineIn();

// Join two devices into a group:
// const kitchen = manager.findDevice("Kitchen");
// if (kitchen.kind === "found") await kitchen.device.joinGroup(device);

// Leave a group:
// await device.leaveGroup();

manager.dispose();
