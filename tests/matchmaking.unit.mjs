import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const startMarker = '// === MATCHMAKING ENGINE START ===';
const endMarker = '// === MATCHMAKING ENGINE END ===';
const start = html.indexOf(startMarker);
const end = html.indexOf(endMarker, start + startMarker.length);

assert.notEqual(start, -1, 'matchmaking engine start marker exists');
assert.notEqual(end, -1, 'matchmaking engine end marker exists');

const source = html.slice(start + startMarker.length, end);
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const {
  MATCHMAKING_CONFIG,
  getCompatibleLevels,
  getEligiblePlayers,
  recommendMatches,
} = await import(moduleUrl);

const now = 1_000_000_000;
const levels = Array.from({ length: 13 }, (_, index) => ({
  id: `l${index + 1}`,
  value: index + 1,
}));

const makePlayer = (id, level = 'l1', overrides = {}) => ({
  id,
  name: id,
  level,
  gamesPlayed: 0,
  lastGameEndedAt: null,
  queuedAt: null,
  joinedAt: now - 60_000,
  checkInAt: now - 60_000,
  checkedOutAt: null,
  status: 'idle',
  partnered: {},
  opponents: {},
  ...overrides,
});

const inputFor = (players, overrides = {}) => ({
  players,
  courts: [],
  queue: [],
  levels: [{ id: 'l1', value: 1 }],
  now,
  ...overrides,
});

test('compatibility ranges match every specified level row', () => {
  const expected = {
    1: [1, 2, 3],
    2: [1, 2, 3, 4],
    3: [1, 2, 3, 4, 5],
    4: [3, 4, 5],
    5: [4, 5, 6],
    6: [5, 6, 7],
    7: [6, 7, 8],
    8: [7, 8, 9],
    9: [7, 8, 9],
    10: [9, 10, 11],
    11: [10, 11, 12],
    12: [11, 12, 13],
  };

  for (const [value, compatible] of Object.entries(expected)) {
    assert.deepEqual(
      getCompatibleLevels(Number(value), levels).map(level => level.value),
      compatible,
      `level ${value}`
    );
  }
});

test('compatibility handles one-way ranges, gaps, duplicate values, and invalid values', () => {
  assert.ok(getCompatibleLevels(3, levels).some(level => level.value === 5));
  assert.ok(!getCompatibleLevels(5, levels).some(level => level.value === 3));

  const irregularLevels = [
    { id: 'one', value: 1 },
    { id: 'three-a', value: 3 },
    { id: 'three-b', value: 3 },
    { id: 'invalid', value: 'not numeric' },
    { id: 'blank', value: '' },
  ];
  assert.deepEqual(
    getCompatibleLevels(2, irregularLevels).map(level => level.id),
    ['one', 'three-a', 'three-b']
  );
  assert.deepEqual(
    getCompatibleLevels('not numeric', irregularLevels).map(level => level.id),
    ['one', 'invalid', 'blank']
  );

  const oneWayGroup = [
    makePlayer('a', 'l3'),
    makePlayer('b', 'l5'),
    makePlayer('c', 'l4'),
    makePlayer('d', 'l4'),
  ];
  assert.equal(recommendMatches(inputFor(oneWayGroup, { levels }))[0].compatible, true);
});

test('an explicit empty range override map disables built-in overrides', () => {
  assert.deepEqual(
    getCompatibleLevels(1, levels).map(level => level.value),
    [1, 2, 3]
  );
  assert.deepEqual(
    getCompatibleLevels(1, levels, { rangeOverrides: {} }).map(level => level.value),
    [1, 2]
  );
});

test('unknown player level ids fall back to the first configured level', () => {
  const customLevels = [
    { id: 'first', value: 9 },
    { id: 'low', value: 1 },
  ];
  const players = [
    makePlayer('a', 'missing'),
    makePlayer('b', 'low'),
    makePlayer('c', 'low'),
    makePlayer('d', 'low'),
  ];
  const matches = recommendMatches(inputFor(players, { levels: customLevels }));

  assert.equal(matches.length, 1);
  assert.equal(matches[0].compatible, false);
});

