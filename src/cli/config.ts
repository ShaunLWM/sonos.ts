import {
	existsSync,
	mkdirSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type SonosConfig = {
	defaultRoom?: string;
	timeout?: number;
	format?: string;
};

export function configFilePath(): string {
	return join(homedir(), ".config", "sonos.ts", "config.json");
}

export function loadConfig(): SonosConfig {
	const path = configFilePath();
	if (!existsSync(path)) return {};
	try {
		return JSON.parse(readFileSync(path, "utf8")) as SonosConfig;
	} catch {
		return {};
	}
}

export function saveConfig(config: SonosConfig): void {
	const path = configFilePath();
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

export function resetConfig(): void {
	const path = configFilePath();
	if (existsSync(path)) unlinkSync(path);
}
