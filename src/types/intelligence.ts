export interface PopulationSnapshot {
  serverId: string;
  serverName: string;
  /** ms */
  timestamp: number;
  playerCount: number;
  maxPlayers: number;
  source?: 'adm' | 'query';
  joins?: number;
  leaves?: number;
  hourly?: boolean;
  samples?: number;
  peak?: number;
  low?: number;
  minutes?: number;
  status: 'online' | 'offline' | 'restarting';
}

export type TimeRange = '6h' | '1d' | '7d' | '30d' | '90d' | '6m' | '1y';

interface TimeRangeOption {
  label: string;
  value: TimeRange;
  days: number;
}

export const TIME_RANGE_OPTIONS: TimeRangeOption[] = [
  { label: '6H',  value: '6h',  days: 0.25 },
  { label: '1D',  value: '1d',  days: 1 },
  { label: '7D',  value: '7d',  days: 7 },
  { label: '30D', value: '30d', days: 30 },
  { label: '90D', value: '90d', days: 90 },
  { label: '6M',  value: '6m',  days: 182 },
  { label: '1Y',  value: '1y',  days: 365 },
];

export type Reading = {
  ts: number;
  players: number;
  capacity: number;
  status: PopulationSnapshot['status'];
  source: 'adm' | 'query';
};

export type ForecastPoint = { timestamp: number; estimate: number; players: number; low: number; high: number };
export type Outlook = {
  basis: 'older' | 'recent' | 'limited' | 'stale';
  points: ForecastPoint[];
  normal: 'busy' | 'normal' | 'quiet' | null;
  usual: number | null;
};

export type Trend = {
  direction: 'up' | 'down' | 'stable';
  previous: number;
  current: number;
  pairs: number;
};

export type PeriodStats = {
  avgPlayers: number | null;
  peakPlayers: number | null;
  peakAt: number | null;
  partialPeaks: boolean;
  hoursSeen: number;
  hoursTotal: number;
  dataPointCount: number;
};

export type ChartPoint = [timestamp: number, players: number, minutes: number, peak: number];
export type PatternPoint = [timestamp: number, players: number];

export interface ServerAnalytics extends PeriodStats {
  serverId: string;
  timeRange: TimeRange;
  snapshots: ChartPoint[];
  patterns: PatternPoint[];
  gap: { before: number; after: number } | null;
  trend: Trend | null;
  outlook: Outlook;
}

export type Comparison = {
  serverId: string;
  serverName: string;
  latest: Reading | null;
  avgPlayers: number | null;
  peakPlayers: number | null;
  basis: Outlook['basis'];
  forecast: ForecastPoint[];
};

export type Report = {
  analytics: ServerAnalytics;
  generatedAt: number;
  activity: { latest: Reading | null; joins: number | null; leaves: number | null; intervals: number };
  compareRows: Comparison[];
};
