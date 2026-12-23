"""
Reads the DayZ .ADM logs and sends kills, connects and player counts to the site.

One exe, one config.yaml. If the site is down everything waits on disk and gets
sent later. If a server restarts it picks up the new log by itself. Sending the
same thing twice is fine, the site skips duplicates.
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
from dataclasses import dataclass, field, asdict, replace
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlsplit
from typing import Deque, Dict, List, Literal, Optional, Tuple

# from requirements.txt
import requests
import yaml
import season_events
import season_windows

VERSION = "v0.4.3"

# The date is only in the file header, the log lines just have HH:MM:SS.
RE_HEADER = re.compile(
    r"AdminLog started on (?P<y>\d{4})-(?P<mo>\d{2})-(?P<d>\d{2}) at (?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2})"
)

# Population gets the count only. For season time we can use proof of presence.
RE_POPULATION = re.compile(
    r"^(\d{2}):(\d{2}):(\d{2}) \| (?:##### )?PlayerList log: (\d{1,4}) players?\s*$"
)
RE_TIME = re.compile(r"^(\d{2}):(\d{2}):(\d{2}) \| ")
RE_PRESENT = re.compile(
    r'^\d\d:\d\d:\d\d \| Player "[^"]+" \(id=([A-Za-z0-9_-]{43}=) pos=<[^>]*>\)\s*$'
)

# Player killed a player. "(DEAD)" can show up on either side, and melee kills
# say "with (MeleeFist)" with no distance.
RE_KILL = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r'(?:\s*\[HP: 0(?:\.\d+)?\])?'
    r' killed by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r' with (?P<weapon>(?:(?!\(id=|pos=<).)+?)(?: from (?P<dist>[\d.]+) meters)?\s*$'
)

# Player hit a player. Only used to work out headshots.
# Real logs have no space between ")" and "[HP:".
RE_HIT = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r'\s*\[HP: (?P<hp>[\d.]+)\] hit by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r' into (?P<zone>\S+)(?!.*(?:\(id=|pos=<))'
)

# AI killed a player. Counts as a death. We only send the faction, not the AI's name.
# Some groups have a name too, like group=38:"Kamar Zir".
RE_KILL_PLAYER_BY_AI = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r'(?:\s*\[HP: 0(?:\.\d+)?\])?'
    r' killed by AI "(?P<ainame>[^"]+)" \(group=(?P<group>\d+)(?::"[^"]*")? faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r' with (?P<weapon>(?:(?!\(id=|pos=<).)+?)(?: from (?P<dist>[\d.]+) meters)?\s*$'
)

# Player killed an AI. Counts as a kill, only the faction gets sent.
RE_KILL_AI_BY_PLAYER = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'AI "(?P<ainame>[^"]+)"(?:\s+\(DEAD\))? \(group=(?P<group>\d+)(?::"[^"]*")? faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r' killed by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r' with (?P<weapon>(?:(?!\(id=|pos=<).)+?)(?: from (?P<dist>[\d.]+) meters)?\s*$'
)

# AI hit a player, for headshots.
RE_HIT_PLAYER_BY_AI = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<victim>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<vid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r'\s*\[HP: (?P<hp>[\d.]+)\] hit by AI "(?P<ainame>[^"]+)" \(group=(?P<group>\d+)(?::"[^"]*")? faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r' into (?P<zone>\S+)(?!.*(?:\(id=|pos=<))'
)

# Player hit an AI, for headshots.
RE_HIT_AI_BY_PLAYER = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'AI "(?P<ainame>[^"]+)"(?:\s+\(DEAD\))? \(group=(?P<group>\d+)(?::"[^"]*")? faction="(?P<faction>[^"]+)" pos=<[^>]*>\)'
    r'(?:\s*\[HP: (?P<hp>[\d.]+)\])? hit by Player "(?P<killer>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<kid>[A-Za-z0-9_=-]+) pos=<[^>]*>\)'
    r' into (?P<zone>\S+)(?!.*(?:\(id=|pos=<))'
)

# Only "is connected", not "is connecting". pos=<...> shows up once they spawn in.
RE_CONNECT = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<name>[^"]+)" \(id=(?P<id>[A-Za-z0-9_=-]+)(?: pos=<[^>]*>)?\) is connected\s*$'
)

RE_DISCONNECT = re.compile(
    r'^(?P<h>\d{2}):(?P<mi>\d{2}):(?P<s>\d{2}) \| '
    r'Player "(?P<name>[^"]+)"(?:\s+\(DEAD\))? \(id=(?P<id>[A-Za-z0-9_=-]+)(?: pos=<[^>]*>)?\) has been disconnected\s*$'
)

# How long a hit still counts as the one that killed them.
HEADSHOT_WINDOW_SEC = 30
POPULATION_MAX_AGE_MS = 7 * 86400000
SEASON_FLUSH_SEC = 5
OUTBOX_MAX = 20000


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

    @property
    def season_url(self) -> str:
        return self.ingest_url.removesuffix("/api/pvp/ingest") + "/api/season/ingest"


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
    last_time: Optional[str] = None  # "HH:MM:SS", to spot midnight
    last_census: Optional[int] = None
    joins: int = 0
    leaves: int = 0


@dataclass
class ParserState:
    """Where we got to in each log file. Saved between runs."""
    files: Dict[str, FileState] = field(default_factory=dict)
    seasons: Dict[str, dict] = field(default_factory=dict)
    outbox: List[list] = field(default_factory=list)  # [server, summary], saved here before they hit the queue


def event_id(server_id: str, ts_ms: int, kind: str,
             a: str = "", b: str = "", c: str = "") -> str:
    raw = f"{server_id}|{ts_ms}|{kind}|{a}|{b}|{c}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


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
        ingest_key=str(web_raw["ingest_key"]).strip(),
        population_key=str(web_raw.get("population_key") or "").strip(),
        adm_clock=str(web_raw.get("adm_clock", "local")).lower(),
    )
    if not all(key.isascii() and key.isprintable() for key in (website.ingest_key, website.population_key)):
        raise ValueError("ingest keys can only have plain characters")
    if website.adm_clock not in ("local", "utc"):
        raise ValueError("website.adm_clock must be local or utc")
    endpoint = urlsplit(website.ingest_url)
    local_http = (endpoint.scheme == "http" and endpoint.hostname in ("localhost", "127.0.0.1", "::1")
                  and "@" not in endpoint.netloc)
    if not endpoint.hostname or (endpoint.scheme != "https" and not local_http):
        raise ValueError("website.ingest_url requires HTTPS outside localhost")
    if website.population_key:
        if website.population_key == website.ingest_key:
            raise ValueError("Population reporting requires a separate key")
        if endpoint.path != "/api/pvp/ingest" or endpoint.query or endpoint.fragment:
            raise ValueError("Population reporting requires the canonical /api/pvp/ingest URL")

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

    def positive_int(name: str, default: int) -> int:
        value = str(agent_raw.get(name, default)).strip()
        if not value.isdecimal() or int(value) < 1:
            raise ValueError(f"agent.{name} must be a positive integer")
        return int(value)

    agent = AgentCfg(
        poll_interval_sec=positive_int("poll_interval_sec", 5),
        batch_size=positive_int("batch_size", 200),
        state_file=str(agent_raw.get("state_file", "state.json")),
        queue_file=str(agent_raw.get("queue_file", "queue.jsonl")),
        log_file=str(agent_raw.get("log_file", "agent.log")),
        request_timeout_sec=positive_int("request_timeout_sec", 15),
    )
    if agent.batch_size > 1000:
        raise ValueError("agent.batch_size must be between 1 and 1000")

    return Config(website=website, servers=servers, agent=agent)


def season_path(path: Path) -> Path:
    return path.with_suffix(".season.json")


def load_seasons(path: Path, old: dict) -> Tuple[Dict[str, dict], List[list]]:
    """Own file, so bad season data can't lose the scoreboard's place. v0.4.0 kept it in the main one."""
    try:
        data = json.loads(season_path(path).read_text(encoding="utf-8")) if season_path(path).exists() else old
        seasons = {k: v for k, v in (data.get("seasons") or {}).items() if v["server"]}
        outbox = data.get("outbox") or []
        if not all(isinstance(server, str) and type(row["ts"]) is int for server, row in outbox):
            raise ValueError
        return seasons, outbox
    except Exception as e:
        logging.warning("Season progress unreadable, starting it fresh: %s", type(e).__name__)
        return {}, []


def save_seasons(path: Path, state: ParserState) -> None:
    path = season_path(path)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps({"seasons": state.seasons, "outbox": state.outbox}, separators=(",", ":")), encoding="utf-8")
    tmp.replace(path)


def load_state(path: Path) -> ParserState:
    if not path.exists():
        return ParserState()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        files = {k: FileState(**v) for k, v in data.get("files", {}).items()}
        seasons, outbox = load_seasons(path, data)
        return ParserState(files=files, seasons=seasons, outbox=outbox)
    except Exception as e:
        logging.warning("Failed to load state from %s, starting fresh: %s", path, e)
        return ParserState()


def save_state(path: Path, state: ParserState) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    payload = {"files": {k: asdict(v) for k, v in state.files.items()}}
    tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    tmp.replace(path)


def adm_timestamp(raw_ms: int, clock: str) -> int:
    """Log time to real time. Uses that day's offset, so daylight saving doesn't break it."""
    if clock == "utc":
        return raw_ms
    wall = datetime.fromtimestamp(raw_ms / 1000, timezone.utc).replace(tzinfo=None)
    return int(wall.timestamp() * 1000)


class AdmParser:
    """Reads one .ADM file bit by bit and keeps track of the date, even past midnight."""

    def __init__(self, server: ServerCfg, file_state: FileState):
        self.server = server
        self.state = file_state
        # Recent hits, newest first, to work out headshots.
        self._recent_hits: Deque[Tuple[int, str, str, str]] = deque(maxlen=500)

    def _parse_time(self, h: str, mi: str, s: str) -> Optional[int]:
        # Treat log time as UTC here. v0.2 did, and changing it would change every event ID.
        if not self.state.base_date:
            return None
        try:
            y, mo, d = self.state.base_date.split("-")
            # Went past midnight.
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
        # The ID we send for an AI, just the faction.
        return f"ai:{faction}"

    @staticmethod
    def _ai_hit_key(faction: str, group: str, ainame: str) -> str:
        # Only used in here to match hits to kills. Has the AI's name in it so two AI
        # from the same faction don't get mixed up.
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

        m = RE_HEADER.match(line)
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
            # Two AI from one faction can die in the same second, so mix in something
            # private to keep the event IDs different. The name itself never gets sent.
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


def discover_adm_files(server: ServerCfg) -> Optional[List[Path]]:
    log_dir = Path(server.log_dir)
    try:
        # Path.glob skips folders it can't read and says nothing.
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
            continue  # Log got swapped while we were looking.
        except PermissionError:
            logging.error("[%s] Permission denied reading log file: %s", server.id, path)
    return [path for _, path in sorted(files, key=lambda item: item[0])]


def check_population_clock(server: ServerCfg, clock: str, files: List[Path]) -> None:
    """Just a look at the headers. Doesn't mark anything as read."""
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
    """New lines since `offset`, and where to start next time."""
    try:
        size = path.stat().st_size
    except FileNotFoundError:
        return [], offset
    if size < offset:
        # File got smaller, so it was cleared or replaced. Start over.
        offset = 0
    if size == offset:
        return [], offset
    # Count bytes, not characters. Some mods write broken UTF-8 into the logs.
    with path.open("rb") as f:
        f.seek(offset)
        chunk = f.read(size - offset)
    complete = chunk.rfind(b"\n") + 1
    # Only a real newline ends an ADM record. Unicode separators can occur in chat.
    encoding = "utf-8-sig" if offset == 0 else "utf-8"
    lines = [s.rstrip("\r") for s in chunk[:complete].decode(encoding, errors="replace").split("\n")[:-1]]
    return lines, offset + complete


