"""Synthetic ADM input only. Never contacts a DayZ server or the website."""
import io
import json
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from email.utils import formatdate
from pathlib import Path
from unittest.mock import Mock, patch

import requests

from parser import (Agent, AgentCfg, Config, ServerCfg, WebsiteCfg, cmd_ping,
                    cmd_test_config, load_config, main, save_state)


class PopulationTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.log = root / "synthetic.ADM"
        self.server = ServerCfg("namalsk", "Namalsk", str(root), 60)
        self.config = Config(
            WebsiteCfg("https://example.invalid/api/pvp/ingest", "pvp", "population", "utc"),
            [self.server],
            AgentCfg(state_file=str(root / "state.json"), queue_file=str(root / "queue.jsonl")),
        )
        self.log.write_text("AdminLog started on 2026-01-01 at 23:50:00\n"
                            "23:55:00 | ##### PlayerList log: 0 players\n"
                            '23:56:00 | Player "Private" (id=abc) is connected\n')

    def scan(self):
        agent = Agent(self.config)
        agent.shipper.ship = Mock()
        with patch("parser.time.time", return_value=1767315600):
            agent._scan_server(self.server)
        save_state(agent.state_path, agent.state)
        return agent

    def test_restart_midnight_and_privacy(self):
        agent = self.scan()
        self.assertEqual(agent.shipper.ship.call_args.args[1][0]["kind"], "connect")
        with self.log.open("a") as log:
            log.write('23:58:00 | Player "Private" (id=abc pos=<1,2,3>) has been disconnected\n'
                      "00:00:00 | ##### PlayerList log: 0 players\n"
                      "00:15:00 | ##### PlayerList log: 1 player\n")
        agent = self.scan()
        self.assertEqual(agent.shipper.ship.call_args.args[1][0]["kind"], "disconnect")
        queue = agent.population.queue.path.read_text()
        rows = [s for line in queue.splitlines() for s in json.loads(line)["events"]]
        self.assertEqual(rows, [
            dict(ts=1767311700000, players=0, capacity=60),
            dict(ts=1767312000000, players=0, capacity=60, joins=1, leaves=1),
            dict(ts=1767312900000, players=1, capacity=60),
        ])
        self.assertEqual(self.scan().population.queue.path.read_text(), queue)

    def test_clock_validated_without_population(self):
        config = {"website": {"ingest_url": self.config.website.ingest_url, "ingest_key": "pvp"},
                  "servers": [vars(self.server)]}
        with patch("parser.yaml.safe_load", return_value=config):
            self.assertEqual(load_config(Path(__file__)).website.adm_clock, "local")
            config["website"]["adm_clock"] = "invalid"
            with self.assertRaisesRegex(ValueError, "adm_clock"):
                load_config(Path(__file__))

    def test_pvp_requires_https_except_for_local_http(self):
        web = {"ingest_key": "pvp"}
        with patch("parser.yaml.safe_load", return_value={"website": web, "servers": [vars(self.server)]}):
            for host in ("https://example.invalid", "http://localhost:3000", "http://127.0.0.1", "http://[::1]"):
                web["ingest_url"] = host + "/api/pvp/ingest"
                self.assertEqual(load_config(Path(__file__)).website.ingest_url, web["ingest_url"])
            for host in ("http://example.invalid", "http://localhost.example.invalid", "ftp://localhost",
                         "http://example.invalid\\@localhost", "https://"):
                web["ingest_url"] = host + "/api/pvp/ingest"
                with self.subTest(host=host), self.assertRaisesRegex(ValueError, "HTTPS"):
                    load_config(Path(__file__))

    def test_agent_limits(self):
        config = {"website": vars(self.config.website), "servers": [vars(self.server)]}
        with patch("parser.yaml.safe_load", return_value=config):
            for size in (1, 1000):
                config["agent"] = {"batch_size": size}
                self.assertEqual(load_config(Path(__file__)).agent.batch_size, size)
            for field, values in [("batch_size", [0, -1, 1001, 1.5, True]),
                                  ("poll_interval_sec", [0, -1]), ("request_timeout_sec", [0, -1])]:
                for value in values:
                    config["agent"] = {field: value}
                    with self.subTest(field=field, value=value), self.assertRaisesRegex(ValueError, field):
                        load_config(Path(__file__))

    def test_pvp_queue_requires_an_integer_acknowledgement(self):
        feed = Agent(self.config).shipper
        feed.queue.enqueue("namalsk", [{"id": "test"}])
        original = feed.queue.path.read_bytes()
        for status, body in [(200, "not JSON"), (200, "[]"), (200, "{}"), (200, '{"accepted":true}'),
                             (200, '{"accepted":"1"}'), (200, '{"accepted":0.5}'), (200, '{"accepted":-1}'),
                             (200, '{"accepted":2}')]:
            response = requests.Response()
            response.status_code = status
            response._content = body.encode()
            feed = Agent(self.config).shipper
            feed.queue.path.write_bytes(original)
            feed.session.post = Mock(return_value=response)
            with self.subTest(status=status, body=body):
                feed.flush()
                self.assertEqual(feed.queue.path.read_bytes(), original)
        feed = Agent(self.config).shipper
        feed.session.post = Mock(return_value=Mock(status_code=200, json=lambda: {"accepted": 0, "duplicates": 1}))
        feed.flush()
        self.assertFalse(feed.queue.path.read_bytes())

    def test_permanently_refused_batch_does_not_block_other_servers(self):
        for population in (False, True):
            for status in (400, 413):
                agent = Agent(self.config)
                feed = agent.population if population else agent.shipper
                now = int(time.time() * 1000)
                feed.queue.enqueue("retired", [{"id": "a", "ts": now}])
                feed.queue.enqueue("namalsk", [{"id": "b", "ts": now}])
                feed.session.post = Mock(side_effect=[Mock(status_code=status, text="refused", headers={}),
                                                      Mock(status_code=200, json=lambda: {"accepted": 1})])
                with self.subTest(population=population, status=status):
                    feed.flush()
                    self.assertEqual(feed.session.post.call_count, 2)
                    self.assertFalse(feed.queue.path.read_bytes())

    def test_population_retries_an_invalid_accepted_count(self):
        feed = Agent(self.config).population
        feed.session.post = Mock(return_value=Mock(status_code=200, json=lambda: {"accepted": False}))
        with patch("parser.time.time", return_value=1767315600):
            feed.ship("namalsk", [{"ts": 1767311700000}])
        self.assertTrue(feed.queue.path.read_bytes())

    def test_spring_forward_and_utc_use_the_same_clock_for_both_feeds(self):
        class EasternTime(datetime):
            def timestamp(self):
                zone = self.tzinfo or timezone(timedelta(hours=-5 if self.hour < 2 else -4))
                return datetime.timestamp(self.replace(tzinfo=zone))

        self.log.write_text("AdminLog started on 2026-03-08 at 01:50:00\n"
                            "01:55:00 | PlayerList log: 0 players\n"
                            '01:56:00 | Player "A" (id=a) is connected\n'
                            '03:00:00 | Player "A" (id=a) has been disconnected\n'
                            "03:00:00 | PlayerList log: 0 players\n")
        at = int(datetime(2026, 3, 8, 7, tzinfo=timezone.utc).timestamp()) * 1000
        with patch("parser.datetime", EasternTime), patch("parser.time.time", return_value=at / 1000):
            for clock in ("local", "utc"):
                self.config.website.adm_clock = clock
                agent = Agent(self.config)
                agent.shipper.ship = Mock()
                agent.population.queue.enqueue = Mock()
                agent._scan_server(self.server)
                events = agent.shipper.ship.call_args.args[1]
                samples = agent.population.queue.enqueue.call_args.args[1]
                if clock == "local":
                    self.assertEqual([e["ts"] for e in events], [at - 240000, at])
                    self.assertEqual([s["ts"] for s in samples], [at - 300000, at])
                    self.assertEqual((samples[1]["joins"], samples[1]["leaves"]), (1, 1))
                    ids = [e["id"] for e in events]
                else:
                    self.assertEqual([e["ts"] for e in events], [at - 18240000, at - 14400000])
                    self.assertEqual([s["ts"] for s in samples], [at - 18300000, at - 14400000])
                    self.assertNotIn("joins", samples[1])
                    self.assertEqual([e["id"] for e in events], ids)

    @patch("parser.time.time", return_value=1767315600)
    @patch("parser.time.monotonic", return_value=100)
    def test_retry_keeps_population_separate(self, clock, wall):
        agent = self.scan()
        feed = agent.population
        self.assertEqual(feed.url, "https://example.invalid/api/population/ingest")
        self.assertEqual(feed.session.headers["X-Ingest-Key"], "population")
        self.assertEqual(agent.shipper.session.headers["X-Ingest-Key"], "pvp")
        feed.session.post = Mock(side_effect=[Mock(status_code=503, text="offline", headers={"Retry-After": "120"}),
                                             Mock(status_code=200, json=lambda: {"accepted": 1})])
        feed.flush()
        self.assertTrue(feed.queue.path.read_text())
        clock.return_value = 219
        feed.flush()
        self.assertEqual(feed.session.post.call_count, 1)
        agent.shipper.session.post = Mock(return_value=Mock(status_code=200, json=lambda: {"accepted": 1}))
        agent.shipper.queue.enqueue("namalsk", [{"id": "test"}])
        agent.shipper.flush()
        self.assertFalse(agent.shipper.queue.path.read_text())
        clock.return_value = 220
        feed.flush()
        self.assertFalse(feed.queue.path.exists() and feed.queue.path.read_text())

    @patch("parser.time.monotonic", return_value=0)
    def test_backoff_grows_caps_and_resets(self, clock):
        feed = Agent(self.config).shipper
        error = lambda code: Mock(status_code=code, text="retry", headers={})
        ok = Mock(status_code=200, json=lambda: {"accepted": 1})
        feed.session.post = Mock(side_effect=[error(code) for code in (401, 408, 404, 429, 503, 302)]
                                 + [error(503)] * 5 + [ok, error(503)])
        feed.ship("namalsk", [{"id": "a"}])
        for attempt in range(11):
            start = clock.return_value
            delay = min(10 * 2 ** attempt, 900)
            clock.return_value = start + delay / 2
            feed.flush()
            self.assertEqual(feed.session.post.call_count, attempt + 1)
            clock.return_value = start + delay
            feed.flush()
            self.assertEqual(feed.session.post.call_count, attempt + 2)
        self.assertFalse(feed.queue.path.read_text())
        feed.ship("namalsk", [{"id": "b"}])
        clock.return_value += 10
        feed.session.post.side_effect = [ok]
        feed.flush()
        self.assertFalse(feed.queue.path.read_text())

    @patch("parser.random.uniform", side_effect=lambda low, high: high)
    @patch("parser.time.monotonic", return_value=0)
    def test_forbidden_retries_only_that_server_in_order(self, clock, jitter):
        feed = Agent(self.config).shipper
        for server, event in [("deerisle", "a"), ("namalsk", "b"), ("deerisle", "c")]:
            feed.queue.enqueue(server, [{"id": event}])
        denied = Mock(status_code=403, headers={})
        ok = Mock(status_code=200, json=lambda: {"accepted": 1})
        feed.session.post = Mock(side_effect=[denied, ok, ok, denied, ok, ok])
        with self.assertLogs(level="ERROR") as logs:
            feed.flush()
            clock.return_value = 1
            feed.ship("namalsk", [{"id": "d"}])
            self.assertEqual(feed.session.post.call_count, 3)
            for clock.return_value, attempts in [(10, 4), (29, 4), (30, 6)]:
                feed.flush()
                self.assertEqual(feed.session.post.call_count, attempts)
        self.assertEqual(len(logs.output), 1)
        self.assertIn("deerisle", logs.output[0])
        self.assertIn("403", logs.output[0])
        self.assertEqual([json.loads(c.kwargs["data"])["events"][0]["id"]
                          for c in feed.session.post.call_args_list], list("abdaac"))
        self.assertFalse(feed.queue.path.read_text())

    def test_interrupted_flush_keeps_original_queue_for_replay(self):
        feed = Agent(self.config).shipper
        for i, server in enumerate(["deerisle", "namalsk", "deerisle", "sakhal"]):
            feed.queue.enqueue(server, [{"id": str(i)}])
        original = feed.queue.path.read_bytes()
        ok = Mock(status_code=200, json=lambda: {"accepted": 1})
        feed.session.post = Mock(side_effect=[Mock(status_code=403, headers={}), ok, KeyboardInterrupt])
        with self.assertRaises(KeyboardInterrupt):
            feed.flush()
        self.assertEqual(feed.queue.path.read_bytes(), original)
        restarted = Agent(self.config).shipper
        restarted.session.post = Mock(return_value=ok)
        restarted.flush()
        self.assertEqual([json.loads(c.kwargs["data"])["events"][0]["id"]
                          for c in restarted.session.post.call_args_list], list("0123"))
        self.assertFalse(restarted.queue.path.read_text())

    @patch("parser.time.monotonic", return_value=0)
    def test_slow_flush_cannot_pass_a_forbidden_population_batch(self, clock):
        feed = Agent(self.config).population
        now = int(datetime.now(timezone.utc).timestamp()) * 1000
        for i, server in enumerate(["deerisle", "namalsk", "deerisle", "sakhal"]):
            feed.queue.enqueue(server, [{"ts": now + i}])

        def post(url, **kwargs):
            server = json.loads(kwargs["data"])["serverId"]
            if server == "namalsk":
                clock.return_value = 60
                return Mock(status_code=200, json=lambda: {"accepted": 1})
            return Mock(status_code=403, headers={"Retry-After": "45"})

        feed.session.post = Mock(side_effect=post)
        feed.flush()
        self.assertEqual([json.loads(c.kwargs["data"])["serverId"] for c in feed.session.post.call_args_list],
                         ["deerisle", "namalsk", "sakhal"])
        feed.session.post = Mock(return_value=Mock(status_code=200, json=lambda: {"accepted": 1}))
        feed.flush()
        self.assertEqual([json.loads(c.kwargs["data"])["events"][0]["ts"] for c in feed.session.post.call_args_list],
                         [now, now + 2])
        self.assertEqual(json.loads(feed.queue.path.read_text())["serverId"], "sakhal")

    @patch("parser.time.time", return_value=1767315600)
    @patch("parser.time.monotonic", return_value=0)
    def test_retry_http_date_and_expiry_including_blocked_tail(self, clock, wall):
        feed = Agent(self.config).population
        cutoff = (wall.return_value - 7 * 86400) * 1000
        feed.queue.enqueue("namalsk", [{"ts": cutoff - 1}, {"ts": cutoff + 200000}])
        feed.queue.enqueue("namalsk", [{"ts": cutoff - 1}, {"ts": cutoff + 60000}])
        feed.session.post = Mock(side_effect=[
            Mock(status_code=429, headers={"Retry-After": formatdate(wall.return_value + 120, usegmt=True)}),
            Mock(status_code=200, json=lambda: {"accepted": 1, "rejected": 0}),
        ])
        feed.flush()
        self.assertEqual(json.loads(feed.session.post.call_args.kwargs["data"])["events"], [{"ts": cutoff + 200000}])
        wall.return_value += 90
        clock.return_value = 90
        feed.flush()
        self.assertEqual(feed.session.post.call_count, 1)
        self.assertEqual(len(feed.queue.path.read_text().splitlines()), 1)
        clock.return_value = 120
        feed.flush()
        self.assertFalse(feed.queue.path.read_text())

    def test_clock_warning_uses_latest_header_across_midnight(self):
        self.config.website.population_key = ""
        with self.log.open("a") as log:
            log.write("00:00:00 | ##### PlayerList log: 0 players\n")
        with patch("parser.load_config", return_value=self.config), patch("parser.time.time") as clock:
            clock.return_value = 1767312300
            with self.assertNoLogs(level="ERROR"):
                cmd_test_config(Path("unused"))
            for clock.return_value in [1767312301, 1767311699]:
                with self.assertLogs(level="ERROR") as logs:
                    cmd_test_config(Path("unused"))
                self.assertIn("adm_clock", logs.output[0])
        agent = Agent(self.config)
        agent.stop()
        with patch("parser.signal.signal"), patch("parser.time.time", return_value=1767312301):
            with self.assertLogs(level="ERROR"):
                agent.run()
        self.log.write_text("AdminLog started on 2026-01-01 at 23:50:00\n")
        with patch("parser.load_config", return_value=self.config), self.assertNoLogs(level="WARNING"):
            cmd_test_config(Path("unused"))

    def test_split_line_and_rotation(self):
        self.log.write_bytes(self.log.read_bytes() + b"bad byte \xff\n00:00:00 | ##### PlayerList log: 3 pla")
        agent = self.scan()
        self.assertEqual(len(agent.population.queue.path.read_text().splitlines()), 1)
        with self.log.open("ab") as log:
            log.write(b"yers\r\n")
        agent = self.scan()
        row = json.loads(agent.population.queue.path.read_text().splitlines()[-1])["events"][0]
        self.assertEqual(row, dict(ts=1767312000000, players=3, capacity=60, joins=1, leaves=0))
        self.log.write_text("AdminLog started on 2026-01-02 at 00:01:00\n"
                            "00:05:00 | ##### PlayerList log: 1 player\n")
        agent = self.scan()
        row = json.loads(agent.population.queue.path.read_text().splitlines()[-1])["events"][0]
        self.assertNotIn("joins", row)

    def test_disabled(self):
        self.config.website.population_key = ""
        agent = self.scan()
        self.assertIsNone(agent.population)
        agent.shipper.ship.assert_called_once()

    def test_unreadable_directory_and_file_do_not_stop_scanning(self):
        folder = self.log.parent / "restricted"
        folder.mkdir()
        denied = ServerCfg("deerisle", "Denied", str(folder))
        self.config.servers.insert(0, denied)
        blocked = self.log.parent / "blocked.ADM"
        blocked.touch()
        original = Path.iterdir

        def listing(path):
            if path == folder:
                raise PermissionError("no listing")
            return original(path)

        def read(path, offset):
            if path == blocked:
                raise PermissionError("no access")
            return self.log.read_text().splitlines(), self.log.stat().st_size

        agent = Agent(self.config)
        agent.shipper.ship = Mock()
        with patch.object(Path, "iterdir", listing), patch("parser.read_new_lines", read), self.assertLogs(level="ERROR") as logs:
            for server in self.config.servers:
                agent._scan_server(server)
        self.assertTrue(any("deerisle" in line and "restricted" in line for line in logs.output))
        self.assertTrue(any("namalsk" in line and "blocked.ADM" in line for line in logs.output))
        self.assertEqual(agent.shipper.ship.call_args.args[0], "namalsk")
        self.assertNotIn(str(blocked), agent.state.files)

    def test_ping_checks_every_server_and_feed_without_redirects(self):
        self.config.servers.append(ServerCfg("deerisle", "Deer Isle", "logs"))
        results = [Mock(status_code=code, text="private response") for code in (403, 400, 401, 200)]
        out = io.StringIO()
        with patch("parser.load_config", return_value=self.config), redirect_stdout(out), \
                patch("parser.requests.Session.post", autospec=True, side_effect=results) as post:
            self.assertEqual(cmd_ping(Path("unused")), 4)
        lines = out.getvalue().splitlines()
        self.assertEqual(len(lines), 4)
        for error in ("wrong key", "key belongs to the other machine", "wrong id"):
            self.assertIn(error, out.getvalue().lower())
        self.assertNotIn("private response", out.getvalue())
        probes = []
        for call, line in zip(post.call_args_list, lines):
            session, url = call.args
            body = call.kwargs["json"]
            self.assertEqual(body["events"], [])
            self.assertFalse(call.kwargs["allow_redirects"])
            feed = url.split("/")[-2]
            self.assertIn(feed, line.lower())
            self.assertIn(body["serverId"], line)
            self.assertEqual(session.headers["X-Ingest-Key"], feed)
            probes.append((feed, body["serverId"]))
        self.assertCountEqual(probes, [(feed, s.id) for feed in ("population", "pvp") for s in self.config.servers])

    def test_ping_exit_codes_without_population(self):
        self.config.website.population_key = ""
        with patch("parser.load_config", return_value=self.config):
            for status, code in [(200, 0), (401, 4), (403, 5), (400, 5), (302, 5), (None, 3)]:
                result = Mock(status_code=status, text="") if status else requests.ConnectionError()
                out = io.StringIO()
                with self.subTest(status=status), redirect_stdout(out), \
                        patch("parser.requests.Session.post", side_effect=[result]):
                    self.assertEqual(cmd_ping(Path("unused")), code)
                    self.assertEqual(len(out.getvalue().splitlines()), 1)

    def test_log_dirs_stdout_is_only_absolute_paths(self):
        self.config.servers.append(ServerCfg("deerisle", "Deer Isle", "folder with spaces"))
        out = io.StringIO()
        with patch("parser.load_config", return_value=self.config), redirect_stdout(out):
            self.assertEqual(main(["--config", __file__, "log-dirs"]), 0)
        self.assertEqual(out.getvalue().splitlines(), [self.server.log_dir, str(Path.cwd() / "folder with spaces")])


if __name__ == "__main__":
    unittest.main()
