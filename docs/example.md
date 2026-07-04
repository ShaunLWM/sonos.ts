# Examples

## Basic: Discover and get status

```ts
import { SonosManager, SsdpDiscovery } from "sonos.ts"

const manager = new SonosManager({ discovery: new SsdpDiscovery() })
const devices = await manager.discover(5_000)

if (devices.length === 0) {
  console.log("No Sonos devices found.")
  process.exit(1)
}

const device = devices[0]!
console.log(`Connected to: ${device.name} (${device.ip})`)

const [state, track, volume] = await Promise.all([
  device.getPlaybackState(),
  device.getCurrentTrack(),
  device.getVolume(),
])

console.log("State:", state)
console.log("Volume:", volume)
console.log("Track:", track?.title ?? "Nothing playing")

manager.dispose()
```

---

## Playback controls

```ts
const manager = new SonosManager({ discovery: new SsdpDiscovery() })
await manager.discover()

const device = manager.findDevice("living room")!

await device.play()
await device.pause()
await device.next()
await device.previous()
await device.seek("0:01:30")
await device.togglePlayback()
await device.toggleMute()

manager.dispose()
```

---

## Volume control

```ts
const vol = await device.getVolume()    // 0–100
await device.setVolume(vol + 10)        // relative adjustment
await device.setVolume(0)               // mute via volume
```

---

## Browse and play queue

```ts
const queue = await device.getQueue(0, 50)
for (const item of queue) {
  console.log(`${item.position}. ${item.title} — ${item.artist}`)
}

// Play a specific track by index
await device.avTransport.seek("Q:0/5", "TRACK_NR") // jump to track 5 in queue

// Clear queue
await device.clearQueue()
```

---

## Play a favorite

```ts
const favs = await device.getFavorites()
console.log(favs.map((f, i) => `${i + 1}. ${f.title}`))

const fav = favs[0]
if (fav) {
  await device.avTransport.setAVTransportURI(fav.uri, fav.metadata)
  await device.play()
}
```

---

## Grouping speakers

```ts
await manager.discover()

const livingRoom = manager.getDeviceByName("Living Room")!
const kitchen = manager.getDeviceByName("Kitchen")!
const bedroom = manager.getDeviceByName("Bedroom")!

// Join kitchen and bedroom to living room's group
await kitchen.joinGroup(livingRoom)
await bedroom.joinGroup(livingRoom)

// Refresh topology after grouping changes
await manager.refreshTopology()

const groups = manager.getGroups()
for (const g of groups) {
  console.log(`${g.name}: ${g.members.map(m => m.name).join(", ")}`)
}

// Split bedroom back out
await bedroom.leaveGroup()
```

---

## Real-time state polling

```ts
import { StatePoller } from "sonos.ts"

const poller = new StatePoller(device, {
  interval: 2_000,
  idleInterval: 5_000,
})

poller.onTrackChange((track) => {
  console.log("Now playing:", track.title, "–", track.artist)
})

poller.onTransportChange(({ state }) => {
  console.log("Playback:", state)
})

poller.onVolumeChange((vol) => {
  console.log("Volume:", vol)
})

poller.start()

// Clean up
setTimeout(() => {
  poller.stop()
  manager.dispose()
}, 60_000)
```

---

## Connect from a known IP (no SSDP)

Useful when you already know a speaker's IP from a previous session, a config file, or user input.

```ts
const manager = new SonosManager()
await manager.connectToDevice("192.168.1.100")
// ZoneGroupTopology is queried to discover all other devices automatically

const devices = manager.getDevices()
```

---

## JSON output from CLI

```bash
sonos discover --json
sonos status --json
sonos volume get --json
sonos queue list --json
```

Pipe to `jq` for filtering:

```bash
sonos status --json | jq '.track.title'
```