def quiet_days(server: ServerCfg, state: FileState, lines: List[str], touched: float, clock: str) -> Dict[int, int]:
    """Lines only have a time on them, so an empty server can lose whole days.
    The file's own date gives it away. Returns {line number: days to add before it}."""
    probe = AdmParser(server, replace(state))
    raw, times, days = None, [], {}
    for i, line in enumerate(lines):
        if RE_HEADER.match(line):
            probe.parse_line(line)
            raw, times = None, []
        match = RE_TIME.match(line)
        if not match or not probe.state.base_date:
            continue
        before, dated = probe.state.last_time, probe.state.base_date
        raw = probe._parse_time(*match.groups())
        if raw is None:
            continue
        h, m, s = map(int, (before or probe.state.last_time).split(":"))
        gap = raw // 1000 % 86400 - (h * 3600 + m * 60 + s)
        # The first thing after an empty day is always someone joining.
        if line.endswith((" is connecting", " is connected")):
            times.append((gap % 86400 if gap < -3600 else max(gap, 0), i, gap < -3600 and dated == probe.state.base_date))
    if raw is None or not times:
        return days
    missing = round((touched - adm_timestamp(raw, clock) / 1000) / 86400)
    if not 0 < missing <= 14:  # way off means someone copied the file
        return days
    for _, i, backwards in times:
        if backwards and missing:
            days[i] = 1
            missing -= 1
    if missing:
        i = max(times)[1]
        days[i] = days.get(i, 0) + missing
    return days


