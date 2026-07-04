# Custom Discovery Adapters

The `DiscoveryAdapter` interface lets you plug in any discovery mechanism without touching library internals. This is how `sonos.ts` achieves React Native and Expo compatibility — the core library has zero Node.js dependencies.

## The interface

```ts
type DiscoveredDevice = {
  ip: string
  port: number
  location: string  // URL to device_description.xml
}

type DiscoveryAdapter = {
  discover(timeout?: number): AsyncIterable<DiscoveredDevice>
  dispose(): void
}
```

Once you yield a device, `SonosManager` queries `ZoneGroupTopology` from it to find all other speakers in the household. You only need to find one.

---

## Built-in adapters

### SsdpDiscovery (Node only)

Uses UDP multicast (`239.255.255.250:1900`) via `node:dgram`. Sends three M-SEARCH packets and collects responses for the timeout duration.

```ts
import { SonosManager, SsdpDiscovery } from "sonos.ts"

const manager = new SonosManager({ discovery: new SsdpDiscovery() })
await manager.discover(5_000)
```

### ManualDiscovery (works everywhere)

Takes a known IP, fetches topology from it, and yields all visible members. Uses only `fetch` — no native modules required.

```ts
import { SonosManager, ManualDiscovery } from "sonos.ts"

const manager = new SonosManager({
  discovery: new ManualDiscovery("192.168.1.100"),
})
await manager.discover()
```

---

## Expo / React Native

React Native blocks `node:dgram` (no UDP socket API), so `SsdpDiscovery` will throw. You have two options:

### Option 1: Manual IP (simplest)

Store a known speaker IP (from first-time setup or user input) and use `ManualDiscovery` or `connectToDevice`. This is the most reliable approach for a production app.

```ts
import { SonosManager } from "sonos.ts"

// From AsyncStorage, user settings, etc.
const seedIp = await AsyncStorage.getItem("sonos_ip")

const manager = new SonosManager()
await manager.connectToDevice(seedIp)
```

Pair this with a first-time setup screen where the user enters their speaker IP, or use mDNS (below) to find it once and cache it.

### Option 2: mDNS with react-native-zeroconf

Sonos speakers advertise themselves over mDNS as `_sonos._tcp`. Use `react-native-zeroconf` to scan and yield the first found device.

```ts
import Zeroconf from "react-native-zeroconf"
import { SonosManager } from "sonos.ts"
import type { DiscoveryAdapter, DiscoveredDevice } from "sonos.ts"

class ZeroconfDiscovery implements DiscoveryAdapter {
  private zc = new Zeroconf()

  async *discover(timeout = 5_000): AsyncIterable<DiscoveredDevice> {
    const queue: DiscoveredDevice[] = []
    const signal = { resolve: null as (() => void) | null }

    this.zc.on("resolved", (service) => {
      const ip = service.addresses?.[0]
      if (!ip) return
      const location = `http://${ip}:1400/xml/device_description.xml`
      queue.push({ ip, port: 1400, location })
      signal.resolve?.()
      signal.resolve = null
    })

    this.zc.scan("sonos", "tcp", "local.")

    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (queue.length > 0) {
        yield queue.shift()!
        continue
      }
      await Promise.race([
        new Promise<void>((res) => { signal.resolve = res }),
        new Promise<void>((res) => setTimeout(res, deadline - Date.now())),
      ])
    }
  }

  dispose() {
    this.zc.stop()
  }
}

const manager = new SonosManager({ discovery: new ZeroconfDiscovery() })
await manager.discover(5_000)
```

**iOS setup** — add to `Info.plist`:

```xml
<key>NSBonjourServices</key>
<array>
  <string>_sonos._tcp</string>
</array>
<key>NSLocalNetworkUsageDescription</key>
<string>Used to discover Sonos speakers on your local network.</string>
```

**Android** — no extra setup needed.

### Option 3: UDP with react-native-udp

For SSDP-style discovery, use `react-native-udp` which implements the Node.js `dgram` API.

```ts
import UdpSocket from "react-native-udp"
import type { DiscoveryAdapter, DiscoveredDevice } from "sonos.ts"

const SSDP_MULTICAST = "239.255.255.250"
const SSDP_PORT = 1900
const M_SEARCH = [
  "M-SEARCH * HTTP/1.1",
  `HOST: ${SSDP_MULTICAST}:${SSDP_PORT}`,
  'MAN: "ssdp:discover"',
  "MX: 1",
  "ST: urn:schemas-upnp-org:device:ZonePlayer:1",
  "", "",
].join("\r\n")

class RNSsdpDiscovery implements DiscoveryAdapter {
  private socket: ReturnType<typeof UdpSocket.createSocket> | null = null

  async *discover(timeout = 5_000): AsyncIterable<DiscoveredDevice> {
    const seen = new Set<string>()
    const queue: DiscoveredDevice[] = []
    const signal = { resolve: null as (() => void) | null }

    const socket = UdpSocket.createSocket({ type: "udp4" })
    this.socket = socket

    socket.on("message", (data: string) => {
      for (const line of data.split("\r\n")) {
        if (!line.toLowerCase().startsWith("location:")) continue
        const location = line.slice("location:".length).trim()
        if (seen.has(location)) return
        seen.add(location)
        const ip = new URL(location).hostname
        queue.push({ ip, port: 1400, location })
        signal.resolve?.()
        signal.resolve = null
      }
    })

    socket.bind(0)
    socket.send(M_SEARCH, 0, M_SEARCH.length, SSDP_PORT, SSDP_MULTICAST)

    const deadline = Date.now() + timeout
    try {
      while (Date.now() < deadline) {
        if (queue.length > 0) { yield queue.shift()!; continue }
        await Promise.race([
          new Promise<void>((res) => { signal.resolve = res }),
          new Promise<void>((res) => setTimeout(res, deadline - Date.now())),
        ])
      }
    } finally {
      this.dispose()
    }
  }

  dispose() {
    this.socket?.close()
    this.socket = null
  }
}
```

---

## Choosing an approach

| Scenario | Recommendation |
|----------|---------------|
| Node.js / CLI | `SsdpDiscovery` (built-in) |
| React Native, IP known | `ManualDiscovery` or `connectToDevice` |
| React Native, first-time setup | `ZeroconfDiscovery` (react-native-zeroconf) |
| React Native, need SSDP | `RNSsdpDiscovery` (react-native-udp) |

All control commands (play, pause, volume, etc.) use plain `fetch` and work identically across all platforms once a device is connected.
