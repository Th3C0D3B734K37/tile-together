const test = require('node:test')
const assert = require('node:assert/strict')
const windows = require('../Windows.js')

test('normalizes compositor addresses and rejects dispatcher input', () => {
  assert.equal(windows.addressOf('ABC123'), '0xabc123')
  assert.equal(windows.addressOf('0xABCD'), '0xabcd')
  for (const invalid of ['', '0x', '0xabc" })', 'address:0xabc', '<img src=x>']) {
    assert.equal(windows.addressOf(invalid), '')
  }
})

test('includes stock minimized windows and excludes other special workspaces', () => {
  assert.ok(windows.includeWindow('special:minimized'))
  assert.ok(windows.includeWindow('1'))
  assert.ok(windows.includeWindow('writing'))
  assert.equal(windows.includeWindow('special:scratchpad'), false)
  assert.equal(windows.includeWindow('special:qconsole'), false)
  assert.equal(windows.originalWorkspace(['terminal*', 'omarchy-minimized-from-12']), 12)
  assert.equal(windows.originalWorkspace(['omarchy-minimized-from-0', 'omarchy-minimized-from-1;']), 0)
})

test('preserves recent-use order across workspaces with stable fallback', () => {
  const rows = [
    { address: '0xc', focusHistory: 1 },
    { address: '0xa', focusHistory: Infinity },
    { address: '0xb', focusHistory: 0 },
  ]
  assert.deepEqual(windows.sortWindows(rows, ['0xa']).map(row => row.address), ['0xa', '0xb', '0xc'])
  assert.deepEqual(rows.map(row => row.address), ['0xc', '0xa', '0xb'])
  assert.equal(windows.cycle(0, -1, 4), 3)
  assert.equal(windows.cycle(3, 1, 4), 0)
  assert.equal(windows.cycle(0, 1, 0), -1)
})

test('computes snap zones and layout templates', () => {
  assert.deepEqual(windows.zoneFraction('top-right', 0.65), { fx: 0.65, fy: 0, fw: 0.35, fh: 0.5 })
  assert.equal(windows.clampSplitRatio(0.9), 0.75)
  assert.equal(windows.clampSplitRatio(0.1), 0.25)
  assert.equal(windows.SNAP_LAYOUTS.length, 4)
  assert.equal(windows.SNAP_LAYOUTS[2].slots[0].companionZone, 'top-right')
})

test('maps native pointer drags to work-area zones', () => {
  const monitor = {x: 0, y: 0, width: 1920, height: 1080, transform: 0, scale: 1, reserved: [0, 26, 0, 0]}
  const end = windows.dragEvent('community.tile-together:drag-end:0xA12:eDP-1:8:530')
  assert.deepEqual(end, {commit: true, address: '0xa12', output: 'eDP-1', x: 8, y: 530})
  assert.equal(windows.dragZone(end, monitor), 'left')
  assert.equal(windows.dragZone({x: 1908, y: 1040}, monitor), 'bottom-right')
  assert.equal(windows.dragZone({x: 960, y: 44}, monitor), 'bar')
  assert.equal(windows.dragZone({x: 960, y: 400}, monitor), '')
  const scaled = {x: -800, y: 100, width: 1600, height: 1000, transform: 0, scale: 2, reserved: [4, 20, 5, 8]}
  assert.equal(windows.dragZone({x: -787, y: 130}, scaled), 'top-left')
  assert.equal(windows.dragZone(end, {...monitor, reserved: []}), '')
  for (const payload of ['other:drag-end:0xb:DP-2:80:20',
    'community.tile-together:drag-end:0xgg:DP-2:8:9',
    'community.tile-together:drag-end:0xb:DP-2;command:10:20']) {
    assert.equal(windows.dragEvent(payload), null)
  }
})

