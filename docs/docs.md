# API Reference

## SonosManager

The entry point. Handles discovery, topology, and device lifecycle.

```ts
import { SonosManager, SsdpDiscovery } from "sonos.ts"

const manager = new SonosManager(options?)
```

**Options:**

| Option | Type | Description |
|--------|------|-------------|
| `discovery` | `DiscoveryAdapter` | Discovery strategy (see [Custom Discovery](custom.md)) |
| `fetchFn` | `typeof fetch` | Custom fetch implementation |
| `timeout` | `number` | Request timeout in ms (default 15000) |

### Methods

#### `discover(timeout?)`

Runs the discovery adapter and loads household topology. Returns all visible devices.

```ts
const devices = await manager.discover(5_000)
```

#### `connectToDevice(ip)`

Skips discovery — connects directly from a known IP. Queries `ZoneGroupTopology` to find all devices in the household. Preferred for React Native.

```ts
const devices = await manager.connectToDevice("192.168.1.100")
```

#### `getDevices()`

Returns all loaded devices.

#### `getGroups()`

Returns the group topology — each group has a `coordinator`, `members`, and `name`.

```ts
for (const group of manager.getGroups()) {
  console.log(group.name, group.members.map(m => m.name))
}
```

#### `findDevice(query)`

Fuzzy device lookup — case-insensitive exact match first, then substring. Returns `undefined` on ambiguity.

#### `getDeviceByName(name)`

Exact case-insensitive match only.

#### `refreshTopology()`

Re-queries topology from any loaded device. Call after grouping changes.

#### `dispose()`

Cleans up discovery adapter and clears device state.

---

## SonosDevice

Represents a single speaker. All transport commands are automatically routed to the group coordinator.

### Playback

```ts
await device.play()
await device.pause()
await device.stop()
await device.next()
await device.previous()          // falls back to seek(0) on error 711
await device.seek("0:01:30")     // HH:MM:SS
await device.togglePlayback()
```

### State

```ts
const state = await device.getPlaybackState()
// "PLAYING" | "PAUSED_PLAYBACK" | "STOPPED" | "TRANSITIONING"

const track = await device.getCurrentTrack()
// { title, artist, album, albumArtUri?, duration, position, uri, ... } | null

const pos = await device.getPositionInfo()
// { track, trackDuration, relativeTime, uri, trackMetaData }
```

### Volume

Volume commands target this specific speaker, not the group coordinator.

```ts
const vol = await device.getVolume()    // 0–100
await device.setVolume(50)
const muted = await device.getMute()   // boolean
await device.setMute(true)
await device.toggleMute()
```

### Queue

```ts
const items = await device.getQueue(start?, count?)
// start defaults to 0, count defaults to 100

await device.clearQueue()
```

### Favorites

```ts
const favs = await device.getFavorites()
// [{ title, uri, metadata, albumArtUri? }]
```

To play a favorite:

```ts
const fav = favs[0]
if (fav) {
  await device.avTransport.setAVTransportURI(fav.uri, fav.metadata)
  await device.play()
}
```

### Grouping

```ts
await device.joinGroup(coordinator)   // joins another device's group
await device.leaveGroup()             // becomes a standalone coordinator
```

### Direct service access

For UPnP actions not covered by the high-level API:

```ts
device.avTransport              // AVTransportService
device.renderingControl         // RenderingControlService
device.groupRenderingControl    // GroupRenderingControlService
device.contentDirectory         // ContentDirectoryService
```

---

## StatePoller

Polls device state at a configurable interval and fires callbacks on change.

```ts
import { StatePoller } from "sonos.ts"

const poller = new StatePoller(device, {
  interval: 2_000,      // ms while playing (default 2000)
  idleInterval: 5_000,  // ms when stopped/paused (default 5000)
  trackPosition: true,  // include position info (default true)
})
```

### Subscriptions

Each method returns an unsubscribe function.

```ts
const unsub = poller.onTrackChange((track) => { ... })
const unsub = poller.onTransportChange((state) => { ... })
const unsub = poller.onVolumeChange((volume) => { ... })
const unsub = poller.onPositionChange((pos) => { ... })

poller.start()
poller.stop()

unsub() // remove a specific listener
```

---

## Error Types

```ts
import { SonosError, SoapFaultError, TimeoutError, DeviceUnreachableError } from "sonos.ts"
```

| Class | When |
|-------|------|
| `SoapFaultError` | UPnP returned an error code (`.errorCode`, `.errorDescription`) |
| `TimeoutError` | Request exceeded timeout |
| `DeviceUnreachableError` | Network failure (ECONNREFUSED etc.) |
| `DiscoveryError` | Discovery adapter failed |

---

## Key Types

```ts
type PlaybackState = "PLAYING" | "PAUSED_PLAYBACK" | "STOPPED" | "TRANSITIONING"

type TrackInfo = {
  title: string
  artist: string
  album: string
  albumArtUri?: string
  duration: string    // "H:MM:SS"
  position: string    // "H:MM:SS"
  uri: string
  trackNumber: number
  queuePosition: number
}

type QueueItem = {
  title: string
  artist: string
  album: string
  albumArtUri?: string
  uri: string
  position: number
}

type SonosGroup = {
  coordinator: SonosDevice
  members: SonosDevice[]
  name: string
}
```
