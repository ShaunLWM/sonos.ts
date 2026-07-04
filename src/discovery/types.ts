export type DiscoveredDevice = {
	ip: string;
	port: number;
	location: string; // URL to device_description.xml
};

export type DiscoveryAdapter = {
	discover(timeout?: number): AsyncIterable<DiscoveredDevice>;
	dispose(): void;
};
