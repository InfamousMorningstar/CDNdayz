type BuildingSystem = 'expansion' | 'bbp' | 'vanilla';

interface ServerEntry {
  id: string;
  name: string;
  map: string;
  host: string;
  gamePort: number;
  buildingSystem?: BuildingSystem;
}

export interface ServerConfig extends ServerEntry {
  port: number; // Query port
  type: 'dayz';
}

export interface ServerStatus {
  id: string;
  name: string;
  map: string;
  players: number;
  maxPlayers: number;
  ping: number;
  connect: string;
  status: 'online' | 'offline' | 'restarting' | 'unknown';
}

const dayzBox = '75.154.253.233';
const dayzServerMain = '65.7.2.44';

const roster: ServerEntry[] = [
  { id: 'chernarus-modded', name: 'ChernarusCDN', map: 'Chernarus', host: dayzBox, gamePort: 2566, buildingSystem: 'vanilla' },
  { id: 'namalsk', name: 'Namalsk', map: 'Namalsk', host: dayzBox, gamePort: 2522, buildingSystem: 'vanilla' },
  { id: 'chernarus-noob', name: 'CDN-ChernarusNoob', map: 'Chernarus', host: dayzBox, gamePort: 2492, buildingSystem: 'expansion' },
  { id: 'livonia-modded', name: 'CDN-Livonia', map: 'Livonia', host: dayzBox, gamePort: 2482, buildingSystem: 'vanilla' },
  { id: 'sakhal', name: 'CDN-Sakhal', map: 'Sakhal', host: dayzBox, gamePort: 2512, buildingSystem: 'expansion' },
  { id: 'bitterroot', name: 'Bitterroot', map: 'Bitterroot', host: dayzBox, gamePort: 2432, buildingSystem: 'expansion' },
  { id: 'banov-modded', name: 'CDN-Banov', map: 'Banov', host: dayzBox, gamePort: 2422, buildingSystem: 'vanilla' },
  { id: 'deerisle', name: 'Deerisle', map: 'Deer Isle', host: dayzServerMain, gamePort: 2430, buildingSystem: 'expansion' },
  { id: 'walking-dead', name: 'HardCore-Hashima', map: 'Hashima', host: dayzServerMain, gamePort: 2460, buildingSystem: 'bbp' },
  { id: 'nasdara-pve', name: 'NasdaraPve', map: 'Nasdara', host: dayzServerMain, gamePort: 2480 },
  { id: 'nasdara-pvp', name: 'NasdaraPvp', map: 'Nasdara', host: dayzServerMain, gamePort: 2470 },
];

export const servers: ServerConfig[] = roster.map((server) => ({
  ...server,
  port: server.gamePort + 1,
  type: 'dayz',
}));

export function ingestMachineFor(serverId: string) {
  const host = servers.find(server => server.id === serverId)?.host;
  if (host === dayzBox) return 'dayz-box';
  if (host === dayzServerMain) return 'fivem-box';
}

export function playStyle(server: ServerConfig) {
  if (server.id === 'nasdara-pvp') return 'PvP';
  if (server.id === 'walking-dead') return 'Hardcore';
  return 'PvE';
}

export function getLauncherUrl(server: ServerConfig) {
  return 'https://join.dayzsalauncher.com/' + server.host + ':' + server.port;
}

export function getGameAddress(server: ServerConfig): string {
  return `${server.host}:${server.gamePort}`;
}

export function getBuildingServerNames(system: BuildingSystem): string[] {
  return servers.filter((server) => server.buildingSystem === system).map((server) => server.name);
}
