"""
CDN DayZ PvP log shipper.

Single-file agent that tails one or more DayZ server profile directories,
parses kill/connect/disconnect events from .ADM admin logs, and ships
them in batches to the CDN website's /api/pvp/ingest endpoint.

Design goals:
  - Single executable for Windows admins (PyInstaller).
  - One YAML config — log paths, server ids, ingest url + key.
  - Survives website outages: events queue to disk and replay on reconnect.
  - Survives game-server restarts: detects new .ADM file rotation and
    persists per-file byte offsets between runs.
  - Idempotent: every event has a stable sha1 id; the server dedupes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import logging.handlers
import os
import random
import re
import signal
import sys
import time
from collections import deque
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlsplit
from typing import Deque, Dict, List, Literal, Optional, Tuple

# Third-party deps — listed in requirements.txt
import requests
import yaml

VERSION = "v0.3.0"

# ── Regexes for the .ADM log format ────────────────────────────────────────
# Date header at the top of every .ADM file gives us the base date,
# since individual log lines only carry HH:MM:SS.
RE_HEADER = re.compile(
    r"AdminLog started on (?P<y>\d{4})-(?P<mo>\d{2})-(?P<d>\d{2}) at (?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2})"
)

# Count header only. Never parse the names, IDs or coordinates below the header.
RE_POPULATION = re.compile(
    r"^(\d{2}):(\d{2}):(\d{2}) \| (?:##### )?PlayerList log: (\d{1,4}) players?\s*$"
)

# Kill: victim is dead, killer is a Player.
# Real DayZ variations: victim and/or killer may carry "(DEAD)" marker,
# and melee kills come through as "with (MeleeFist)" with no distance.
RE_KILL = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>\S+) pos=<[^>]*>\)'
    r'(?:\s*\[HP: 0(?:\.\d+)?\])?'
    r' killed by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>\S+) pos=<[^>]*>\)'
    r' with (?P<weapon>.+?)(?: from (?P<dist>[\d.]+) meters)?\s*$'
)

# Hit by a Player — used only to determine if a subsequent kill was a headshot.
# Real DayZ logs have no space between ")" and "[HP:".
RE_HIT = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>\S+) pos=<[^>]*>\)'
    r'\s*\[HP: (?P<hp>[\d.]+)\] hit by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>\S+) pos=<[^>]*>\)'
    r' into (?P<zone>\S+)'
)

# Player killed by AI — counts as a player death, attributed to an AI faction.
# AI individual names are intentionally NOT shipped downstream; only faction.
RE_KILL_PLAYER_BY_AI = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>\S+) pos=<[^>]*>\)'
    r'(?:\s*\[HP: 0(?:\.\d+)?\])?'
    r' killed by AI "(?P<ainame>[^"]+)" \(group=(?P<group>\d+) faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r' with (?P<weapon>.+?)(?: from (?P<dist>[\d.]+) meters)?\s*$'
)

# AI killed by Player — counts as a player kill, victim shown as AI faction only.
RE_KILL_AI_BY_PLAYER = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'AI "(?P<ainame>[^"]+)"(?:\s+\(DEAD\))? \(group=(?P<group>\d+) faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r' killed by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>\S+) pos=<[^>]*>\)'
    r' with (?P<weapon>.+?)(?: from (?P<dist>[\d.]+) meters)?\s*$'
)

# Player hit by AI — used for headshot attribution on subsequent Player kill by AI.
RE_HIT_PLAYER_BY_AI = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>\S+) pos=<[^>]*>\)'
    r'\s*\[HP: (?P<hp>[\d.]+)\] hit by AI "(?P<ainame>[^"]+)" \(group=(?P<group>\d+) faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r' into (?P<zone>\S+)'
)

# AI hit by Player — used for headshot attribution on subsequent AI kill by Player.
RE_HIT_AI_BY_PLAYER = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'AI "(?P<ainame>[^"]+)"(?:\s+\(DEAD\))? \(group=(?P<group>\d+) faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r'(?:\s*\[HP: (?P<hp>[\d.]+)\])? hit by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>\S+) pos=<[^>]*>\)'
    r' into (?P<zone>\S+)'
)

# Connect: only "is connected" (post-handshake), not "is connecting".
# pos=<...> appears once the player has finished spawning in.
RE_CONNECT = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<name>[^"]+)" \(id=(?P<id>\S+)(?: pos=<[^>]*>)?\) is connected'
)

RE_DISCONNECT = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<name>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<id>\S+)(?: pos=<[^>]*>)?\) has been disconnected'
)

# How long after a hit we still consider it the "last hit" for headshot
# attribution on a subsequent kill of the same victim.
HEADSHOT_WINDOW_SEC = 30
POPULATION_MAX_AGE_MS = 7 * 86400000


# ── Data ───────────────────────────────────────────────────────────────────

@dataclass
class ServerCfg:
    id: str
    name: str
    log_dir: str
    max_players: int = 0


@dataclass
class AgentCfg:
    poll_interval_sec: int = 5
    batch_size: int = 200
    state_file: str = "state.json"
    queue_file: str = "queue.jsonl"
    log_file: str = "agent.log"
    request_timeout_sec: int = 15


@dataclass
class WebsiteCfg:
    ingest_url: str
    ingest_key: str
    population_key: str = ""
    adm_clock: str = "local"

    @property
    def population_url(self) -> str:
        return self.ingest_url.removesuffix("/api/pvp/ingest") + "/api/population/ingest"


@dataclass
class Config:
    website: WebsiteCfg
    servers: List[ServerCfg]
    agent: AgentCfg = field(default_factory=AgentCfg)


@dataclass
class FileState:
    path: str
    offset: int = 0
    base_date: Optional[str] = None  # "YYYY-MM-DD"
    last_time: Optional[str] = None  # "HH:MM:SS" — to detect midnight rollover
    last_census: Optional[int] = None
    joins: int = 0
    leaves: int = 0


@dataclass
class ParserState:
    """Persisted between runs. Keyed by absolute file path."""
    files: Dict[str, FileState] = field(default_factory=dict)


def event_id(server_id: str, ts_ms: int, kind: str,
             a: str = "", b: str = "", c: str = "") -> str:
    raw = f"{server_id}|{ts_ms}|{kind}|{a}|{b}|{c}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


# ── Config loading ─────────────────────────────────────────────────────────

def load_config(path: Path) -> Config:
    with path.open("r", encoding="utf-8") as f:
        raw = yaml.safe_load(f)
    if not isinstance(raw, dict):
        raise ValueError(f"{path}: config root must be a mapping")

    web_raw = raw.get("website") or {}
    if not web_raw.get("ingest_url") or not web_raw.get("ingest_key"):
        raise ValueError("website.ingest_url and website.ingest_key are required")
    website = WebsiteCfg(
        ingest_url=str(web_raw["ingest_url"]).rstrip("/"),
        ingest_key=str(web_raw["ingest_key"]),
        population_key=str(web_raw.get("population_key") or "").strip(),
        adm_clock=str(web_raw.get("adm_clock", "local")).lower(),
    )
    if website.adm_clock not in ("local", "utc"):
        raise ValueError("website.adm_clock must be local or utc")
    if website.population_key:
        if website.population_key == website.ingest_key:
            raise ValueError("Population reporting requires a separate key")
        endpoint = urlsplit(website.ingest_url)
        if endpoint.path != "/api/pvp/ingest" or endpoint.query or endpoint.fragment:
            raise ValueError("Population reporting requires the canonical /api/pvp/ingest URL")
        if endpoint.scheme != "https" and endpoint.hostname not in ("localhost", "127.0.0.1"):
            raise ValueError("Use HTTPS for population reporting")

    srv_raw = raw.get("servers") or []
    if not srv_raw:
        raise ValueError("at least one server must be configured")
    servers: List[ServerCfg] = []
    for s in srv_raw:
        if not (s.get("id") and s.get("name") and s.get("log_dir")):
            raise ValueError(f"server entry missing id/name/log_dir: {s!r}")
        capacity = int(s.get("max_players", 0))
        if not 0 <= capacity <= 1000:
            raise ValueError("max_players must be between 0 (unknown) and 1000")
        servers.append(ServerCfg(id=str(s["id"]), name=str(s["name"]), log_dir=str(s["log_dir"]), max_players=capacity))

    agent_raw = raw.get("agent") or {}
    agent = AgentCfg(
        poll_interval_sec=int(agent_raw.get("poll_interval_sec", 5)),
        batch_size=int(agent_raw.get("batch_size", 200)),
        state_file=str(agent_raw.get("state_file", "state.json")),
        queue_file=str(agent_raw.get("queue_file", "queue.jsonl")),
        log_file=str(agent_raw.get("log_file", "agent.log")),
        request_timeout_sec=int(agent_raw.get("request_timeout_sec", 15)),
    )

    return Config(website=website, servers=servers, agent=agent)


# ── Parser state persistence ───────────────────────────────────────────────

def load_state(path: Path) -> ParserState:
    if not path.exists():
        return ParserState()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        files = {k: FileState(**v) for k, v in data.get("files", {}).items()}
        return ParserState(files=files)
    except Exception as e:
        logging.warning("Failed to load state from %s, starting fresh: %s", path, e)
        return ParserState()


def save_state(path: Path, state: ParserState) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    payload = {"files": {k: asdict(v) for k, v in state.files.items()}}
    tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    tmp.replace(path)


# ── ADM parser ─────────────────────────────────────────────────────────────

def adm_timestamp(raw_ms: int, clock: str) -> int:
    """Interpret the ADM wall time using the host's offset on the logged date."""
    if clock == "utc":
        return raw_ms
    wall = datetime.fromtimestamp(raw_ms / 1000, timezone.utc).replace(tzinfo=None)
    return int(wall.timestamp() * 1000)


