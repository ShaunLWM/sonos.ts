import { Command } from "commander";
import {
	configFilePath,
	loadConfig,
	resetConfig,
	saveConfig,
} from "./cli/config.js";
import {
	printDeviceList,
	printFavorites,
	printGroupList,
	printJson,
	printQueue,
	printStatus,
} from "./cli/format.js";
import type { GlobalOptions } from "./cli/shared.js";
import { resolveDevice, resolveFormat, withManager } from "./cli/shared.js";
import { resolveYtdlp } from "./cli/ytdlp.js";
import { buildBroadcastMetadata } from "./core/xml.js";

const config = loadConfig();

const program = new Command();

program
	.name("sonos")
	.description("Control Sonos speakers from the command line")
	.version("0.1.0")
	.option("--ip <ip>", "Seed speaker IP (skips SSDP discovery)")
	.option(
		"--timeout <ms>",
		"Request timeout in milliseconds",
		String(config.timeout ?? 5000),
	)
	.option(
		"--format <format>",
		"Output format: plain|json|tsv",
		config.format ?? "plain",
	);

// ── discover ────────────────────────────────────────────────────────────────

program
	.command("discover")
	.description("List all Sonos devices on the network")
	.action(async () => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			printDeviceList(manager.getDevices(), resolveFormat(opts));
		});
	});

// ── status ──────────────────────────────────────────────────────────────────

program
	.command("status")
	.description("Show current playback status")
	.option("-r, --room <name>", "Room name")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const [state, track, volume, muted] = await Promise.all([
				device.getPlaybackState(),
				device.getCurrentTrack(),
				device.getVolume(),
				device.getMute(),
			]);
			printStatus(device, state, track, volume, muted, resolveFormat(opts));
		});
	});

// ── play / pause / stop / next / prev ───────────────────────────────────────

for (const [cmd, method, desc] of [
	["play", "play", "Start playback"],
	["pause", "pause", "Pause playback"],
	["stop", "stop", "Stop playback"],
	["next", "next", "Skip to next track"],
	["prev", "previous", "Go to previous track"],
] as const) {
	program
		.command(cmd)
		.description(desc)
		.option("-r, --room <name>", "Room name")
		.action(async (cmdOpts: { room?: string }) => {
			const opts = program.opts<GlobalOptions>();
			await withManager(opts, async (manager) => {
				const device = await resolveDevice(
					manager,
					cmdOpts.room ?? config.defaultRoom,
				);
				await device[method]();
				if (resolveFormat(opts) === "json")
					printJson({ ok: true, action: cmd, room: device.name });
			});
		});
}

// ── volume ──────────────────────────────────────────────────────────────────

const volume = program.command("volume").description("Volume controls");

volume
	.command("get")
	.description("Get current volume")
	.option("-r, --room <name>", "Room name")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const level = await device.getVolume();
			const format = resolveFormat(opts);
			if (format === "json") printJson({ room: device.name, volume: level });
			else if (format === "tsv") console.log(`volume\t${level}`);
			else console.log(`${device.name}: ${level}`);
		});
	});

volume
	.command("set <level>")
	.description("Set volume (0–100)")
	.option("-r, --room <name>", "Room name")
	.action(async (level: string, cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		const n = Number(level);
		if (Number.isNaN(n)) {
			console.error(`Invalid volume "${level}". Expected a number 0–100.`);
			process.exit(1);
		}
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			await device.setVolume(n);
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, room: device.name, volume: n });
		});
	});

// ── mute ────────────────────────────────────────────────────────────────────

program
	.command("mute <on|off|toggle>")
	.description("Mute control")
	.option("-r, --room <name>", "Room name")
	.action(async (mode: string, cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			switch (mode) {
				case "on":
					await device.setMute(true);
					break;
				case "off":
					await device.setMute(false);
					break;
				case "toggle":
					await device.toggleMute();
					break;
				default:
					console.error(`Invalid mute mode "${mode}". Use: on, off, toggle`);
					process.exit(1);
			}
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, room: device.name, mode });
		});
	});

