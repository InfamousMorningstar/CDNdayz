"""Window boundaries are set by the log, not the polling loop."""
from datetime import datetime, timezone
import json
import unittest

from season_windows import add, flush

START = int(datetime(2026, 4, 1, tzinfo=timezone.utc).timestamp()) * 1000
A = 'A' * 43 + '='


def replay(*events):
    state, rows = {}, []
    for seconds, kind, facts in events:
        rows.extend(add(state, START - 3600000, START + seconds * 1000, [(A, kind, facts)]))
        state = json.loads(json.dumps(state))
    rows.extend(flush(state, START + 86400000))
    return rows


class WindowTest(unittest.TestCase):
    def test_out_of_order_sample_does_not_recredit_a_minute(self):
        rows = replay((0, 'connect', {}), (300, 'present', {}), (240, 'present', {}), (360, 'disconnect', {}))
        self.assertEqual(rows[0]['hours'], {'0': 360})

    def test_longest_blackout_and_first_kill_survive_a_poll_and_window_change(self):
        rows = replay((0, 'connect', {}), (890, 'ko', {}), (930, 'recover', {}),
                      (940, 'ko', {}), (950, 'recover', {}),
                      (960, 'kill', dict(target='player', weapon='M24', headshot=True, distance=120)),
                      (965, 'kill', dict(target='player', weapon='AK', headshot=False, distance=130)))
        self.assertEqual(rows[-1]['longestRecovery'], dict(at=START + 930000, seconds=40))
        self.assertEqual(rows[-1]['firstKill']['weapon'], 'M24')
        self.assertEqual(rows[-1]['shot']['weapon'], 'AK')

    def test_unexplained_second_connect_does_not_credit_the_gap(self):
        rows = replay((0, 'connect', {}), (600, 'connect', {}), (660, 'disconnect', {}))
        self.assertEqual(rows[0]['hours'], {'0': 60})
        self.assertEqual(rows[0]['counts']['sessions'], 2)

    def test_respawn_lives_and_one_session_without_census(self):
        rows = replay((0, 'connect', {}), (4, 'death', dict(cause='unknown', evidence='unknown')),
                      (14, 'connect', {}), (16, 'kill', dict(weapon='M24', target='ai', faction='West',
                                                           distance=300, headshot=True)),
                      (24, 'death', dict(cause='suicide', evidence='explicit')), (40, 'disconnect', {}))
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row['hours'], {'0': 40})
        self.assertEqual(row['longestLife']['seconds'], 10)
        self.assertEqual(row['shortestLife']['seconds'], 4)
        self.assertEqual(row['counts'], dict(sessions=1, finished=1, deaths=2, aiKills=1,
                                             headshots=1, distantKills=1))
        self.assertEqual(row['best'], dict(at=START + 40000, seconds=40, kills=1, deaths=2))
        self.assertEqual(row['longestSession'], row['best'])
        self.assertEqual(row['factions'], {'West': 1})

    def test_clips_at_season_and_splits_hours_to_original_days(self):
        rows = replay((-1800, 'connect', {}), (-60, 'kill', dict(target='player', weapon='AK', headshot=False)),
                      (60, 'death', dict(cause='unknown', evidence='unknown')), (61, 'disconnect', {}))
        self.assertEqual(sum(r.get('hours', {}).get('23', 0) for r in rows), 1800)
        final, = [row for row in rows if row['ts'] >= START]
        self.assertEqual(final['hours'], {'0': 61})
        self.assertEqual(final['longestLife']['seconds'], 60)
        self.assertEqual(final['best']['kills'], 0)
        self.assertEqual(final['best']['seconds'], 61)
        self.assertEqual(final['counts']['sessions'], 1)

    def test_missing_start_and_open_session_never_gain_imaginary_time(self):
        for kind in ['disconnect', 'connect', 'present']:
            rows = replay((5, kind, {}))
            self.assertFalse(any('best' in r or 'hours' in r or 'longestLife' in r for r in rows))
        rows = replay((0, 'connect', {}), (300, 'present', {}))
        self.assertEqual(rows[0]['hours'], {'0': 300})
        self.assertNotIn('longestSession', rows[0])

    def test_counters_only_and_most_interesting_example(self):
        death = dict(cause='infected', evidence='recentHit')
        rows = replay((1, 'death', death), (2, 'death', dict(death, assist='animal', assistAnimal='Wolf')),
                      (3, 'dealt', dict(zone='Head', ammo='MeleeFist', damage=1.234)),
                      (4, 'placed', dict(item='Workbench Kit')), (5, 'built', dict(item='Wall')))
        row = rows[0]
        self.assertEqual(row['causes'], {'infected': 2})
        self.assertEqual(row['examples']['infected']['assistAnimal'], 'Wolf')
        self.assertEqual(row['dealt'], {'Head': 1.23})
        self.assertEqual(row['placed'], {'Workbench Kit': 1})
        self.assertEqual(row['built'], {'Wall': 1})
        self.assertEqual(row['first']['death'], START + 1000)
        self.assertNotIn('longestLife', row)