class AdmParser:
    """
    Parses one .ADM file incrementally. Tracks base date from the file
    header and handles midnight rollovers within a file.
    """

    def __init__(self, server: ServerCfg, file_state: FileState):
        self.server = server
        self.state = file_state
        # Recent hits keyed by (killer_id, victim_id) → (ts_ms, zone)
        # Used to mark kill events as headshots when the preceding hit was Head.
        self._recent_hits: Deque[Tuple[int, str, str, str]] = deque(maxlen=500)

    def _parse_time(self, h: str, mi: str, s: str) -> Optional[int]:
        # Keep wall time as UTC for v0.2 event IDs and the hit window.
        if not self.state.base_date:
            return None
        try:
            y, mo, d = self.state.base_date.split("-")
            # Handle midnight rollover within the file.
            if self.state.last_time and int(self.state.last_time[:2]) - int(h) > 12:
                base = datetime(int(y), int(mo), int(d), tzinfo=timezone.utc) + timedelta(days=1)
                self.state.base_date = base.strftime("%Y-%m-%d")
                y, mo, d = self.state.base_date.split("-")
            dt = datetime(int(y), int(mo), int(d), int(h), int(mi), int(s), tzinfo=timezone.utc)
            self.state.last_time = f"{h}:{mi}:{s}"
            return int(dt.timestamp() * 1000)
        except Exception:
            return None

    def _check_headshot(self, killer_id: str, victim_id: str, ts_ms: int) -> bool:
        key = (killer_id, victim_id)
        cutoff = ts_ms - HEADSHOT_WINDOW_SEC * 1000
        for ts, kid, vid, zone in reversed(self._recent_hits):
            if ts < cutoff:
                break
            if (kid, vid) == key:
                return zone.startswith("Head")
        return False

    @staticmethod
    def _ai_id(faction: str) -> str:
        # Public-facing synthetic id for an AI side — by faction only.
        # AI individual names are intentionally not exposed.
        return f"ai:{faction}"

    @staticmethod
    def _ai_hit_key(faction: str, group: str, ainame: str) -> str:
        # Parser-internal key for headshot attribution; never shipped.
        # More specific than the public id so headshot attribution stays
        # per-AI rather than blurring across a whole faction.
        return f"ai:{faction}:{group}:{ainame}"

    def population_sample(self, line: str, clock: str) -> Optional[dict]:
        match = RE_POPULATION.fullmatch(line)
        if not match:
            return None
        h, minute, sec, count = match.groups()
        ts = self._parse_time(h, minute, sec)
        if ts is None or int(count) > 1000:
            return None
        ts = adm_timestamp(ts, clock)
        capacity = self.server.max_players
        if 0 < capacity < int(count):
            logging.warning("[%s] check max_players, reporting unknown capacity", self.server.id)
            capacity = 0
        row = {"ts": ts, "players": int(count), "capacity": capacity}
        previous = self.state.last_census
        if previous is not None and 240_000 <= ts - previous <= 360_000:
            row.update(joins=self.state.joins, leaves=self.state.leaves)
        self.state.last_census = ts
        self.state.joins = self.state.leaves = 0
        return row

    def parse_line(self, line: str, clock: str = "local") -> Optional[dict]:
        line = line.rstrip("\r\n")
        if not line:
            return None

        m = RE_HEADER.search(line)
        if m:
            self.state.base_date = f"{m['y']}-{m['mo']}-{m['d']}"
            self.state.last_time = f"{m['h']}:{m['mi']}:{m['s']}"
            self.state.last_census = None
            self.state.joins = self.state.leaves = 0
            return None

        m = RE_HIT.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            self._recent_hits.append((ts, m["kid"], m["vid"], m["zone"]))
            return None  # hits are not shipped

        m = RE_HIT_PLAYER_BY_AI.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            ai_key = self._ai_hit_key(m["faction"], m["group"], m["ainame"])
            self._recent_hits.append((ts, ai_key, m["vid"], m["zone"]))
            return None

        m = RE_HIT_AI_BY_PLAYER.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            ai_key = self._ai_hit_key(m["faction"], m["group"], m["ainame"])
            self._recent_hits.append((ts, m["kid"], ai_key, m["zone"]))
            return None

        m = RE_KILL.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            distance = None
            if m["dist"]:
                try:
                    distance = float(m["dist"])
                except ValueError:
                    pass
            headshot = self._check_headshot(m["kid"], m["vid"], ts)
            return {
                "id": event_id(self.server.id, ts, "kill", m["kid"], m["vid"], m["weapon"]),
                "serverId": self.server.id,
                "ts": adm_timestamp(ts, clock),
                "kind": "kill",
                "killerId": m["kid"],
                "killerName": m["killer"],
                "victimId": m["vid"],
                "victimName": m["victim"],
                "weapon": m["weapon"].strip(),
                "distance": distance,
                "headshot": headshot,
            }

        m = RE_KILL_PLAYER_BY_AI.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            distance = None
            if m["dist"]:
                try:
                    distance = float(m["dist"])
                except ValueError:
                    pass
            ai_hit_key = self._ai_hit_key(m["faction"], m["group"], m["ainame"])
            ai_public_id = self._ai_id(m["faction"])
            headshot = self._check_headshot(ai_hit_key, m["vid"], ts)
            # Include a private marker in the event id hash so two same-second
            # AI kills from the same faction stay unique without leaking the
            # AI name into the public event payload.
            return {
                "id": event_id(self.server.id, ts, "kill",
                               ai_hit_key, m["vid"], m["weapon"]),
                "serverId": self.server.id,
                "ts": adm_timestamp(ts, clock),
                "kind": "kill",
                "killerId": ai_public_id,
                "killerName": "AI",
                "killerIsAI": True,
                "killerFaction": m["faction"],
                "victimId": m["vid"],
                "victimName": m["victim"],
                "weapon": m["weapon"].strip(),
                "distance": distance,
                "headshot": headshot,
            }

        m = RE_KILL_AI_BY_PLAYER.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            distance = None
            if m["dist"]:
                try:
                    distance = float(m["dist"])
                except ValueError:
                    pass
            ai_hit_key = self._ai_hit_key(m["faction"], m["group"], m["ainame"])
            ai_public_id = self._ai_id(m["faction"])
            headshot = self._check_headshot(m["kid"], ai_hit_key, ts)
            return {
                "id": event_id(self.server.id, ts, "kill",
                               m["kid"], ai_hit_key, m["weapon"]),
                "serverId": self.server.id,
                "ts": adm_timestamp(ts, clock),
                "kind": "kill",
                "killerId": m["kid"],
                "killerName": m["killer"],
                "victimId": ai_public_id,
                "victimName": "AI",
                "victimIsAI": True,
                "victimFaction": m["faction"],
                "weapon": m["weapon"].strip(),
                "distance": distance,
                "headshot": headshot,
            }

        m = RE_CONNECT.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            return {
                "id": event_id(self.server.id, ts, "connect", m["id"]),
                "serverId": self.server.id,
                "ts": adm_timestamp(ts, clock),
                "kind": "connect",
                "playerId": m["id"],
                "playerName": m["name"],
            }

        m = RE_DISCONNECT.match(line)
        if m:
            ts = self._parse_time(m["h"], m["mi"], m["s"])
            if ts is None:
                return None
            return {
                "id": event_id(self.server.id, ts, "disconnect", m["id"]),
                "serverId": self.server.id,
                "ts": adm_timestamp(ts, clock),
                "kind": "disconnect",
                "playerId": m["id"],
                "playerName": m["name"],
            }

        return None