test('keeps Herdr panes as distinct targets linked to the same host', () => {
  const host = { address: '0xa', app: 'org.omarchy.herdr', title: 'Herdr' }
  assert.deepEqual(windows.herdrPanes(host, {type: "snapshot", panes: []}), [])
  const panes = windows.herdrPanes(host, {type: "pane_list", panes: [
    {pane_id: 'w1:p1', terminal_id: 'term_a', terminal_title_stripped: '<a href=x>One</a>\x1b'},
    {pane_id: 'w1:p2', terminal_id: 'term_b'},
    {pane_id: 'w1:p1'},
    {pane_id: 'w1:p3'},
    {pane_id: 'invalid', terminal_id: 'term_c'},
  ]})
  assert.deepEqual(panes.map(pane => [pane.key, pane.address, pane.title]), [
    ['0xa:w1:p1', '0xa', '<a href=x>One</a>'],
    ['0xa:w1:p2', '0xa', 'Herdr'],
  ])
  assert.equal(windows.isSamePane({pane_id: 'w1:p1', terminal_id: 'term_a'}, 'w1:p1', 'term_a'), true)
  assert.equal(windows.isSamePane({pane_id: 'w1:p1', terminal_id: 'term_other'}, 'w1:p1', 'term_a'), false)
})

test('accepts optional arrow, ratio, and undo events with safe IDs', () => {
  assert.equal(windows.arrowEvent('community.tile-together:arrow:up'), 'up')
  assert.equal(windows.ratioEvent('community.tile-together:ratio:grow'), 'grow')
  assert.deepEqual(windows.undoEvent('community.tile-together:undo:try-1:DP-1:2:0xa:0xb'),
    { token: 'try-1', output: 'DP-1', workspace: 2, participants: ['0xa', '0xb'] })
  assert.equal(windows.undoEvent('community.tile-together:undo:try-1:DP-1:0:0xa'), null)
})

test('parses a snap result, including a layout with no free slot or a failed fit', () => {
  const prefix = 'community.tile-together:snap-result:corner-test:1:'
  assert.deepEqual(windows.snapResultEvent(prefix + 'ok:bottom-right:0xa,0xb'), {
    token: 'corner-test', workspace: 1, status: 'ok', zone: 'bottom-right', candidates: ['0xa', '0xb'],
  })
  assert.deepEqual(windows.snapResultEvent(prefix + 'ok::'), {
    token: 'corner-test', workspace: 1, status: 'ok', zone: '', candidates: [],
  })
  assert.equal(windows.snapResultEvent(prefix + 'fit::').status, 'fit')
  assert.equal(windows.snapResultEvent(prefix + 'ok:unknown:0xa'), null)
  assert.equal(windows.snapResultEvent(prefix + 'ok:top-left:invalid'), null)
  assert.deepEqual(windows.snapCompanionZones('top-right', 'left-two-right'), ['left', 'bottom-right'])
  assert.deepEqual(windows.snapCompanionZones('top-right'), ['top-left', 'bottom-right', 'left'])
})

test('accepts only up to two complete preview frames', () => {
  const prefix = 'community.tile-together:preview:2:'
  assert.deepEqual(windows.previewEvent(prefix + '965,36,945,634;965,680,945,390'),
    { token: '2', frames: [[965, 36, 945, 634], [965, 680, 945, 390]] })
  assert.deepEqual(windows.previewEvent(prefix), { token: '2', frames: [] })
  assert.equal(windows.previewEvent(prefix + '2,3,0,80'), null)
  assert.equal(windows.previewEvent(prefix + '2,3,4,5;2,3,4,5;2,3,4,5'), null)
})

test('accepts bounded pointer divider geometry', () => {
  const prefix = 'community.tile-together:divider:39:';
  assert.deepEqual(windows.dividerEvent(prefix + '0xab,y,1410,690,72,10,695,695,800'),
    { token: '39', handle: { peer: '0xab', axis: 'y', x: 1410, y: 690, width: 72,
      height: 10, at: 695, low: 695, high: 800 } });
  assert.deepEqual(windows.dividerEvent(prefix), { token: '39', handle: null });
  assert.equal(windows.dividerEvent(prefix + '0xab,x,1410,690,72,10,695,695,800'), null);
  assert.equal(windows.dividerEvent(prefix + '0xab,y,1410,690,72,10,810,695,800'), null);
})