// ── queue ────────────────────────────────────────────────────────────────────

const queue = program.command("queue").description("Queue controls");

queue
	.command("list")
	.description("List queue")
	.option("-r, --room <name>", "Room name")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const items = await device.getQueue();
			printQueue(items, resolveFormat(opts));
		});
	});

queue
	.command("clear")
	.description("Clear the queue")
	.option("-r, --room <name>", "Room name")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			await device.clearQueue();
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, room: device.name });
		});
	});

queue
	.command("play <position>")
	.description("Play track at position (1-based)")
	.option("-r, --room <name>", "Room name")
	.action(async (position: string, cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		const n = Number(position);
		if (Number.isNaN(n) || !Number.isInteger(n) || n < 1) {
			console.error(
				`Invalid position "${position}". Expected a positive integer.`,
			);
			process.exit(1);
		}
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			await device.playQueuePosition(n);
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, position: n, room: device.name });
		});
	});

queue
	.command("remove <position>")
	.description("Remove track at position (1-based)")
	.option("-r, --room <name>", "Room name")
	.action(async (position: string, cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		const n = Number(position);
		if (Number.isNaN(n) || !Number.isInteger(n) || n < 1) {
			console.error(
				`Invalid position "${position}". Expected a positive integer.`,
			);
			process.exit(1);
		}
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			await device.removeQueueTrack(n);
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, removed: n, room: device.name });
		});
	});

// ── group ────────────────────────────────────────────────────────────────────

const group = program.command("group").description("Group controls");

group
	.command("status")
	.description("Show all groups")
	.action(async () => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			printGroupList(manager.getGroups(), resolveFormat(opts));
		});
	});

group
	.command("join <target> <coordinator>")
	.description("Join target room to coordinator's group")
	.action(async (targetName: string, coordinatorName: string) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const target = await resolveDevice(manager, targetName);
			const coordinator = await resolveDevice(manager, coordinatorName);
			await target.joinGroup(coordinator);
			if (resolveFormat(opts) === "json")
				printJson({
					ok: true,
					target: target.name,
					coordinator: coordinator.name,
				});
		});
	});

group
	.command("unjoin <target>")
	.description("Remove target room from its group")
	.action(async (targetName: string) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const target = await resolveDevice(manager, targetName);
			await target.leaveGroup();
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, target: target.name });
		});
	});

group
	.command("solo <target>")
	.description("Make target room standalone (unjoin all other members)")
	.action(async (targetName: string) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const target = await resolveDevice(manager, targetName);
			const groups = manager.getGroups();
			const myGroup = groups.find((g) =>
				g.members.some((m) => m.uuid === target.uuid),
			);
			if (!myGroup || myGroup.members.length <= 1) {
				if (resolveFormat(opts) === "json")
					printJson({
						ok: true,
						target: target.name,
						action: "already-standalone",
					});
				return;
			}
			// Unjoin all members except target
			await Promise.all(
				myGroup.members
					.filter((m) => m.uuid !== target.uuid)
					.map((m) => m.leaveGroup()),
			);
			// If target was a member (not coordinator), leave too so it becomes standalone
			if (!target.isCoordinator) await target.leaveGroup();
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, target: target.name });
		});
	});

group
	.command("party")
	.description("Join all rooms into one group")
	.option("-r, --room <name>", "Coordinator room (default: first found)")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const coordinator = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const others = manager
				.getDevices()
				.filter((d) => d.uuid !== coordinator.uuid);
			await Promise.all(others.map((d) => d.joinGroup(coordinator)));
			if (resolveFormat(opts) === "json")
				printJson({
					ok: true,
					coordinator: coordinator.name,
					joined: others.map((d) => d.name),
				});
		});
	});

group
	.command("dissolve")
	.description("Unjoin all members of a group into standalone rooms")
	.option("-r, --room <name>", "Any room in the group to dissolve")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const groups = manager.getGroups();
			const myGroup = groups.find((g) =>
				g.members.some((m) => m.uuid === device.uuid),
			);
			if (!myGroup) {
				console.error(`No group found for "${device.name}".`);
				process.exit(1);
			}
			await Promise.all(myGroup.members.map((m) => m.leaveGroup()));
			if (resolveFormat(opts) === "json")
				printJson({
					ok: true,
					dissolved: myGroup.members.map((m) => m.name),
				});
		});
	});