# ── File watcher ───────────────────────────────────────────────────────────

def discover_adm_files(server: ServerCfg) -> Optional[List[Path]]:
    log_dir = Path(server.log_dir)
    try:
        # Path.glob silently skips directories it cannot read.
        entries = list(log_dir.iterdir())
    except (FileNotFoundError, NotADirectoryError):
        logging.warning("[%s] log_dir does not exist: %s", server.id, log_dir)
        return None
    except PermissionError:
        logging.error("[%s] Permission denied reading log directory: %s", server.id, log_dir)
        return None
    files = []
    for path in entries:
        if path.suffix.upper() != ".ADM":
            continue
        try:
            files.append((path.stat().st_mtime, path))
        except FileNotFoundError:
            continue  # Rotated during discovery.
        except PermissionError:
            logging.error("[%s] Permission denied reading log file: %s", server.id, path)
    return [path for _, path in sorted(files, key=lambda item: item[0])]


def check_population_clock(server: ServerCfg, clock: str, files: List[Path]) -> None:
    """Read only headers, without changing the agent's offsets or traffic counters."""
    for path in reversed(files):
        parser = AdmParser(server, FileState(path=str(path)))
        try:
            with path.open(encoding="utf-8", errors="replace") as log:
                for line in log:
                    if "AdminLog started on " in line:
                        parser.parse_line(line)
                    elif "PlayerList log:" in line:
                        parser.population_sample(line, clock)
        except PermissionError:
            logging.error("[%s] Permission denied reading log file: %s", server.id, path)
            continue
        except OSError as e:
            logging.warning("[%s] Cannot check ADM clock: %s", server.id, e)
            continue
        if parser.state.last_census is not None:
            skew = parser.state.last_census / 1000 - time.time()
            if abs(skew) > 300:
                logging.error("[%s] CLOCK WARNING: newest PlayerList is %+.0fs from host time. "
                              "Check website.adm_clock (%s), system time and whether logs are current.",
                              server.id, skew, clock)
            return


