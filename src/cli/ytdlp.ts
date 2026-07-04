import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// AAC/M4A first — Sonos decodes natively, no transcoding needed
const DEFAULT_FORMAT =
	"bestaudio[ext=m4a][acodec!=none]/bestaudio[acodec^=mp4a]/bestaudio[acodec!=none]/bestaudio";

const ARGS = (pageUrl: string) => [
	"--no-playlist",
	"--no-warnings",
	"-f",
	DEFAULT_FORMAT,
	"-j",
	pageUrl,
];

export type YtdlpResult = {
	url: string;
	title: string;
};

function isNotFound(err: unknown): boolean {
	return (
		err instanceof Error &&
		"code" in err &&
		(err as NodeJS.ErrnoException).code === "ENOENT"
	);
}

async function runBin(bin: string, pageUrl: string): Promise<string> {
	try {
		const { stdout } = await execFileAsync(bin, ARGS(pageUrl));
		return stdout;
	} catch (err: unknown) {
		if (isNotFound(err))
			throw Object.assign(new Error("not-found"), { notFound: true });
		const msg = err instanceof Error ? err.message : String(err);
		throw new Error(`yt-dlp failed: ${msg}`);
	}
}

function parseStream(stdout: string, fallbackTitle: string): YtdlpResult {
	let parsed: { url?: string; title?: string };
	try {
		parsed = JSON.parse(stdout) as typeof parsed;
	} catch {
		throw new Error("yt-dlp returned invalid JSON");
	}
	if (!parsed.url)
		throw new Error("yt-dlp did not return a playable stream URL");
	return { url: parsed.url, title: parsed.title ?? fallbackTitle };
}

function isNotFoundSentinel(err: unknown): boolean {
	return (
		err instanceof Error && (err as { notFound?: boolean }).notFound === true
	);
}

export async function resolveYtdlp(
	pageUrl: string,
	opts: { binPath?: string } = {},
): Promise<YtdlpResult> {
	// Explicit path: no fallback — fail clearly if wrong
	if (opts.binPath !== undefined) {
		return parseStream(await runBin(opts.binPath, pageUrl), pageUrl);
	}

	// Auto-detect: yt-dlp preferred, youtube-dl fallback
	try {
		return parseStream(await runBin("yt-dlp", pageUrl), pageUrl);
	} catch (err: unknown) {
		if (!isNotFoundSentinel(err)) throw err;
	}

	try {
		return parseStream(await runBin("youtube-dl", pageUrl), pageUrl);
	} catch (err: unknown) {
		if (isNotFoundSentinel(err)) {
			throw new Error(
				"No YouTube downloader found. Install yt-dlp: brew install yt-dlp",
			);
		}
		throw err;
	}
}