const groupVolume = group
	.command("volume")
	.description("Group volume controls");

groupVolume
	.command("get")
	.description("Get group volume")
	.option("-r, --room <name>", "Room name")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const level = await device.getGroupVolume();
			const format = resolveFormat(opts);
			if (format === "json")
				printJson({ room: device.name, groupVolume: level });
			else if (format === "tsv") console.log(`group_volume\t${level}`);
			else console.log(`${device.name} (group): ${level}`);
		});
	});

groupVolume
	.command("set <level>")
	.description("Set group volume (0–100)")
	.option("-r, --room <name>", "Room name")
	.action(async (level: string, cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		const n = Number(level);
		if (Number.isNaN(n)) {
			console.error(`Invalid volume "${level}". Expected a number 0–100.`);
			process.exit(1);
		}
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			await device.setGroupVolume(n);
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, room: device.name, groupVolume: n });
		});
	});

const groupMute = group.command("mute").description("Group mute controls");

for (const [cmd, desc] of [
	["get", "Get group mute state"],
	["on", "Mute the group"],
	["off", "Unmute the group"],
	["toggle", "Toggle group mute"],
] as const) {
	groupMute
		.command(cmd)
		.description(desc)
		.option("-r, --room <name>", "Room name")
		.action(async (cmdOpts: { room?: string }) => {
			const opts = program.opts<GlobalOptions>();
			await withManager(opts, async (manager) => {
				const device = await resolveDevice(
					manager,
					cmdOpts.room ?? config.defaultRoom,
				);
				let muted: boolean;
				switch (cmd) {
					case "get":
						muted = await device.getGroupMute();
						break;
					case "on":
						await device.setGroupMute(true);
						muted = true;
						break;
					case "off":
						await device.setGroupMute(false);
						muted = false;
						break;
					case "toggle":
						await device.toggleGroupMute();
						muted = await device.getGroupMute();
						break;
				}
				const format = resolveFormat(opts);
				if (format === "json")
					printJson({ room: device.name, groupMuted: muted });
				else if (format === "tsv") console.log(`group_muted\t${muted}`);
				else
					console.log(`${device.name} (group): ${muted ? "muted" : "unmuted"}`);
			});
		});
}

// ── favorites ────────────────────────────────────────────────────────────────

const favorites = program
	.command("favorites")
	.description("Favorites controls");

favorites
	.command("list")
	.description("List favorites")
	.option("-r, --room <name>", "Room name")
	.action(async (cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const items = await device.getFavorites();
			printFavorites(items, resolveFormat(opts));
		});
	});

favorites
	.command("play <query>")
	.description("Play a favorite by index or name")
	.option("-r, --room <name>", "Room name")
	.action(async (query: string, cmdOpts: { room?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const favs = await device.getFavorites();

			const fav = Number.isNaN(Number(query))
				? favs.find((f) => f.title.toLowerCase().includes(query.toLowerCase()))
				: favs[Number(query) - 1];

			if (!fav) {
				console.error(`Favorite "${query}" not found.`);
				process.exit(1);
			}

			await device.playFavorite(fav);

			if (resolveFormat(opts) === "json")
				printJson({ ok: true, playing: fav.title, room: device.name });
		});
	});

// ── play-uri ─────────────────────────────────────────────────────────────────

program
	.command("play-uri <uri>")
	.description("Play an arbitrary URI directly")
	.option("-r, --room <name>", "Room name")
	.option("--metadata <xml>", "DIDL-Lite metadata (optional)")
	.action(
		async (uri: string, cmdOpts: { room?: string; metadata?: string }) => {
			const opts = program.opts<GlobalOptions>();
			await withManager(opts, async (manager) => {
				const device = await resolveDevice(
					manager,
					cmdOpts.room ?? config.defaultRoom,
				);
				await device.playUri(uri, cmdOpts.metadata ?? "");
				if (resolveFormat(opts) === "json")
					printJson({ ok: true, uri, room: device.name });
			});
		},
	);