def read_new_lines(path: Path, offset: int) -> Tuple[List[str], int]:
    """
    Read lines from `path` starting at byte offset `offset`.
    Returns (lines, new_offset). Handles file truncation.
    """
    try:
        size = path.stat().st_size
    except FileNotFoundError:
        return [], offset
    if size < offset:
        # File was truncated or rotated in place — start over.
        offset = 0
    if size == offset:
        return [], offset
    # Track offsets in bytes even if a mod writes invalid UTF-8.
    # DayZ writes UTF-8 but some mods can inject odd bytes.
    with path.open("rb") as f:
        f.seek(offset)
        chunk = f.read(size - offset)
    complete = chunk.rfind(b"\n") + 1
    lines = chunk[:complete].decode("utf-8", errors="replace").splitlines()
    return lines, offset + complete


# ── Disk queue for offline buffering ───────────────────────────────────────

class DiskQueue:
    """
    Append-only JSONL queue. Drained by the shipper when the website is
    reachable. Each line is one batch: {"serverId": "...", "events": [...]}.
    """

    def __init__(self, path: Path):
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def enqueue(self, server_id: str, events: List[dict]) -> None:
        if not events:
            return
        batch = {"serverId": server_id, "events": events}
        with self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(batch, separators=(",", ":")) + "\n")

    def drain(self):
        """Yield (batch, line_count_consumed) pairs; caller calls ack()."""
        if not self.path.exists():
            return
        with self.path.open("r", encoding="utf-8") as f:
            lines = f.readlines()
        for i, line in enumerate(lines):
            line = line.strip()
            if not line:
                continue
            try:
                yield json.loads(line), i + 1
            except json.JSONDecodeError:
                logging.warning("Dropping malformed queue line %d", i + 1)

    def rewrite(self, remaining: List[str]) -> None:
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        tmp.write_text("\n".join(remaining) + ("\n" if remaining else ""), encoding="utf-8")
        tmp.replace(self.path)


