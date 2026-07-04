# sonos.ts

Strongly typed TypeScript library for controlling Sonos speakers. Works as a library or CLI. Compatible with Node.js and React Native/Expo.

## Features

- Full UPnP/SOAP control over local network — no Sonos cloud dependency
- Pluggable discovery adapters — SSDP for Node, manual IP or custom for React Native
- Coordinator-aware routing — transport commands automatically target the right speaker
- State polling with diff-based change callbacks
- Dual ESM/CJS output with full type declarations

## Install

```bash
npm install sonos.ts
```

## Quick Start

```ts
import { SonosManager, SsdpDiscovery } from "sonos.ts"

const manager = new SonosManager({ discovery: new SsdpDiscovery() })
const devices = await manager.discover(5_000)

const device = devices[0]
if (!device) process.exit(1)

await device.play()
console.log(await device.getCurrentTrack())

manager.dispose()
```

## CLI

```bash
npx sonos.ts discover
npx sonos.ts status
npx sonos.ts play
npx sonos.ts pause
npx sonos.ts next
npx sonos.ts prev
npx sonos.ts volume get
npx sonos.ts volume set 50
npx sonos.ts mute toggle
npx sonos.ts queue list
npx sonos.ts queue play 3
npx sonos.ts queue remove 3
npx sonos.ts queue clear
npx sonos.ts group status
npx sonos.ts group join "Kitchen" "Living Room"
npx sonos.ts group unjoin "Kitchen"
npx sonos.ts group solo "Kitchen"
npx sonos.ts group party --room "Living Room"
npx sonos.ts group dissolve --room "Living Room"
npx sonos.ts group volume get
npx sonos.ts group volume set 50
npx sonos.ts group mute toggle
npx sonos.ts favorites list
npx sonos.ts favorites play 1
npx sonos.ts play-uri "x-file-cifs://..."
npx sonos.ts linein
npx sonos.ts linein --from "Kitchen"
npx sonos.ts play-youtube <url>
npx sonos.ts config get
npx sonos.ts config set room "Kitchen"
npx sonos.ts config set format tsv
npx sonos.ts config reset
```

If `--room` is omitted and only one device is found, it is selected automatically. With multiple devices, `--room` is required — the CLI will list available rooms if you forget.

**Flags:**

| Flag | Description |
|------|-------------|
| `--ip <ip>` | Seed IP — skips SSDP, works without multicast |
| `--room <name>` | Target room (fuzzy match) |
| `--format <format>` | Output format: `plain` (default), `json`, `tsv` |
| `--timeout <ms>` | Request timeout (default 5000) |
| `--yt-dlp <path>` | Path to yt-dlp binary (default: `yt-dlp` from PATH) |

## Documentation

- [API Reference](docs/docs.md)
- [Examples](docs/example.md)
- [Custom Discovery (Expo/React Native)](docs/custom.md)

## License

MIT
