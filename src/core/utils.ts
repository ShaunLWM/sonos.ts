export function clampVolume(level: number): number {
	if (Number.isNaN(level)) return 0;
	return Math.max(0, Math.min(100, level));
}

export function extractIp(location: string): string {
	try {
		return new URL(location).hostname;
	} catch {
		return "";
	}
}

export function extractPort(location: string): number {
	try {
		return Number(new URL(location).port) || 1400;
	} catch {
		return 1400;
	}
}

export function albumArtUrl(
	deviceIp: string,
	uri: string | undefined,
): string | undefined {
	if (!uri) return undefined;
	if (uri.startsWith("http://") || uri.startsWith("https://")) return uri;
	if (uri.startsWith("/")) return `http://${deviceIp}:1400${uri}`;
	return undefined;
}
