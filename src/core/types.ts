export type PlaybackState =
	| "PLAYING"
	| "PAUSED_PLAYBACK"
	| "STOPPED"
	| "TRANSITIONING";

export type SeekUnit = "REL_TIME" | "TRACK_NR";

export type Unsubscribe = () => void;

export type TrackInfo = {
	title: string;
	artist: string;
	album: string;
	albumArtUri?: string;
	duration: string; // HH:MM:SS
	position: string; // HH:MM:SS
	uri: string;
	queuePosition: number; // 1-based position in the Sonos queue
};

export type TransportState = {
	state: PlaybackState;
	speed: number;
};

export type PositionInfo = {
	track: number;
	trackDuration: string;
	trackMetaData: string; // raw DIDL-Lite XML
	relativeTime: string;
	uri: string;
	trackInfo?: TrackInfo;
};

export type QueueItem = {
	title: string;
	artist: string;
	album: string;
	albumArtUri?: string;
	uri: string;
	position: number;
};

export type FavoriteItem = {
	title: string;
	uri: string;
	metadata: string;
	albumArtUri?: string;
};

export type ZoneGroupMember = {
	uuid: string;
	location: string; // http://<ip>:1400/xml/device_description.xml
	zoneName: string;
	ip: string;
	invisible: boolean;
};

export type ZoneGroup = {
	id: string;
	coordinator: ZoneGroupMember;
	members: ZoneGroupMember[];
};

export type BrowseResult = {
	items: DIDLItem[];
	totalMatches: number;
	numberReturned: number;
};

export type DIDLItem = {
	id: string;
	parentId: string;
	title: string;
	artist: string;
	album: string;
	albumArtUri?: string;
	duration?: string;
	uri: string;
	upnpClass: string;
	resMd?: string; // r:resMD — Sonos resource metadata, required for streaming favorites
};