# ── Shipper ────────────────────────────────────────────────────────────────

class Shipper:
    def __init__(self, cfg: Config, queue: DiskQueue, population: bool = False):
        self.cfg = cfg
        self.queue = queue
        self.population = population
        self.url = cfg.website.population_url if population else cfg.website.ingest_url
        self.session = requests.Session()
        self.session.headers.update({
            "X-Ingest-Key": cfg.website.population_key if population else cfg.website.ingest_key,
            "Content-Type": "application/json",
            "User-Agent": f"cdn-pvp-parser/{VERSION}",
        })
        self._consecutive_failures = 0
        self._retry_at = 0.0
        self._retry_after = 0.0
        self._prune_at = 0.0
        self._forbidden: Dict[str, Tuple[int, float]] = {}  # server -> failures, retry time

    @staticmethod
    def _retry_seconds(value: str) -> float:
        try:
            if value.isdigit():
                return float(value)
            return max(0.0, parsedate_to_datetime(value).timestamp() - time.time())
        except (TypeError, ValueError, OverflowError, OSError):
            return 0.0

    def _retry_delay(self, failures: int) -> float:
        ceiling = min(900, 10 * 2 ** min(failures - 1, 7))
        return max(self._retry_after, random.uniform(ceiling * 0.75, ceiling))

    def _post(self, server_id: str, events: List[dict]) -> Literal["done", "retry", "forbidden"]:
        self._retry_after = 0.0
        body = json.dumps({"serverId": server_id, "events": events}, separators=(",", ":"))
        try:
            r = self.session.post(
                self.url,
                data=body,
                allow_redirects=False,
                timeout=self.cfg.agent.request_timeout_sec,
            )
        except requests.RequestException as e:
            logging.warning("ingest network error: %s", e)
            return "retry"
        if r.status_code in (401, 403, 404, 408, 429) or 300 <= r.status_code < 400 or r.status_code >= 500:
            self._retry_after = self._retry_seconds(r.headers.get("Retry-After", ""))
            if r.status_code == 403:
                return "forbidden"
            logging.error("%s returned %s, queued for retry", self.url, r.status_code)
            return "retry"
        if r.status_code >= 400:
            # Client error — log and DROP, since retrying won't help.
            logging.error("ingest %s (dropping): %s", r.status_code, r.text[:200])
            return "done"
        try:
            payload = r.json()
            if not isinstance(payload, dict) or (self.population and "accepted" not in payload):
                logging.error("No acknowledgement from ingest endpoint")
                return "retry"
            logging.info(
                "[%s] accepted=%s dup=%s rej=%s",
                server_id,
                payload.get("accepted"),
                payload.get("duplicates", 0),
                payload.get("rejected", 0),
            )
        except ValueError:
            return "retry" if self.population else "done"
        return "done"

    def ship(self, server_id: str, events: List[dict]) -> None:
        # Always go through the queue so a transient failure between
        # "post" and "ack" doesn't lose events.
        self.queue.enqueue(server_id, events)
        self.flush()

    def flush(self) -> None:
        """Keep the original queue intact until the whole pass can be replaced atomically."""
        if not self.queue.path.exists():
            return
        started = time.monotonic()
        sent_ok = started >= self._retry_at
        now = time.time()
        if not sent_ok and (not self.population or now < self._prune_at):
            return
        cutoff = int(now * 1000) - POPULATION_MAX_AGE_MS
        self._prune_at = now + 60
        with self.queue.path.open("r", encoding="utf-8") as f:
            lines = f.readlines()
        remaining: List[str] = []
        expired = 0
        for line in lines:
            stripped = line.strip()
            if not stripped:
                continue
            if not sent_ok and not self.population:
                remaining.append(stripped)
                continue
            try:
                batch = json.loads(stripped)
            except json.JSONDecodeError:
                logging.warning("dropping malformed queue line")
                continue
            if self.population:
                events = batch["events"]
                fresh = [event for event in events if event["ts"] >= cutoff]
                expired += len(events) - len(fresh)
                if not fresh:
                    continue
                if len(fresh) != len(events):
                    batch["events"] = fresh
                    stripped = json.dumps(batch, separators=(",", ":"))
            server_id = batch["serverId"]
            failures, retry_at = self._forbidden.get(server_id, (0, 0.0))
            # Even if a slow post crosses the deadline, never pass a skipped batch.
            if not sent_ok or started < retry_at:
                remaining.append(stripped)
                continue
            result = self._post(server_id, batch["events"])
            if result == "forbidden":
                remaining.append(stripped)
                if not failures:
                    logging.error("[%s] %s ingest 403: server not allowed for this key. "
                                  "Check the machine key. Batches queued for retry.",
                                  server_id, "Population" if self.population else "PvP")
                delay = self._retry_delay(failures + 1)
                self._forbidden[server_id] = (failures + 1, time.monotonic() + delay)
            elif result == "retry":
                remaining.append(stripped)
                sent_ok = False
                self._consecutive_failures += 1
                delay = self._retry_delay(self._consecutive_failures)
                self._retry_at = time.monotonic() + delay
                logging.warning("Ingest attempt %d failed, retrying in %.1fs", self._consecutive_failures, delay)
            else:
                self._forbidden.pop(server_id, None)
                self._consecutive_failures = 0
                self._retry_at = 0.0
        if expired:
            logging.warning("Expired %d queued population readings older than seven days", expired)
        if expired or len(remaining) != len(lines):
            self.queue.rewrite(remaining)