test('longer wait ranks first when games played are equal', () => {
  const players = ['a', 'b', 'c', 'd', 'e'].map((id, index) =>
    makePlayer(id, 'l1', {
      gamesPlayed: 1,
      lastGameEndedAt: now - (5 - index) * 60_000,
    })
  );
  const [match] = recommendMatches(inputFor(players, {
    config: { maxCandidates: 4 },
  }));

  assert.deepEqual(match.playerIds, ['a', 'b', 'c', 'd']);
});

test('zero games and fewer games rank first when waits are equal', () => {
  const players = ['a', 'b', 'c', 'd', 'e'].map((id, gamesPlayed) =>
    makePlayer(id, 'l1', {
      gamesPlayed,
      lastGameEndedAt: now - 60_000,
    })
  );
  const [match] = recommendMatches(inputFor(players, {
    config: { maxCandidates: 4 },
  }));

  assert.deepEqual(match.playerIds, ['a', 'b', 'c', 'd']);
});

test('every result contains the top-ranked player and groups have no duplicates', () => {
  const players = Array.from({ length: 9 }, (_, index) =>
    makePlayer(`p${index}`, 'l1', { lastGameEndedAt: now - (10 - index) * 60_000 })
  );
  const matches = recommendMatches(inputFor(players));
  const keys = matches.map(match => [...match.playerIds].sort().join('|'));

  assert.equal(matches.length, MATCHMAKING_CONFIG.maxResults);
  assert.ok(matches.every(match => match.playerIds.includes('p0')));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(matches.every(match =>
    match.playerIds.length === 4 && new Set(match.playerIds).size === 4
  ));
});

test('compatible groups are preferred and fallback groups are marked incompatible', () => {
  const availableGroup = [
    makePlayer('a-anchor', 'l1'),
    makePlayer('b', 'l2'),
    makePlayer('c', 'l2'),
    makePlayer('d', 'l2'),
    makePlayer('e', 'l9'),
  ];
  const preferred = recommendMatches(inputFor(availableGroup, { levels }));
  assert.equal(preferred.length, 1);
  assert.equal(preferred[0].compatible, true);
  assert.ok(!preferred[0].playerIds.includes('e'));

  const noCompatibleGroup = [
    makePlayer('a-anchor', 'l1'),
    makePlayer('b', 'l9'),
    makePlayer('c', 'l9'),
    makePlayer('d', 'l9'),
  ];
  const fallback = recommendMatches(inputFor(noCompatibleGroup, { levels }));
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].compatible, false);
});

test('team split balances strongest-plus-weakest against the middle two', () => {
  const players = [
    makePlayer('level-1', 'l1'),
    makePlayer('level-2', 'l2'),
    makePlayer('level-8', 'l8'),
    makePlayer('level-9', 'l9'),
  ];
  const [match] = recommendMatches(inputFor(players, { levels }));

  assert.deepEqual(match.teams, {
    A: ['level-9', 'level-1'],
    B: ['level-8', 'level-2'],
  });
  assert.equal(match.breakdown.balance, 100);
});

