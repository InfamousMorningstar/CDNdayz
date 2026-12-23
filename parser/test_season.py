"""Whole service scans with fake IDs and a disconnected transport."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import requests

import season_events

from parser import (AdmParser, Agent, AgentCfg, Config, FileState, ServerCfg, WebsiteCfg,
                    load_config, load_state, save_seasons, save_state, season_path, quiet_days)

PLAYER = 'A' * 43 + '='
SUBJECT = f'Player "Private" (id={PLAYER} pos=<12,34,56>)'
HEADER = "AdminLog started on 2026-01-01 at 23:50:00\n"
MIDNIGHT = 1767312000


class ReplayTest(unittest.TestCase):
    def test_fatal_infected_and_wolf_assist_finish_after_restart_without_more_lines(self):
        self.path.write_text(HEADER + f'23:58:20 | {SUBJECT} hit by Wolf into RightFoot(2) for 20 damage (MeleeWolf)\n'
                             f'23:58:20 | {SUBJECT}[HP: 0] hit by Infected into Torso(1) for 1.7 damage (MeleeSoldierInfected)\n'
                             f'23:58:21 | {SUBJECT} died. Stats> Water: 1683.78 Energy: 3691.63 Bleed sources: 0\n')
        self.scan(MIDNIGHT - 99)
        rows = self.rows(self.scan(MIDNIGHT + 400))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['causes'], {'infected': 1})
        self.assertEqual(rows[0]['examples']['infected']['assistAnimal'], 'Wolf')
        self.assertEqual(rows[0]['taken'], {'RightFoot': 20, 'Torso': 1.7})

    def test_delayed_tail_gets_a_disjoint_receipt_after_an_idle_close(self):
        self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n')
        self.scan(MIDNIGHT + 65)
        with self.path.open('a') as log:
            log.write(f'23:59:59 | {SUBJECT} has been disconnected\n')
        rows = self.rows(self.scan(MIDNIGHT + 80))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1]['after'], rows[0]['through'])
        self.assertGreater(rows[1]['through'], rows[1]['after'])
        self.assertEqual(rows[1]['hours'], {'23': 599})

    def test_stats_before_explicit_kill_and_slow_clock_across_polls(self):
        attacker = SUBJECT.replace(PLAYER, 'B' * 43 + '=')
        self.path.write_text(HEADER + f'23:58:20 | {SUBJECT}[HP: 0] hit by {attacker} into Head(0) for 2 damage (MeleeFist)\n')
        self.scan(MIDNIGHT - 30)
        with self.path.open('a') as log:
            log.write(f'23:58:21 | {SUBJECT} died.\n23:58:21 | {SUBJECT} killed by {attacker} with M24\n')
        rows = self.rows(self.scan(MIDNIGHT + 90))
        victim, = [r for r in rows if r['playerId'] == PLAYER]
        shooter, = [r for r in rows if r['playerId'] != PLAYER]
        self.assertEqual(victim['counts']['deaths'], 1)
        self.assertEqual(victim['examples']['player']['evidence'], 'explicit')
        self.assertEqual(shooter['counts']['headshots'], 1)

    def test_season_write_failure_never_holds_up_the_scoreboard(self):
        self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n')
        agent = Agent(self.cfg)
        agent.shipper.flush = Mock()
        with patch('parser.time.time', return_value=MIDNIGHT + 60):
            with patch.object(agent.season.queue, 'enqueue', side_effect=OSError('full')):
                agent._checkpoint()
                agent._checkpoint()
            self.assertEqual(len(agent.queue.path.read_text().splitlines()), 1)
            self.assertGreater(load_state(agent.state_path).files[str(self.path)].offset, 0)
            agent = Agent(self.cfg)  # the unsent summary survives a restart
            agent.shipper.flush = Mock()
            agent._checkpoint()
            save_seasons(agent.state_path, agent.state)
        self.assertEqual(len(self.rows(agent)), 1)
        self.assertEqual(self.rows(self.scan(MIDNIGHT + 65)), self.rows(agent))

    def test_bad_batch_does_not_strand_unrelated_rows(self):
        feed = Agent(self.cfg).season
        for name in ['retired', 'namalsk']:
            feed.queue.enqueue(name, [{'ts': MIDNIGHT * 1000}])
        feed.session.post = Mock(side_effect=[Mock(status_code=400, headers={}),
                                               Mock(status_code=200, json=lambda: {'accepted': 1})])
        with patch('parser.time.time', return_value=MIDNIGHT + 1):
            feed.flush()
        self.assertEqual(json.loads(feed.queue.path.read_text())['serverId'], 'retired')

    def test_broken_season_state_never_holds_up_the_scoreboard(self):
        for bad in (None, [], [['namalsk', {}]], {str(self.path): None}, {str(self.path): dict(server='namalsk', source=1, windows=5, evidence=[])}):
            with self.subTest(bad=bad):
                self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n')
                (self.root / 'state.json').unlink(missing_ok=True)
                (self.root / 'state.season.json').write_text(json.dumps(dict(seasons=bad, outbox=bad)))
                (self.root / 'queue.jsonl').write_text('')
                with self.assertNoLogs(level='CRITICAL'):
                    agent = self.scan(MIDNIGHT + 60)
                self.assertEqual(len(agent.queue.path.read_text().splitlines()), 1)
                self.assertGreater(agent.state.files[str(self.path)].offset, 0)

    def test_crash_after_queueing_sends_the_same_summary_not_a_bigger_one(self):
        self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n')
        agent = Agent(self.cfg)
        agent.shipper.flush = Mock()
        with patch('parser.time.time', return_value=MIDNIGHT + 65):
            agent._checkpoint()  # dies here, the cleared outbox never gets saved
        with self.path.open('a') as log:
            log.write(f'23:59:59 | {SUBJECT} has been disconnected\n')
        rows = self.rows(self.scan(MIDNIGHT + 80))
        self.assertEqual(rows[0], rows[1])
        self.assertEqual(rows[2]['after'], rows[0]['through'])

    def test_cut_off_or_odd_queue_lines_only_lose_themselves(self):
        agent = Agent(self.cfg)
        for feed in (agent.shipper, agent.season):
            feed.queue.path.write_bytes(b'{}\n[1]\n{"serverId":"namalsk","events":[4]}\n{"serverId":"nam\xff')
            feed.queue.enqueue('namalsk', [{'ts': MIDNIGHT * 1000}])
            feed.session.post = Mock(return_value=Mock(status_code=200, json=lambda: {'accepted': 1}))
            with patch('parser.time.time', return_value=MIDNIGHT + 1):
                feed.flush()
            self.assertEqual(feed.session.post.call_count, 1)
            self.assertFalse(feed.queue.path.read_bytes())

    def test_catching_up_stops_for_time_and_shutdown(self):
        agent = Agent(self.cfg)
        feed = agent.season
        clock = [100.0]
        def post(*args, **kwargs):
            clock[0] += 4
            return Mock(status_code=200, json=lambda: {'accepted': 1})
        feed.session.post = Mock(side_effect=post)
        for _ in range(9):
            feed.queue.enqueue('namalsk', [{'ts': MIDNIGHT * 1000}])
        with patch('parser.time.time', return_value=MIDNIGHT + 1), patch('parser.time.monotonic', side_effect=lambda: clock[0]):
            feed.flush()
            self.assertEqual(feed.session.post.call_count, 2)
            agent._stop = True
            feed.flush()
        self.assertEqual(feed.session.post.call_count, 2)
        self.assertEqual(len(feed.queue.path.read_text().splitlines()), 7)

    def deaths(self, *lines):
        self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n' + ''.join(line + '\n' for line in lines))
        rows = self.rows(self.scan(MIDNIGHT + 60))
        causes = {}
        for row in rows:
            for cause, n in row.get('causes', {}).items():
                causes[cause] = causes.get(cause, 0) + n
        self.assertEqual(sum(r.get('counts', {}).get('sessions', 0) for r in rows), 1)
        return causes

    def test_empty_server_does_not_lose_days(self):
        away = 2 * 86400
        self.path.write_text(HEADER)
        os.utime(self.path, (MIDNIGHT - 600,) * 2)
        self.scan(MIDNIGHT - 500)
        with self.path.open('a') as log:
            log.write(f'23:55:00 | {SUBJECT} is connected\n')
        os.utime(self.path, (MIDNIGHT + away - 300,) * 2)
        self.scan(MIDNIGHT + away - 290)
        with self.path.open('a') as log:
            log.write(f'23:59:00 | {SUBJECT} has been disconnected\n')
        os.utime(self.path, (MIDNIGHT + away - 60,) * 2)
        rows = self.rows(self.scan(MIDNIGHT + away + 65))
        self.assertEqual([(r['ts'], r['hours'], r['through']) for r in rows], [((MIDNIGHT + away - 300) * 1000, {'23': 240}, 3)])

    def test_reading_it_all_at_once_finds_the_same_days(self):
        # 13:00 then 09:00 is the next day, and then two days with nobody on.
        lines = ['AdminLog started on 2026-01-01 at 12:59:00', '13:00:00 | a', '09:00:00 | b is connecting', '09:30:00 | c', '10:00:00 | d']
        begin = 1767225600
        for days, want in ((1, {2: 1}), (3, {2: 3}), (0, {}), (40, {})):
            state = FileState(path='x')
            self.assertEqual(quiet_days(self.server, state, lines, begin + days * 86400 + 36000, 'utc'), want)
            self.assertIsNone(state.base_date)
        # A long quiet stretch while someone is on isn't an empty server.
        self.assertEqual(quiet_days(self.server, FileState(path='x'), [lines[0], '13:00:00 | a is connected', '20:00:00 | a is hit',
                                    '21:00:00 | b is connecting', '21:01:00 | b'], begin + 86400 + 75660, 'utc'), {3: 1})
        self.assertEqual(quiet_days(self.server, FileState(path='x'), [lines[0], '13:00:00 | a has been disconnected'],
                                    begin + 86400 + 46800, 'utc'), {})

    def test_every_way_the_log_says_someone_died(self):
        dead = SUBJECT.replace(' (id', ' (DEAD) (id')
        self.assertEqual(self.deaths(f'23:55:00 | {dead} killed by ZmbM_PrisonerSkinny',
                                     f'23:55:20 | {SUBJECT} is connected'), {'infected': 1})
        for line, cause in (('killed by Candy_ZombieKing_Zombie', 'infected'), ('killed by InfectedSoldierHardJMC', 'infected'),
                            ('killed by Animal_HMG_Bear_Cocaine_T5', 'animal'), ('killed by Animal_Sasquatch_Normal', 'animal'),
                            ('killed by FallDamageHealth', 'fall'),
                            ('killed by 6-M7 Frag Grenade', 'unknown'), ('killed by  with Fireplace', 'unknown'),
                            ('drowned. Stats> Water: 1 Energy: 1 Bleed sources: 0', 'drowning')):
            self.setUp()
            self.assertEqual(self.deaths(f'23:55:00 | {dead} {line}'), {cause: 1}, line)

    def test_drowning_line_is_not_a_death_but_says_why(self):
        going = [f'23:55:{s:02} | {SUBJECT} has drowned while unconscious' for s in range(9)]
        self.assertEqual(self.deaths(*going, f'23:56:00 | {SUBJECT} regained consciousness'), {})
        self.setUp()
        died = SUBJECT.replace(' (id', ' (DEAD) (id') + ' died. Stats> Water: 900 Energy: 900 Bleed sources: 0'
        self.assertEqual(self.deaths(*going, f'23:55:09 | {died}'), {'drowning': 1})

    def test_a_dead_hit_with_no_death_line_does_not_count(self):
        # Real logs have these on people who keep on playing.
        dead = SUBJECT.replace(' (id', ' (DEAD) (id')
        self.assertEqual(self.deaths(f'23:55:00 | {dead}[HP: 0] hit by Infected into Torso(1) for 9 damage (MeleeInfected)'), {})

    def test_late_kill_line_gets_its_credit_once(self):
        attacker = SUBJECT.replace(PLAYER, 'B' * 43 + '=')
        kill = f'{SUBJECT} killed by {attacker} with M24\n'
        self.path.write_text(HEADER + f'23:58:00 | {SUBJECT} died.\n23:58:30 | {kill}23:58:31 | {kill}')
        rows = self.rows(self.scan(MIDNIGHT + 1000))
        self.assertEqual(sum(r.get('counts', {}).get('playerKills', 0) for r in rows), 1)
        self.assertEqual(sum(r.get('counts', {}).get('deaths', 0) for r in rows), 1)

    def test_coming_back_hours_after_dying_is_not_playtime(self):
        self.path.write_text(HEADER.replace('23:50', '10:00') + f'10:00:00 | {SUBJECT} is connected\n10:05:00 | {SUBJECT} died.\n'
                             f'18:00:00 | {SUBJECT} is connected\n18:01:00 | {SUBJECT} has been disconnected\n')
        rows = self.rows(self.scan(MIDNIGHT + 1000))
        self.assertEqual(sum(sum(r.get('hours', {}).values()) for r in rows), 360)
        self.assertEqual(sum(r.get('counts', {}).get('sessions', 0) for r in rows), 2)

    def test_unreadable_name_does_not_end_the_player_list(self):
        self.path.write_text(HEADER + '23:55:00 | ##### PlayerList log: 2 players\n23:55:00 | Player "?" (id= pos=<1,2,3>)\n'
                             f'23:55:00 | {SUBJECT}\n23:55:00 | #####\n')
        rows = self.rows(self.scan(MIDNIGHT + 1000))
        self.assertEqual([r['counts'] for r in rows], [{'samples': 1}])

    def test_names_that_look_like_log_lines_cannot_fake_events(self):
        parser = AdmParser(self.server, FileState('x', base_date='2026-01-01'))
        real = f'" (id={PLAYER} pos=<33,44,55>)'
        fake = 'Player "x" (id=z pos=<0,0,0>)'
        for text in (f'{SUBJECT} killed by {fake} with a{real} with M24 from 10 meters',
                     f'{fake} killed by {fake} with a{real} killed by {SUBJECT} with M24',
                     f'{fake} is connected{real} has been disconnected',
                     f'{fake} has been disconnected{real} is connected'):
            self.assertIsNone(parser.parse_line('23:55:00 | ' + text, 'utc'), text)

    def test_upgrade_from_040_and_back_to_031_keep_the_place(self):
        self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n')
        agent = self.scan(MIDNIGHT - 500)
        main, own = agent.state_path, season_path(agent.state_path)
        self.assertEqual(list(json.loads(main.read_text())), ['files'])  # all v0.3.1 knows about
        main.write_text(json.dumps({**json.loads(main.read_text()), 'seasons': json.loads(own.read_text())['seasons']}))
        own.unlink()
        with self.path.open('a') as log:
            log.write(f'23:59:59 | {SUBJECT} has been disconnected\n')
        rows = self.rows(self.scan(MIDNIGHT + 1000))
        self.assertEqual(sum(sum(r.get('hours', {}).values()) for r in rows), 599)

    def test_locked_progress_file_does_not_send_things_twice(self):
        self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n')
        agent = Agent(self.cfg)
        agent.shipper.flush = Mock()
        with patch('parser.time.time', return_value=MIDNIGHT + 60):
            with patch('parser.save_state', side_effect=PermissionError('locked')):
                for _ in range(3):
                    agent._checkpoint()
            self.assertFalse(season_path(agent.state_path).exists())
            agent._checkpoint()
        self.assertEqual(len(agent.queue.path.read_text().splitlines()), 1)
        self.assertEqual(len(self.rows(agent)), 1)
        self.assertGreater(load_state(agent.state_path).files[str(self.path)].offset, 0)

    def test_unsaved_season_progress_leaves_the_scoreboard_alone(self):
        self.path.write_text(HEADER + f'23:50:00 | {SUBJECT} is connected\n')
        agent = Agent(self.cfg)
        agent.shipper.flush = Mock()
        with patch('parser.time.time', return_value=MIDNIGHT + 60), patch('parser.save_seasons', side_effect=OSError('full')):
            agent._checkpoint()
            agent._checkpoint()
        self.assertEqual(len(agent.queue.path.read_text().splitlines()), 1)
        self.assertGreater(load_state(agent.state_path).files[str(self.path)].offset, 0)
        self.assertEqual(len(agent.state.outbox), 1)

    def test_crafted_names_cannot_fake_headshots_or_season_kills(self):
        fake, real = 'Player "x" (id=z pos=<0,0,0>)', f'" (id={PLAYER} pos=<3,4,5>)'
        other = 'B' * 43 + '='
        parser = AdmParser(self.server, FileState('x', base_date='2026-01-01'))
        parser.parse_line(f'23:55:00 | {fake}[HP: 0] hit by {fake} into Head(0) {real} [HP: 9] hit by {SUBJECT} into Torso(1)', 'utc')
        self.assertFalse(parser.parse_line(f'23:55:01 | {fake} killed by {fake} with M24', 'utc')['headshot'])
        crafted = f'Player "x" (id={other} pos=<0,0,0>) killed by Player "y" (id={other[:-2]}C= pos=<0,0,0>) with a{real} killed by {SUBJECT} with M24'
        self.assertEqual(season_events.observe({}, '23:55:00 | ' + crafted, 1), [])

    def test_keys_stay_out_of_the_log(self):
        config = self.root / 'config.yaml'
        config.write_text("website: {ingest_url: 'https://test.invalid/api/pvp/ingest', ingest_key: ' secret '}\n"
                          "servers: [{id: a, name: a, log_dir: a}]\n")
        self.assertEqual(load_config(config).website.ingest_key, 'secret')
        feed = Agent(self.cfg).shipper
        for reply in (dict(side_effect=requests.RequestException('secret')),
                      dict(return_value=Mock(status_code=400, text='secret', headers={}))):
            feed.session.post = Mock(**reply)
            with self.assertLogs() as logs:
                feed._post('namalsk', [{}])
            self.assertNotIn('secret', str(logs.output))

    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.path = self.root / 'sample.ADM'
        self.server = ServerCfg('namalsk', 'Test', folder.name)
        self.cfg = Config(WebsiteCfg('https://test.invalid/api/pvp/ingest', 'box', '', 'utc'),
                          [self.server], AgentCfg(state_file=str(self.root / 'state.json'),
                                                  queue_file=str(self.root / 'queue.jsonl')))

    def scan(self, now):
        agent = Agent(self.cfg)
        agent.shipper.flush = Mock()
        with patch('parser.time.time', return_value=now):
            agent._scan_server(self.server)
            save_state(agent.state_path, agent.state)
            save_seasons(agent.state_path, agent.state)
            agent._queue_seasons()
            save_seasons(agent.state_path, agent.state)
        return agent

    def rows(self, agent):
        return [row for line in agent.season.queue.path.read_text().splitlines()
                for row in json.loads(line)['events']]

    def test_restart_during_ko_midnight_and_late_flush_without_more_input(self):
        self.path.write_text(HEADER + f'23:58:00 | {SUBJECT} is connected\n'
                             f'23:59:50 | {SUBJECT} is unconscious\n')
        self.scan(MIDNIGHT - 8)
        with self.path.open('a') as log:
            log.write(f'00:00:05 | {SUBJECT} regained consciousness\n'
                      '00:00:06 | ##### PlayerList log: 1 player\n'
                      f'00:00:06 | {SUBJECT}\n'
                      f'00:00:07 | Chat("secret"): {SUBJECT} committed suicide\n'
                      f'00:01:00 | {SUBJECT} has been disconnected\n')
        self.scan(MIDNIGHT + 65)
        agent = self.scan(MIDNIGHT + 1000)
        rows = self.rows(agent)
        self.assertEqual(sum(sum(r.get('hours', {}).values()) for r in rows), 180)
        self.assertEqual(sum(r.get('counts', {}).get('recoveries', 0) for r in rows), 1)
        self.assertEqual(sum(r.get('counts', {}).get('samples', 0) for r in rows), 1)
        self.assertEqual(sum(r.get('counts', {}).get('deaths', 0) for r in rows), 0)
        self.assertNotRegex(str(rows) + agent.state_path.read_text() + season_path(agent.state_path).read_text(), 'Private|12,34|pos=|secret')
        self.assertEqual(self.rows(self.scan(MIDNIGHT + 1100)), rows)
        # A cold re-import with different poll boundaries has the same logical keys.
        agent.state_path.unlink()
        agent.season.queue.path.unlink()
        key = lambda r: (r['source'], r['bucket'], r['ts'] // 86400000, r['playerId'])
        self.assertEqual(sorted(rows, key=key), sorted(self.rows(self.scan(MIDNIGHT + 1200)), key=key))

    def test_old_site_keeps_seasons_and_acknowledges_unchanged_scoreboard(self):
        self.path.write_text(HEADER + f'23:59:00 | {SUBJECT} is connected\n')
        self.scan(MIDNIGHT + 100)
        agent = Agent(self.cfg)
        self.assertEqual(agent.season.url, 'https://test.invalid/api/season/ingest')
        self.assertEqual(agent.season.session.headers['X-Ingest-Key'], 'box')
        agent.season.session.post = Mock(return_value=Mock(status_code=404, headers={}))
        agent.shipper.session.post = Mock(return_value=Mock(status_code=200, json=lambda: {'accepted': 1}))
        with patch('parser.time.time', return_value=MIDNIGHT + 100):
            agent.season.flush()
            agent.shipper.flush()
        self.assertEqual(len(self.rows(agent)), 1)
        sent = json.loads(agent.shipper.session.post.call_args.kwargs['data'])['events']
        self.assertEqual([e['kind'] for e in sent], ['connect'])
        self.assertFalse(agent.queue.path.read_bytes())
        self.assertFalse(agent.season.session.post.call_args.kwargs['allow_redirects'])

    def test_old_offsets_and_replay_same_header(self):
        self.path.write_text(HEADER + f'23:59:00 | {SUBJECT} is connected\n')
        agent = self.scan(MIDNIGHT - 30)
        data = json.loads(agent.state_path.read_text())
        agent.state_path.write_text(json.dumps({'files': data['files']}))
        with self.path.open('a') as log:
            log.write(f'23:59:15 | {SUBJECT} committed suicide\n')
        agent = self.scan(MIDNIGHT + 100)
        self.assertEqual(self.rows(agent)[0]['source'], (MIDNIGHT - 600) * 1000)
        self.assertEqual(self.rows(agent)[0]['causes'], {'suicide': 1})
        self.assertEqual(len(agent.queue.path.read_text().splitlines()), 1)

    def test_bom_and_chat_with_unicode_line_break_cannot_inject_events(self):
        self.path.write_text('\ufeff' + HEADER + f'23:58:00 | {SUBJECT} is connected\n'
                             f'23:59:00 | Chat("Private"): hello\u202823:59:00 | {SUBJECT} committed suicide\n',
                             encoding='utf-8')
        agent = self.scan(MIDNIGHT + 60)
        self.assertEqual(self.rows(agent)[0]['counts'], {'sessions': 1})

    def test_ack_requires_every_season_summary_accounted_for_and_prunes_on_expiry(self):
        self.path.write_text(HEADER + f'23:59:00 | {SUBJECT} is connected\n')
        agent = self.scan(MIDNIGHT + 60)
        feed = agent.season
        feed.session.post = Mock(return_value=Mock(status_code=200, json=lambda: {'accepted': 0, 'rejected': 1}))
        with patch('parser.time.time', return_value=MIDNIGHT + 60):
            feed.flush()
        self.assertEqual(len(self.rows(agent)), 1)
        with patch('parser.time.time', return_value=1809129600):
            feed.flush()
        self.assertFalse(self.rows(agent))