# ── Main loop ──────────────────────────────────────────────────────────────

class Agent:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.state_path = Path(cfg.agent.state_file)
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        self.state = load_state(self.state_path)
        self.queue = DiskQueue(Path(cfg.agent.queue_file))
        self.shipper = Shipper(cfg, self.queue)
        self.population = None
        if cfg.website.population_key:
            queue_path = self.queue.path.with_suffix(".population.jsonl")
            self.population = Shipper(cfg, DiskQueue(queue_path), population=True)
        self.parsers: Dict[str, AdmParser] = {}  # keyed by file path
        self._stop = False

    def stop(self, *_: object) -> None:
        logging.info("stop requested")
        self._stop = True

    def _get_parser(self, server: ServerCfg, path: Path) -> AdmParser:
        key = str(path)
        if key not in self.parsers:
            fs = self.state.files.get(key)
            if fs is None:
                fs = FileState(path=key, offset=0)
                self.state.files[key] = fs
            self.parsers[key] = AdmParser(server, fs)
        return self.parsers[key]

    def _scan_server(self, server: ServerCfg) -> None:
        adm_files = discover_adm_files(server)
        if not adm_files:
            return

        events: List[dict] = []
        samples: List[dict] = []
        cutoff = int(time.time() * 1000) - POPULATION_MAX_AGE_MS
        for path in adm_files:
            fs = self.state.files.get(str(path))
            offset = fs.offset if fs else 0
            try:
                lines, new_offset = read_new_lines(path, offset)
            except PermissionError:
                logging.error("[%s] Permission denied reading log file: %s", server.id, path)
                continue
            if not lines and offset == new_offset:
                continue
            parser = self._get_parser(server, path)
            for line in lines:
                if self.population:
                    sample = parser.population_sample(line, self.cfg.website.adm_clock)
                    if sample:
                        if sample["ts"] >= cutoff:
                            samples.append(sample)
                        continue
                ev = parser.parse_line(line, self.cfg.website.adm_clock)
                if ev:
                    events.append(ev)
                    if self.population and parser.state.last_census is not None:
                        parser.state.joins += int(ev["kind"] == "connect")
                        parser.state.leaves += int(ev["kind"] == "disconnect")
            parser.state.offset = new_offset
            self.state.files[str(path)] = parser.state

            # Ship in chunks to keep batches under the server's MAX_BATCH (1000).
            while len(events) >= self.cfg.agent.batch_size:
                chunk = events[: self.cfg.agent.batch_size]
                events = events[self.cfg.agent.batch_size:]
                self.shipper.ship(server.id, chunk)

        if events:
            self.shipper.ship(server.id, events)
        if self.population:
            for start in range(0, len(samples), 96):
                self.population.queue.enqueue(server.id, samples[start:start+96])

    def run(self) -> None:
        signal.signal(signal.SIGINT, self.stop)
        signal.signal(signal.SIGTERM, self.stop)
        logging.info("agent %s starting (%d servers)", VERSION, len(self.cfg.servers))
        for server in self.cfg.servers:
            files = discover_adm_files(server)
            if files:
                check_population_clock(server, self.cfg.website.adm_clock, files)
        # Drain any leftover queue from a previous crash before tailing.
        self.shipper.flush()
        while not self._stop:
            try:
                for server in self.cfg.servers:
                    if self._stop:
                        break
                    self._scan_server(server)
                save_state(self.state_path, self.state)
                self.shipper.flush()
                if self.population:
                    self.population.flush()
            except Exception:
                logging.exception("scan cycle failed")
            for _ in range(self.cfg.agent.poll_interval_sec * 10):
                if self._stop:
                    break
                time.sleep(0.1)
        save_state(self.state_path, self.state)
        logging.info("agent stopped cleanly")