test('default and custom weights are normalized and invalid weights use defaults', () => {
  assert.equal(
    Object.values(MATCHMAKING_CONFIG.weights).reduce((sum, weight) => sum + weight, 0),
    100
  );

  const players = [
    makePlayer('a', 'l1', { lastGameEndedAt: now }),
    makePlayer('b', 'l1', { lastGameEndedAt: now - 10 * 60_000 }),
    makePlayer('c', 'l1', { lastGameEndedAt: now - 20 * 60_000 }),
    makePlayer('d', 'l1', { lastGameEndedAt: now - 30 * 60_000 }),
  ];
  const input = inputFor(players);
  const defaultResults = recommendMatches(input);
  const scaledResults = recommendMatches({
    ...input,
    config: { weights: { wait: 10, games: 0, skill: 0, balance: 0 } },
  });
  assert.ok(Math.abs(scaledResults[0].score - 50) < 1e-9);
  assert.deepEqual(scaledResults[0].breakdown.wait, 50);

  for (const weights of [
    { wait: 0, games: 0, skill: 0, balance: 0 },
    { wait: 30, games: -1, skill: 20, balance: 20 },
    { wait: NaN, games: 30, skill: 20, balance: 20 },
    { wait: 1e308, games: 1e308, skill: 1e308, balance: 1e308 },
  ]) {
    assert.deepEqual(
      recommendMatches({ ...input, config: { ...MATCHMAKING_CONFIG, weights } }),
      defaultResults
    );
  }
});

test('all scores remain bounded and identical players receive perfect scores', () => {
  const players = ['a', 'b', 'c', 'd'].map(id => makePlayer(id, 'l5'));
  const [match] = recommendMatches(inputFor(players, { levels }));

  assert.equal(match.score, 100);
  assert.deepEqual(match.breakdown, { wait: 100, games: 100, skill: 100, balance: 100 });
  for (const result of recommendMatches(inputFor(players, { levels }))) {
    assert.ok(result.score >= 0 && result.score <= 100);
    for (const score of Object.values(result.breakdown)) {
      assert.ok(score >= 0 && score <= 100);
    }
  }
});

test('playing and queued players remain eligible while checked-out players are excluded', () => {
  const players = [
    makePlayer('idle'),
    makePlayer('court-array'),
    makePlayer('status-playing', 'l1', { status: 'playing' }),
    makePlayer('queue-array'),
    makePlayer('status-queued', 'l1', { status: 'queued' }),
    makePlayer('checked-out-at', 'l1', { checkedOutAt: now }),
    makePlayer('checked-out-status', 'l1', { status: 'checked_out' }),
    makePlayer('edit-queue', 'l1', { status: 'queued' }),
    makePlayer('edit-queue-court', 'l1', { status: 'queued' }),
    makePlayer('edit-court', 'l1', { status: 'playing' }),
    makePlayer('other-court', 'l1', { status: 'playing' }),
  ];
  const courts = [
    { players: ['court-array', 'edit-queue-court', 'edit-court'] },
    { players: ['other-court'] },
  ];
  const queue = [
    { id: 'queued-game', players: ['queue-array'] },
    { id: 'game-being-edited', players: ['edit-queue', 'edit-queue-court'] },
  ];
  const ids = eligible => eligible.map(player => player.id);
  const expected = [
    'idle',
    'court-array',
    'status-playing',
    'queue-array',
    'status-queued',
    'edit-queue',
    'edit-queue-court',
    'edit-court',
    'other-court',
  ];

  assert.deepEqual(ids(getEligiblePlayers({ players, courts, queue })), expected);
  assert.deepEqual(
    ids(getEligiblePlayers({ players, courts, queue, target: { mode: 'edit', gameId: 'game-being-edited' } })),
    expected
  );
  assert.deepEqual(
    ids(getEligiblePlayers({ players, courts, queue, target: { mode: 'editCourt', courtIdx: 0 } })),
    expected.filter(id => id !== 'other-court')
  );
});

test('recommendations prioritize idle, then playing, then queued players', () => {
  const players = [
    makePlayer('idle-a'),
    makePlayer('idle-b'),
    makePlayer('idle-c'),
    makePlayer('playing', 'l1', { status: 'playing' }),
    makePlayer('queued', 'l1', { status: 'queued', queuedAt: now - 30_000 }),
  ];
  const [match] = recommendMatches(inputFor(players, {
    courts: [{ players: ['playing'] }],
    queue: [{ id: 'queued-game', players: ['queued'] }],
  }));

  assert.ok(match.playerIds.includes('playing'));
  assert.ok(!match.playerIds.includes('queued'));

  const [queuedMatch] = recommendMatches(inputFor([
    makePlayer('idle-a'),
    makePlayer('idle-b'),
    makePlayer('idle-c'),
    makePlayer('queued', 'l1', { status: 'queued', queuedAt: now - 30_000 }),
  ], {
    queue: [{ id: 'queued-game', players: ['queued'] }],
  }));
  assert.ok(queuedMatch.playerIds.includes('queued'));
});

