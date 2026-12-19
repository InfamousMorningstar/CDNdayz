// Types for the Server Intelligence feature

export interface PopulationSnapshot {
  serverId: string;
  serverName: string;
  /** Unix timestamp in milliseconds */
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

export interface ServerAnalytics {
  serverId: string;
  timeRange: TimeRange;
  snapshots: Pick<PopulationSnapshot, 'timestamp' | 'playerCount' | 'samples' | 'peak'>[];
  avgPlayers: number;
  peakPlayers: number;
  lowestPlayers: number;
  trendDirection: 'up' | 'down' | 'stable' | 'insufficient';
  trendPercent: number;
  /** 0–23, UTC */
  busiestHour: number | null;
  quietestHour: number | null;
  coverage: number;
  dataPointCount: number;
  forecast: { hourOffset: number; label: string; predictedPlayers: number }[];
  heatmapData: {
    /** UTC, starting Sunday at midnight. */
    cells: { day: number; hour: number; avgPlayers: number | null }[];
    hasEnoughData: boolean;
  };
}