# ── Logging setup ──────────────────────────────────────────────────────────

def setup_logging(log_file: str, verbose: bool) -> None:
    level = logging.DEBUG if verbose else logging.INFO
    root = logging.getLogger()
    root.setLevel(level)
    fmt = logging.Formatter("%(asctime)s %(levelname)-7s %(message)s",
                            datefmt="%Y-%m-%d %H:%M:%S")
    for h in list(root.handlers):
        root.removeHandler(h)

    stream = logging.StreamHandler(sys.stdout)
    stream.setFormatter(fmt)
    root.addHandler(stream)

    log_path = Path(log_file)
    log_path.parent.mkdir(parents=True, exist_ok=True)
    rotating = logging.handlers.RotatingFileHandler(
        log_path, maxBytes=5 * 1024 * 1024, backupCount=5, encoding="utf-8",
    )
    rotating.setFormatter(fmt)
    root.addHandler(rotating)


# ── CLI ────────────────────────────────────────────────────────────────────

def default_config_path() -> Path:
    """When frozen by PyInstaller, look next to the .exe; otherwise CWD."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).parent / "config.yaml"
    return Path("config.yaml")


def cmd_test_config(cfg_path: Path) -> int:
    try:
        cfg = load_config(cfg_path)
    except Exception as e:
        print(f"CONFIG ERROR: {e}", file=sys.stderr)
        return 2
    print(f"OK — {len(cfg.servers)} server(s) configured:")
    print("Population reporting:", cfg.website.adm_clock if cfg.website.population_key else "off")
    for s in cfg.servers:
        adm = discover_adm_files(s)
        marker = "OK" if adm is not None else "MISSING OR UNREADABLE"
        print(f"  [{marker}] {s.id} ({s.name}) -> {s.log_dir}  ({len(adm or [])} .ADM files)")
        if adm:
            check_population_clock(s, cfg.website.adm_clock, adm)
    print(f"Ingest URL: {cfg.website.ingest_url}")
    return 0


def cmd_ping(cfg_path: Path) -> int:
    cfg = load_config(cfg_path)
    feeds = [("PvP", cfg.website.ingest_url, cfg.website.ingest_key)]
    if cfg.website.population_key:
        feeds.append(("Population", cfg.website.population_url, cfg.website.population_key))
    messages = {200: "OK", 401: "wrong key", 403: "key belongs to the other machine", 400: "wrong id"}
    failures = set()
    for feed, url, key in feeds:
        with requests.Session() as session:
            session.headers["X-Ingest-Key"] = key
            for server in cfg.servers:
                try:
                    response = session.post(url, json={"serverId": server.id, "events": []},
                                            timeout=cfg.agent.request_timeout_sec, allow_redirects=False)
                except requests.RequestException:
                    print(f"{feed} [{server.id}] NETWORK ERROR")
                    failures.add(3)
                    continue
                status = response.status_code
                default = "redirected, use the final address in ingest_url" if 300 <= status < 400 else "unexpected response"
                print(f"{feed} [{server.id}] HTTP {status} = {messages.get(status, default)}")
                if status != 200:
                    failures.add(4 if status == 401 else 5)
    # Report all probes, prioritising a wrong key, then connectivity.
    return next((code for code in (4, 3, 5) if code in failures), 0)


def main(argv: Optional[List[str]] = None) -> int:
    p = argparse.ArgumentParser(prog="cdn-pvp-parser", description="CDN DayZ PvP log shipper")
    p.add_argument("--config", "-c", type=Path, default=default_config_path(),
                   help="path to config.yaml (default: next to the .exe)")
    p.add_argument("--verbose", "-v", action="store_true")
    p.add_argument("--version", action="store_true", help="print version and exit")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("run", help="run the agent (default)")
    sub.add_parser("test-config", help="validate config and list .ADM files found")
    sub.add_parser("ping", help="probe every server and enabled feed with an empty batch")
    sub.add_parser("log-dirs", help="print absolute log directories for the installer")

    args = p.parse_args(argv)
    if args.version:
        print(VERSION)
        return 0

    if not args.config.exists():
        print(f"Config file not found: {args.config}", file=sys.stderr)
        print("Copy config.example.yaml to config.yaml and edit it.", file=sys.stderr)
        return 2

    if args.cmd == "test-config":
        return cmd_test_config(args.config)
    if args.cmd == "log-dirs":
        try:
            cfg = load_config(args.config)
        except Exception as e:
            print(f"CONFIG ERROR: {e}", file=sys.stderr)
            return 2
        for server in cfg.servers:
            print(os.path.abspath(server.log_dir))
        return 0
    if args.cmd == "ping":
        return cmd_ping(args.config)

    # default: run
    cfg = load_config(args.config)
    setup_logging(cfg.agent.log_file, args.verbose)
    Agent(cfg).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