test('zero to three eligible players return no matches', () => {
  for (let count = 0; count < 4; count++) {
    const players = Array.from({ length: 4 }, (_, index) =>
      makePlayer(`p${index}`, 'l1', index < count ? {} : { status: 'checked_out' })
    );
    assert.doesNotThrow(() => recommendMatches(inputFor(players)));
    assert.deepEqual(recommendMatches(inputFor(players)), []);
  }
});

test('recommendations respond to check-in, check-out, game completion, and level changes', () => {
  const players = Array.from({ length: 5 }, (_, index) => makePlayer(`p${index}`, 'l1'));
  const options = { config: { maxCandidates: 4 }, levels: [{ id: 'l1', value: 1 }, { id: 'l9', value: 9 }] };
  const baseline = recommendMatches(inputFor(players, options))[0];

  const checkedIn = players.map(player => player.id === 'p4'
    ? { ...player, checkInAt: now - 120_000, joinedAt: now - 120_000 }
    : player
  );
  assert.notDeepEqual(recommendMatches(inputFor(checkedIn, options))[0], baseline);
  assert.ok(recommendMatches(inputFor(checkedIn, options))[0].playerIds.includes('p4'));

  const checkedOut = players.map(player => player.id === 'p0'
    ? { ...player, checkedOutAt: now, status: 'checked_out' }
    : player
  );
  assert.notDeepEqual(recommendMatches(inputFor(checkedOut, options))[0], baseline);

  const finishedGame = players.map(player => player.id === 'p0'
    ? { ...player, gamesPlayed: 1, lastGameEndedAt: now }
    : player
  );
  assert.notDeepEqual(recommendMatches(inputFor(finishedGame, options))[0], baseline);
  assert.ok(!recommendMatches(inputFor(finishedGame, options))[0].playerIds.includes('p0'));

  const changedLevel = players.map(player => player.id === 'p0'
    ? { ...player, level: 'l9' }
    : player
  );
  const afterLevelChange = recommendMatches(inputFor(changedLevel, options))[0];
  assert.notDeepEqual(afterLevelChange, baseline);
  assert.equal(afterLevelChange.compatible, false);
});

test('inputs are not mutated and repeated calls are deterministic', () => {
  const input = inputFor(
    ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) =>
      makePlayer(id, `l${index + 1}`, { partnered: { b: index } })
    ),
    {
      levels,
      courts: [{ players: [] }],
      queue: [{ id: 'queued', players: [] }],
      config: {
        ...MATCHMAKING_CONFIG,
        weights: { wait: 20, games: 30, skill: 25, balance: 25 },
      },
    }
  );
  const snapshot = JSON.parse(JSON.stringify(input));
  const first = recommendMatches(input);
  const second = recommendMatches(input);

  assert.deepEqual(input, snapshot);
  assert.deepEqual(first, second);
});

test('100 eligible players finish within one second', () => {
  const players = Array.from({ length: 100 }, (_, index) =>
    makePlayer(`p${String(index).padStart(3, '0')}`, `l${index % 9 + 1}`, {
      gamesPlayed: index % 7,
      lastGameEndedAt: now - (index + 1) * 10_000,
    })
  );
  const startTime = performance.now();
  const matches = recommendMatches(inputFor(players, { levels }));
  const elapsed = performance.now() - startTime;

  assert.equal(matches.length, MATCHMAKING_CONFIG.maxResults);
  assert.ok(elapsed < 1000, `recommendations took ${elapsed.toFixed(1)}ms`);
});