// ── linein ────────────────────────────────────────────────────────────────────

program
	.command("linein")
	.description("Switch to line-in input")
	.option("-r, --room <name>", "Target room")
	.option("--from <name>", "Source room (default: same as target)")
	.action(async (cmdOpts: { room?: string; from?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			let sourceUuid: string | undefined;
			if (cmdOpts.from !== undefined) {
				const source = await resolveDevice(manager, cmdOpts.from);
				sourceUuid = source.uuid;
			}
			await device.switchToLineIn(sourceUuid);
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, room: device.name });
		});
	});

// ── play-youtube ─────────────────────────────────────────────────────────────

program
	.command("play-youtube <url>")
	.description("Play a YouTube URL via yt-dlp (requires yt-dlp in PATH)")
	.option("-r, --room <name>", "Room name")
	.option("--yt-dlp <path>", "Path to yt-dlp binary (auto-detected if omitted)")
	.action(async (url: string, cmdOpts: { room?: string; ytDlp?: string }) => {
		const opts = program.opts<GlobalOptions>();
		await withManager(opts, async (manager) => {
			const device = await resolveDevice(
				manager,
				cmdOpts.room ?? config.defaultRoom,
			);
			const stream = await resolveYtdlp(
				url,
				cmdOpts.ytDlp !== undefined ? { binPath: cmdOpts.ytDlp } : {},
			);
			const meta = buildBroadcastMetadata(stream.title);
			await device.playUri(stream.url, meta);
			if (resolveFormat(opts) === "json")
				printJson({ ok: true, playing: stream.title, room: device.name });
			else console.log(`Playing: ${stream.title}`);
		});
	});

// ── config ───────────────────────────────────────────────────────────────────

const configCmd = program
	.command("config")
	.description("Manage persistent configuration");

const VALID_CONFIG_KEYS = ["room", "timeout", "format"] as const;
type ConfigKey = (typeof VALID_CONFIG_KEYS)[number];

configCmd
	.command("get")
	.description("Show current configuration")
	.action(() => {
		const opts = program.opts<GlobalOptions>();
		const cfg = loadConfig();
		if (resolveFormat(opts) === "json") {
			printJson({ path: configFilePath(), config: cfg });
			return;
		}
		console.log(`Config: ${configFilePath()}`);
		console.log(`  room:    ${cfg.defaultRoom ?? "(not set)"}`);
		console.log(
			`  timeout: ${cfg.timeout !== undefined ? `${cfg.timeout}ms` : "(not set)"}`,
		);
		console.log(`  format:  ${cfg.format ?? "(not set)"}`);
	});

configCmd
	.command("set <key> <value>")
	.description(`Set a config value (${VALID_CONFIG_KEYS.join(", ")})`)
	.action((key: string, value: string) => {
		if (!VALID_CONFIG_KEYS.includes(key as ConfigKey)) {
			console.error(
				`Unknown config key "${key}". Valid keys: ${VALID_CONFIG_KEYS.join(", ")}`,
			);
			process.exit(1);
		}
		const cfg = loadConfig();
		switch (key as ConfigKey) {
			case "room":
				cfg.defaultRoom = value;
				break;
			case "timeout": {
				const n = Number(value);
				if (Number.isNaN(n) || n < 100) {
					console.error("timeout must be a number ≥ 100");
					process.exit(1);
				}
				cfg.timeout = n;
				break;
			}
			case "format":
				if (!["plain", "json", "tsv"].includes(value)) {
					console.error("format must be plain, json, or tsv");
					process.exit(1);
				}
				cfg.format = value;
				break;
		}
		saveConfig(cfg);
		console.log(`Set ${key} = ${value}`);
	});

configCmd
	.command("reset")
	.description("Reset configuration to defaults")
	.action(() => {
		resetConfig();
		console.log("Configuration reset.");
	});

program.parse();