def add_days(state: FileState, days: int) -> None:
    state.base_date = (datetime.fromisoformat(state.base_date) + timedelta(days=days)).strftime("%Y-%m-%d")


class DiskQueue:
    """Stuff waiting to be sent, one batch per line."""

    def __init__(self, path: Path):
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def enqueue(self, server_id: str, events: List[dict]) -> None:
        if not events:
            return
        batch = {"serverId": server_id, "events": events}
        with self.path.open("ab+") as f:
            # Finish off a line that got cut short by a crash, or this one gets glued to it.
            if f.seek(0, 2):
                f.seek(-1, 2)
                if f.read(1) != b"\n":
                    f.write(b"\n")
            f.write(json.dumps(batch, separators=(",", ":")).encode() + b"\n")

    def rewrite(self, remaining: List[str]) -> None:
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        tmp.write_text("\n".join(remaining) + ("\n" if remaining else ""), encoding="utf-8")
        tmp.replace(self.path)


class Shipper:
    def __init__(self, cfg: Config, queue: DiskQueue, population: bool = False, season: bool = False):
        self.cfg = cfg
        self.queue = queue
        self.population = population
        self.season = season
        self.url = cfg.website.population_url if population else cfg.website.ingest_url
        if season:
            self.url = cfg.website.season_url
        self.session = requests.Session()
        self.session.headers.update({
            "X-Ingest-Key": cfg.website.population_key if population else cfg.website.ingest_key,
            "Content-Type": "application/json",
            "User-Agent": f"cdn-pvp-parser/{VERSION}",
        })
        self.stopping = lambda: False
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

    def _post(self, server_id: str, events: List[dict]) -> Literal["done", "retry", "forbidden", "invalid"]:
        self._retry_after = 0.0
        body = json.dumps({"serverId": server_id, "events": events}, separators=(",", ":"))
        try:
            r = self.session.post(
                self.url,
                data=body,
                allow_redirects=False,
                timeout=min(5, self.cfg.agent.request_timeout_sec) if self.season else self.cfg.agent.request_timeout_sec,
            )
        except requests.RequestException as e:
            # Not the message, it can have the key in it.
            logging.warning("ingest network error: %s", type(e).__name__)
            return "retry"
        if not 200 <= r.status_code < 300:
            if self.season and r.status_code in (400, 413, 422):
                logging.error("[%s] Season batch refused (%s), isolating for retry", server_id, r.status_code)
                return "invalid"
            if not self.season and 400 <= r.status_code < 500 and r.status_code not in (401, 403, 404, 408, 429):
                # Won't ever work, like a wrong server ID. Retrying would hold up every other server.
                logging.error("[%s] ingest %s (dropping)", server_id, r.status_code)
                return "done"
            self._retry_after = self._retry_seconds(r.headers.get("Retry-After", ""))
            if r.status_code == 403:
                return "forbidden"
            logging.error("%s returned %s, queued for retry", self.url, r.status_code)
            return "retry"
        try:
            payload = r.json()
        except ValueError:
            payload = None
        accepted = payload.get("accepted") if isinstance(payload, dict) else None
        # All duplicates is fine. Python counts True as a number though, so check for that.
        if type(accepted) is not int or not 0 <= accepted <= len(events):
            logging.error("Invalid acknowledgement from ingest endpoint")
            return "retry"
        if self.season:
            duplicates = payload.get("duplicates", 0)
            if (type(duplicates) is not int or accepted + duplicates != len(events)
                    or payload.get("rejected", 0) != 0):
                logging.error("Incomplete acknowledgement from season ingest")
                return "retry"
        other = [n if type(n) is int else "?" for n in (payload.get("duplicates", 0), payload.get("rejected", 0))]
        logging.info("[%s] accepted=%s dup=%s rej=%s", server_id, accepted, *other)
        return "done"

    def ship(self, server_id: str, events: List[dict]) -> None:
        # Always queue first so nothing gets lost if the upload dies halfway.
        self.queue.enqueue(server_id, events)
        self.flush()

    def flush(self) -> None:
        """Go through the queue, but don't touch the file until we're done with all of it."""
        if not self.queue.path.exists():
            return
        started = time.monotonic()
        sent_ok = started >= self._retry_at
        now = time.time()
        if not sent_ok and (not (self.population or self.season) or now < self._prune_at):
            return
        cutoff = int(now * 1000) - POPULATION_MAX_AGE_MS
        self._prune_at = now + (3600 if self.season else 60)
        with self.queue.path.open("r", encoding="utf-8", errors="replace") as f:
            lines = f.readlines()
        changed = False
        remaining: List[str] = []
        expired = 0
        for line in lines:
            stripped = line.strip()
            if not stripped:
                continue
            if not sent_ok and not (self.population or self.season):
                remaining.append(stripped)
                continue
            try:
                batch = json.loads(stripped)
                events = batch["events"]
                timed = self.population or self.season
                if not isinstance(batch["serverId"], str) or not events or any(
                        not isinstance(e, dict) or (timed and type(e["ts"]) is not int) for e in events):
                    raise ValueError
            except (ValueError, TypeError, KeyError):
                logging.warning("dropping malformed queue line")
                continue
            if self.population or self.season:
                if self.season:
                    fresh = [event for event in events if season_expiry(event["ts"]) > now]
                else:
                    fresh = [event for event in events if event["ts"] >= cutoff]
                expired += len(events) - len(fresh)
                if not fresh:
                    continue
                if len(fresh) != len(events):
                    batch["events"] = fresh
                    stripped = json.dumps(batch, separators=(",", ":"))
            server_id = batch["serverId"]
            failures, retry_at = self._forbidden.get(server_id, (0, 0.0))
            # A slow upload can run past the retry time. Still don't jump ahead of a batch that's waiting.
            # Seasons can have days to catch up on. A bit per round, so the scoreboard never waits on them.
            enough = self.stopping() or (self.season and time.monotonic() - started > SEASON_FLUSH_SEC)
            if not sent_ok or enough or started < retry_at or (self.season and now < batch.get("retryAt", 0)):
                remaining.append(stripped)
                continue
            result = self._post(server_id, batch["events"])
            if result == "invalid":
                # Bisect a refused batch. Keep even a single bad row on disk,
                # but let unrelated uploads pass while an operator fixes it.
                events = batch["events"]
                size = max(1, (len(events) + 1) // 2)
                delay = 3600 if len(events) == 1 else 30
                for start in range(0, len(events), size):
                    remaining.append(json.dumps(dict(serverId=server_id, events=events[start:start+size],
                                                     retryAt=now + delay), separators=(",", ":")))
                changed = True
            elif result == "forbidden":
                remaining.append(stripped)
                if not failures:
                    logging.error("[%s] %s ingest 403: server not allowed for this key. "
                                  "Check the machine key. Batches queued for retry.",
                                  server_id, "Season" if self.season else "Population" if self.population else "PvP")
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
            logging.warning("Expired %d queued %s summaries", expired, "season" if self.season else "population")
        if changed or expired or len(remaining) != len(lines):
            self.queue.rewrite(remaining)


def season_expiry(ts: int) -> float:
    """First of the month, 13 months after this season ends. Same as season-calendar.ts."""
    return season_windows.bounds(ts)[1] / 1000


def season_source(line: str, clock: str) -> Optional[int]:
    header = RE_HEADER.match(line)
    if header:
        try:
            stamp = datetime(*map(int, header.groups()), tzinfo=timezone.utc)
            return adm_timestamp(int(stamp.timestamp()) * 1000, clock)
        except (ValueError, OverflowError, OSError):
            pass
    return None


class Agent:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.state_path = Path(cfg.agent.state_file)
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        self.state = load_state(self.state_path)
        self.queue = DiskQueue(Path(cfg.agent.queue_file))
        self.shipper = Shipper(cfg, self.queue)
        self.season = None
        if urlsplit(cfg.website.ingest_url).path == "/api/pvp/ingest" and cfg.website.ingest_url.endswith("/api/pvp/ingest"):
            self.season = Shipper(cfg, DiskQueue(self.queue.path.with_suffix(".season.jsonl")), season=True)
        self.population = None
        if cfg.website.population_key:
            queue_path = self.queue.path.with_suffix(".population.jsonl")
            self.population = Shipper(cfg, DiskQueue(queue_path), population=True)
        self.parsers: Dict[str, AdmParser] = {}  # keyed by file path
        self._stop = False
        for shipper in (self.shipper, self.population, self.season):
            if shipper:
                shipper.stopping = lambda: self._stop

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
        clock = self.cfg.website.adm_clock
        now = int(time.time() * 1000)
        events: List[dict] = []
        samples: List[dict] = []
        summaries: List[dict] = []
        cutoff = now - POPULATION_MAX_AGE_MS
        for path in adm_files or []:
            fs = self.state.files.get(str(path))
            offset = fs.offset if fs else 0
            try:
                lines, new_offset = read_new_lines(path, offset)
                touched = path.stat().st_mtime
            except FileNotFoundError:
                continue
            except PermissionError:
                logging.error("[%s] Permission denied reading log file: %s", server.id, path)
                continue
            if not lines and offset == new_offset:
                continue
            parser = self._get_parser(server, path)
            replay = self.state.seasons.setdefault(str(path), {"server": server.id}) if self.season else None
            if replay is not None and offset and not replay.get("source"):
                # Upgrading from v0.3.1. Keep the old scoreboard offset.
                try:
                    with path.open(encoding="utf-8-sig", errors="replace") as log:
                        for _ in range(8):
                            source = season_source(log.readline(4096), clock)
                            if source:
                                replay["source"] = source
                                break
                except OSError:
                    logging.warning("[%s] Season header unavailable", server.id)
            skipped = quiet_days(server, parser.state, lines, touched, clock)
            for i, line in enumerate(lines):
                if i in skipped:
                    add_days(parser.state, skipped[i])
                if replay is not None:
                    try:
                        self._season_line(parser, replay, line, summaries)
                    except Exception:
                        # Seasons are the extra. Skip this one and keep the scoreboard going.
                        logging.exception("[%s] season tracking reset", server.id)
                        self.state.seasons.pop(str(path), None)
                        replay = None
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

            # The site takes 1000 max at once.
            while len(events) >= self.cfg.agent.batch_size:
                chunk = events[: self.cfg.agent.batch_size]
                events = events[self.cfg.agent.batch_size:]
                self.shipper.ship(server.id, chunk)

        if events:
            self.shipper.ship(server.id, events)
        if self.population:
            for start in range(0, len(samples), 96):
                self.population.queue.enqueue(server.id, samples[start:start+96])
        if self.season:
            # Also close the last window if the file stopped growing or rotated.
            for key, replay in list(self.state.seasons.items()):
                if replay["server"] != server.id:
                    continue
                try:
                    # A slightly slow server clock must not erase a hit between polls.
                    watermark = max(replay.get("last", 0), now - 300000)
                    self._due_deaths(replay, watermark, summaries)
                    summaries.extend(season_windows.flush(replay.setdefault("windows", {}), now))
                    season_events.prune(replay.setdefault("evidence", {}), watermark)
                    if now - (replay.get("last") or replay.get("source") or 0) > 86400000:
                        del self.state.seasons[key]
                except Exception:
                    logging.exception("[%s] season tracking reset", server.id)
                    self.state.seasons.pop(key, None)
            self.state.outbox.extend([server.id, row] for row in summaries)

    def _queue_seasons(self) -> None:
        """Runs after the state is saved. A crash in here just sends the same summaries twice, and the site skips those."""
        outbox, now = self.state.outbox, time.time()
        done = 0
        while done < len(outbox):
            # Bound the body even if someone used every weapon on the same day.
            server_id, batch, size, end = outbox[done][0], [], 0, done
            while end < len(outbox) and outbox[end][0] == server_id and len(batch) < 32:
                row = outbox[end][1]
                length = len(json.dumps(row)) + 1
                if batch and size + length > 240_000:
                    break
                end += 1
                if season_expiry(row["ts"]) > now:
                    batch.append(row)
                    size += length
            try:
                self.season.queue.enqueue(server_id, batch)
            except OSError as e:
                logging.error("Season queue can't be written, trying again next round: %s", type(e).__name__)
                break
            done = end
        del outbox[:done]
        if len(outbox) > OUTBOX_MAX:
            logging.error("Dropping %d old season summaries", len(outbox) - OUTBOX_MAX)
            del outbox[:-OUTBOX_MAX]

    @staticmethod
    def _due_deaths(replay: dict, now: int, summaries: List[dict], line: str = "") -> None:
        pending = replay.get("pending")
        if pending:
            for at, death in season_events.due_deaths(replay["evidence"], pending, now, line):
                summaries.extend(season_windows.add(replay.setdefault("windows", {}), replay["source"], at, [death]))

    def _season_line(self, parser: AdmParser, replay: dict, line: str, summaries: List[dict]) -> None:
        clock = self.cfg.website.adm_clock
        if RE_HEADER.match(line):
            self._due_deaths(replay, 10**15, summaries)
            if replay.get("windows"):
                summaries.extend(season_windows.flush(replay["windows"], 10**15))
            replay.clear()
            replay.update(server=parser.server.id, source=season_source(line, clock))
            return
        match = RE_TIME.match(line)
        if not match or not replay.get("source"):
            return
        raw = parser._parse_time(*match.groups())
        if raw is None:
            return
        ts = adm_timestamp(raw, clock)
        if ts < replay["source"] or ts < 0:
            return
        replay["last"] = max(ts, replay.get("last", 0))
        self._due_deaths(replay, ts, summaries, line)
        census = RE_POPULATION.fullmatch(line)
        if census:
            replay["list"] = min(1000, int(census[4]))
            return
        entry = RE_PRESENT.fullmatch(line) if replay.get("list") else None
        if entry:
            replay["list"] -= 1
            observations = [(entry[1], "present", {})]
        else:
            # A name we can't read only skips that player, not the rest of the list.
            if line.endswith("#####"):
                replay["list"] = 0
            observations = season_events.observe(replay.setdefault("evidence", {}), line, ts,
                                                 replay.setdefault("pending", {}))
        if observations:
            summaries.extend(season_windows.add(replay.setdefault("windows", {}), replay["source"], ts, observations))

    def _checkpoint(self) -> None:
        try:
            for server in self.cfg.servers:
                if self._stop:
                    break
                self._scan_server(server)
        except Exception:
            # A failed enqueue must not advance the in-memory file offset.
            # Anything already queued can safely be replayed.
            self.state = load_state(self.state_path)
            self.parsers.clear()
            raise
        try:
            save_state(self.state_path, self.state)
        except OSError as e:
            # Antivirus can hold the file for a second. We still know our place, so don't go back and send it all again.
            logging.error("Progress not saved, trying again next round: %s", type(e).__name__)
            return
        if self.season:
            try:
                save_seasons(self.state_path, self.state)
                self._queue_seasons()
            except Exception as e:
                logging.error("Season progress not saved, trying again next round: %s", type(e).__name__)

    def run(self) -> None:
        signal.signal(signal.SIGINT, self.stop)
        signal.signal(signal.SIGTERM, self.stop)
        logging.info("agent %s starting (%d servers)", VERSION, len(self.cfg.servers))
        for server in self.cfg.servers:
            files = discover_adm_files(server)
            if files:
                check_population_clock(server, self.cfg.website.adm_clock, files)
        # Send anything left over from last time first.
        self.shipper.flush()
        while not self._stop:
            try:
                self._checkpoint()
                self.shipper.flush()
                if self.population:
                    self.population.flush()
                if self.season:
                    self.season.flush()
            except Exception:
                logging.exception("scan cycle failed")
            for _ in range(self.cfg.agent.poll_interval_sec * 10):
                if self._stop:
                    break
                time.sleep(0.1)
        save_state(self.state_path, self.state)
        if self.season:
            save_seasons(self.state_path, self.state)
        logging.info("agent stopped cleanly")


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


def default_config_path() -> Path:
    """Next to the exe, or the current folder if you run the .py."""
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
    # Show every result. A wrong key matters most, then connection problems.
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
