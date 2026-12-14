const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const {
  snapScript, previewScript, adjustSplitScript, resizeStackScript, dividerScript, arrowSnapScript, expandScript, undoScript,
} = require('../SnapLayout.js');

const fixture = `
local monitor = {
    name = "DP-1", x = -1280, y = 12, width = 2560, height = 1600, scale = 2,
    reserved = { left = 0, top = 30, right = 0, bottom = 0 },
}
local active = { id = 1, name = "1", monitor = monitor, tiled_layout = "dwindle" }
local regular = { id = 2, name = "2", monitor = monitor, tiled_layout = "dwindle" }
local parked = { name = "special:minimized", special = true }
monitor.active_workspace = active
local function fixture_window(address, workspace)
    return {
        address = address, stable_id = address, workspace = workspace, mapped = true, floating = true, fullscreen = 0,
        class = "foot", title = "term",
        at = { x = -1000, y = 150 }, size = { x = 500, y = 400 }, monitor = monitor, tags = {},
    }
end
local first = fixture_window("0xa", active)
local second = fixture_window("0xb", active)
local third = fixture_window("0xc", active)
local windows = {first, second, third}
local current = first
local action_count = 0
local fail_resize = nil
local ignore_move = nil
local ignore_focus = false
local last_event
local split_ratio_arg
local settle

hl = {
    timer = function(callback, options)
        assert(options.type == "oneshot" and options.timeout > 0)
        settle = callback
    end,
    plugin = {
        hyprbars = {},
        tile_together = { window_metrics = function(address)
            for _, window in ipairs(windows) do
                if window.address == address then return window.metrics end
            end
        end },
    },
    get_window = function(selector)
        for _, window in ipairs(windows) do if selector == "address:" .. window.address then return window end end
    end,
    get_monitor = function(name) if name == monitor.name then return monitor end end,
    get_active_window = function() return current end,
    get_windows = function() return windows end,
    get_workspace_windows = function(name)
        local result = {}
        for _, window in ipairs(windows) do
            if name == (window.workspace.special and window.workspace.name or tostring(window.workspace.id)) then
                table.insert(result, window)
            end
        end
        return result
    end,
    get_config = function(name)
        if name == "general.gaps_out" then return 12 end
        if name == "general.gaps_in" then return 5 end
        if name == "general.border_size" then return 2 end
        if name == "plugin.hyprbars.bar_height" then return 24 end
    end,
    dsp = {
        event = function(message) return { type = "event", message = message } end,
        focus = function(spec) return { type = "focus", spec = spec } end,
        layout = function(message) return { type = "layout", message = message } end,
        window = {
            float = function(spec) return { type = "float", spec = spec } end,
            fullscreen_state = function(spec) return { type = "fullscreen_state", spec = spec } end,
            move = function(spec) return { type = "move", spec = spec } end,
            resize = function(spec) return { type = "resize", spec = spec } end,
        },
    },
}

local split = ""
function hl.dispatch(action)
    local spec = action.spec
    local kind = action.type
    action_count = action_count + 1
    if kind == "float" then
        spec.window.floating = spec.action == "on"
        if not spec.window.floating then
            spec.window.at.y = 60
            spec.window.size.x = 620
            if split == "preselect r" then
                spec.window.at.x = -640
                current.at.x = -1260
            elseif split == "preselect l" then
                spec.window.at.x = -1260
                current.at.x = -640
            end
        end
    elseif kind == "fullscreen_state" then
        spec.window.fullscreen = spec.internal
        spec.window.fullscreen_client = spec.client
    elseif kind == "move" and spec.workspace then
        spec.window.workspace = assert(({["1"] = active, ["2"] = regular, ["special:minimized"] = parked})[spec.workspace])
    elseif kind == "move" then
        if spec.window ~= ignore_move then spec.window.at = { x = spec.x, y = spec.y } end
    elseif kind == "resize" then
        if spec.window == fail_resize then return { ok = false } end
        spec.window.size = { x = spec.x, y = spec.y }
    elseif kind == "focus" then
        if not ignore_focus then current = spec.window end
    elseif kind == "layout" then
        split = action.message
        if string.find(action.message, "^splitratio ") then split_ratio_arg = action.message end
    elseif kind == "event" then
        last_event = action.message
    end
    return { ok = true }
end
`;

function runLua(source) {
  const result = spawnSync('lua', ['-'], { input: fixture + source, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
}

test('validates target addresses, monitor, zone, ratio, and expand workspace', () => {
  assert.throws(() => snapScript('0xa','0xA','DP-1','right'), /different windows/);
  assert.throws(() => snapScript('title:bad','0xb','DP-1','right'), /window address/);
  assert.throws(() => snapScript('0xa','0xb','bad"monitor','right'), /monitor name/);
  assert.throws(() => snapScript('0xa','0xb','DP-1','middle'), /snap zone/);
  assert.throws(() => snapScript('0xa','0xb','DP-1','constructor'), /snap zone/);
  assert.throws(() => snapScript('0xa','0xb','DP-1','left', { ratio: 0.9 }), /split ratio/);
  assert.throws(() => adjustSplitScript('0xa','0xA','DP-1',0.5), /different windows/);
  assert.throws(() => expandScript('0xa','DP-1',0,'left'), /snap workspace/);
  assert.throws(() => undoScript('bad"token'), /undo token/);
});

test('matches rule-applied Omarchy titlebar tags and respects client-side decorations', () => {
  runLua(`
    first.tags = {"omarchy-titlebar*", "terminal*"}
    second.tags = {"omarchy-titlebar*"}
    second.csd = true
    ${snapScript('0xa', '0xb', 'DP-1', 'left', { ratio: 0.65 })}
    assert(first.floating and second.floating)
    assert(first.at.y == 78 and first.size.y == 722)
    assert(second.at.y == 54 and second.size.y == 746)
    assert(first.size.x > second.size.x)
  `);
});

test('snaps within the 1920×1054 work area with and without the system titlebar', () => {
  for (const csd of ['false', 'nil', 'true']) {
    const titleHeight = csd === 'true' ? 0 : 30;
    runLua(`
      monitor.x, monitor.y = 0, 0
      monitor.width, monitor.height, monitor.scale = 1920, 1080, 1
      monitor.reserved.top = 26
      local get_config = hl.get_config
      hl.get_config = function(key)
          if key == "plugin.hyprbars.bar_height" then return 30 end
          if key == "general.gaps_out" then return 10 end
          return get_config(key)
      end
      second.tags = {"omarchy-titlebar*"}
      second.csd = ${csd}
      do
        ${snapScript('0xb', '', 'DP-1', 'right')}
      end
      assert(second.at.x == 965 and second.size.x == 945)
      assert(second.at.y - ${titleHeight} == 36)
      assert(second.at.y + second.size.y == 1070)
    `);
  }
});

test('places quarter zones cleanly inside reserved work area', () => {
  runLua(`
    first.tags = {"omarchy-titlebar*"}
    ${snapScript('0xa', '0xb', 'DP-1', 'top-left')}
    assert(first.floating and second.floating)
    assert(first.at.y - 24 >= 54)
    assert(second.at.x > first.at.x and second.at.y < first.at.y)
    assert(first.at.y + first.size.y < 800)
  `);
});

test('uses native Dwindle placement for 50/50 two-window pairs on non-floating workspaces', () => {
  for (const side of ['left', 'right']) {
    runLua(`
      third.workspace = regular
      ${snapScript('0xa','0xb','DP-1',side)}
      assert(not first.floating and not second.floating and split == "preselect default")
      assert(first.workspace == second.workspace and second.workspace == active)
      assert(${side === 'left' ? 'first.at.x < second.at.x' : 'second.at.x < first.at.x'})
    `);
  }
});

test('resizes shared seam for both floating and Dwindle pairs', () => {
  runLua(`
    first.tags = {"omarchy-floating-workspace", "omarchy-titlebar*"}
    ${snapScript('0xa', '0xb', 'DP-1', 'left')}
    local even_width = first.size.x
    ${adjustSplitScript('0xa', '0xb', 'DP-1', 0.65, 'left', 'right')}
    assert(first.size.x > even_width and second.size.x < even_width)
    assert(first.at.x + first.size.x < second.at.x)
  `);
  runLua(`
    third.workspace = regular
    ${snapScript('0xa', '0xb', 'DP-1', 'left')}
    ${adjustSplitScript('0xa', '0xb', 'DP-1', 0.65, 'left', 'right')}
    assert(split_ratio_arg == "splitratio 1.3000 exact")
  `);
});

test('native seam resizing is limited to the sole side-by-side pair on the active Dwindle workspace', () => {
  for (const invalidate of [
    'third.workspace = active; third.floating = false',
    'active.tiled_layout = "master"',
    'monitor.active_workspace = regular',
    'monitor.special_workspace = parked',
    'second.monitor = { name = "DP-2" }',
    'second.at.y = first.at.y + first.size.y',
    'second.floating = true',
    'first.fullscreen = 1',
  ]) {
    runLua(`
      third.workspace = regular
      ${snapScript('0xa', '0xb', 'DP-1', 'left')}
      ${invalidate}
      local before_actions = action_count
      local ok, issue = pcall(function()
        ${adjustSplitScript('0xa', '0xb', 'DP-1', 0.65, 'left', 'right')}
      end)
      assert(not ok and issue:find("The snapped layout has changed", 1, true) and action_count == before_actions)
    `);
  }
  runLua(`
    third.workspace = regular
    ${snapScript('0xa', '0xb', 'DP-1', 'left')}
    current = second
    ignore_focus = true
    local ok, issue = pcall(function()
      ${adjustSplitScript('0xa', '0xb', 'DP-1', 0.65, 'left', 'right')}
    end)
    assert(not ok and issue:find("Could not focus the split", 1, true) and split_ratio_arg == nil)
  `);
});

test('seam resizing preserves manually rearranged floating windows', () => {
  runLua(`
    ${snapScript('0xa', '0xb', 'DP-1', 'left')}
    first.at.x = first.at.x + 40
    local before_actions = action_count
    local ok, issue = pcall(function()
      ${adjustSplitScript('0xa', '0xb', 'DP-1', 0.65, 'left', 'right')}
    end)
    assert(not ok and issue:find("The snapped layout has changed", 1, true) and action_count == before_actions)
  `);
});

test('rolls back both windows when a move reports success without reaching the intended zone', () => {
  runLua(`
    ignore_move = second
    second.at.x, second.at.y = -940, 54
    current = third
    local ok, issue = pcall(function()
      ${snapScript('0xa', '0xb', 'DP-1', 'left', { token: 'failed-move' })}
    end)
    assert(not ok and issue:find("did not reach its snap zone", 1, true))
    assert(first.at.x == -1000 and first.at.y == 150 and first.size.x == 500 and first.size.y == 400)
    assert(second.at.x == -940 and second.at.y == 54 and second.size.x == 500 and second.size.y == 400)
    assert(current == third and tile_together_snap_state == nil and tile_together_snap_undo == nil)
  `);
});

test('supports Windows-style Super+Arrow progression and restore', () => {
  runLua(`
    first.tags = {"omarchy-titlebar*"}
    do ${arrowSnapScript('0xa', 'DP-1', 'left')} end
    assert(first.floating and tile_together_snap_state["0xa"].zone == "left")
    do ${arrowSnapScript('0xa', 'DP-1', 'up')} end
    assert(tile_together_snap_state["0xa"].zone == "top-left")
    do ${arrowSnapScript('0xa', 'DP-1', 'up')} end
    assert(tile_together_snap_state["0xa"].zone == "maximize")
    do ${arrowSnapScript('0xa', 'DP-1', 'down')} end
    assert(tile_together_snap_state["0xa"] == nil)
    assert(first.at.x == -1000 and first.at.y == 150 and first.size.x == 500 and first.size.y == 400)
  `);
});

test('undo coalesces staging and pairing while restoring only the chosen floats', () => {
  const options = { token: 'arrange-1' };
  runLua(`
    first.tags = {"omarchy-floating-workspace"}
    second.at = {x=-800, y=220}
    do ${snapScript('0xa','','DP-1','left',options)} end
    do ${snapScript('0xa','0xb','DP-1','left',options)} end
    assert(last_event == "community.tile-together:undo:arrange-1:DP-1:1:0xa:0xb")
    ${undoScript('arrange-1')}
    assert(first.at.x == -1000 and first.at.y == 150 and first.size.x == 500)
    assert(second.at.x == -800 and second.at.y == 220 and second.size.x == 500)
  `);
});

test('undo preserves a manual move between staging and pairing', () => {
  const options = { token: 'manual-move' };
  runLua(`
    do ${snapScript('0xa', '', 'DP-1', 'left', options)} end
    first.at.x = first.at.x + 100
    local before_pair = first.at.x
    do ${snapScript('0xa', '0xb', 'DP-1', 'left', options)} end
    ${undoScript('manual-move')}
    assert(first.at.x == before_pair)
  `);
});

test('tolerates minor compositor fractional-scale rounding inside work-area check', () => {
  runLua(`
    local orig_dispatch = hl.dispatch
    hl.dispatch = function(action)
      local res = orig_dispatch(action)
      if action.type == "move" and not action.spec.workspace then
        action.spec.window.at.y = action.spec.window.at.y - 1
        action.spec.window.size.x = action.spec.window.size.x + 1
      end
      return res
    end
    ${snapScript('0xa', '', 'DP-1', 'right')}
    assert(first.floating)
  `);
});

test('corner assist leaves an occupied half alone and offers the free quarter on the same side', () => {
  for (const [half, corner, preferred, sibling] of [
    ['left', 'top-right', 'top-left', 'bottom-right'],
    ['left', 'bottom-right', 'bottom-left', 'top-right'],
    ['right', 'top-left', 'top-right', 'bottom-left'],
    ['right', 'bottom-left', 'bottom-right', 'top-left'],
  ]) {
    const options = { token: 'corner-test', assistZones: [preferred, sibling] };
    runLua(`
      second.tags = {"omarchy-titlebar*"}
      do ${snapScript('0xb', '', 'DP-1', half)} end
      local half_x, half_y, half_w, half_h = second.at.x, second.at.y, second.size.x, second.size.y
      tile_together_snap_state = nil
      do ${snapScript('0xa', '', 'DP-1', corner, options)} end
      settle()
      assert(last_event == "community.tile-together:snap-result:corner-test:1:ok:${sibling}:0xc")
      do ${snapScript('0xa', '0xc', 'DP-1', corner, { ...options, companionZone: sibling })} end
      settle()
      assert(second.at.x == half_x and second.at.y == half_y and second.size.x == half_w and second.size.y == half_h)
      assert(first.at.x == third.at.x and first.size.x == third.size.x)
      assert(first.at.y + first.size.y < third.at.y or third.at.y + third.size.y < first.at.y)
    `);
  }
});

test('corner assist keeps the ordinary two-window suggestion and rechecks occupied slots on selection', () => {
  const topRight = { token: 'corner-test', assistZones: ['top-left', 'bottom-right'] };
  runLua(`
    do ${snapScript('0xa', '', 'DP-1', 'top-right', topRight)} end
    settle()
    assert(last_event == "community.tile-together:snap-result:corner-test:1:ok:top-left:0xb,0xc")
    do ${snapScript('0xc', '', 'DP-1', 'left')} end
    local before = action_count
    local ok = pcall(function()
      ${snapScript('0xa', '0xb', 'DP-1', 'top-right', topRight)}
    end)
    assert(not ok and action_count == before)
    do ${snapScript('0xb', '', 'DP-1', 'bottom-right')} end
    do ${snapScript('0xa', '', 'DP-1', 'top-right', topRight)} end
    settle()
    assert(last_event:find("corner%-test:1:ok::"))
  `);
});

test('the three-slot layout keeps a wide left window and a filled lower-right slot in place', () => {
  runLua(`
    do ${snapScript('0xb', '', 'DP-1', 'left', { ratio: 0.65 })} end
    do ${snapScript('0xc', '', 'DP-1', 'bottom-right')} end
    local left_width, lower_y = second.size.x, third.at.y
    tile_together_snap_state = nil
    do ${snapScript('0xa', '', 'DP-1', 'top-right', { token: 'layout-test', assistZones: ['left', 'bottom-right'] })} end
    settle()
    assert(last_event == "community.tile-together:snap-result:layout-test:1:ok::")
    assert(second.size.x == left_width and third.at.y == lower_y)
  `);
});

test('previews and applies the same two frames around a constrained window without moving the other column', () => {
  const options = { token: 'stack', assistZones: ['left', 'bottom-right'] };
  runLua(`
    monitor.x, monitor.y = 0, 0
    monitor.width, monitor.height, monitor.scale = 1920, 1080, 1
    monitor.reserved.top = 26
    for _, window in ipairs(windows) do
        window.tags = {"omarchy-floating-workspace"}
        window.metrics = {top = 30, border = 2}
    end
    do ${snapScript('0xb', '', 'DP-1', 'left', { ratio: 0.65 })} end
    do ${snapScript('0xc', '', 'DP-1', 'bottom-right')} end
    local left_box = table.concat({second.at.x, second.at.y, second.size.x, second.size.y}, ",")
    local old_lower_top = third.at.y
    first.metrics.min_height = 600
    local before = action_count
    do ${previewScript('0xa', 'DP-1', 'top-right', 0.5, '1')} end
    assert(action_count == before + 1)
    local preview = assert(last_event:match("^community%.tile%-together:preview:1:(.+)$"))
    do ${snapScript('0xa', '', 'DP-1', 'top-right', options)} end
    settle()
    assert(last_event == "community.tile-together:snap-result:stack:1:ok::")
    local function frame(window)
      return table.concat({window.at.x - 2, window.at.y - 32, window.size.x + 4, window.size.y + 34}, ",")
    end
    assert(preview == frame(first) .. ";" .. frame(third))
    assert(first.size.y == 600 and third.at.y > old_lower_top)
    assert(first.at.y + first.size.y + 4 < third.at.y - 30 and third.at.y + third.size.y + 2 <= 1080)
    assert(second.at.x + second.size.x + 4 < first.at.x)
    assert(left_box == table.concat({second.at.x, second.at.y, second.size.x, second.size.y}, ","))
    do ${undoScript('stack')} end
    assert(third.at.y == old_lower_top)
  `);
});

test('leaves a Dwindle or Scrolling tile in its native layout on a stray snap request', () => {
  for (const layout of ['dwindle', 'scrolling']) {
    runLua(`
      active.tiled_layout = "${layout}"
      first.floating = false
      local ok = pcall(function()
        ${snapScript('0xa', '', 'DP-1', 'top-right')}
      end)
      assert(not ok and not first.floating and action_count == 0)
      do ${arrowSnapScript('0xa', 'DP-1', 'left')} end
      assert(not first.floating and action_count == 1)
    `);
  }
});

test('uses a wider-than-half anchor and offers a candidate that can move the divider', () => {
  const options = { token: 'wide', assistZones: ['right'] };
  runLua(`
    third.workspace = regular
    for _, window in ipairs({first, second}) do window.tags = {"omarchy-floating-workspace"} end
    second.metrics = {min_width = 750}
    do ${previewScript('0xb', 'DP-1', 'right', 0.5, '1')} end
    assert(last_event:match(",750,%d+$"))
    do ${snapScript('0xa','','DP-1','left', options)} end
    settle()
    assert(last_event == "community.tile-together:snap-result:wide:1:ok:right:0xb")
    do ${snapScript('0xa','0xb','DP-1','left', options)} end
    settle()
    assert(second.size.x == 750 and first.at.x + first.size.x < second.at.x)
    local free_width = first.size.x
    first.at.y = first.at.y + 20
    third.workspace = active
    third.tags = first.tags
    do ${snapScript('0xc','','DP-1','top-left')} end
    assert(third.at.x == first.at.x and third.size.x == free_width)
  `);
});

test('does not resize a stale side-by-side pair into a third frame and resizes the active stack instead', () => {
  runLua(`
    for _, window in ipairs(windows) do window.tags = {"omarchy-floating-workspace"} end
    first.metrics = {min_height = 480}
    do ${snapScript('0xb','0xc','DP-1','left',{companionZone:'bottom-right'})} end
    do ${snapScript('0xa','','DP-1','top-right')} end
    local lowHeight, leftWidth = third.size.y, second.size.x
    local ok = pcall(function()
      ${adjustSplitScript('0xb','0xc','DP-1',0.4,'left','bottom-right')}
    end)
    assert(not ok and third.size.y == lowHeight and second.size.x == leftWidth)
    do ${resizeStackScript('0xc', 'DP-1', true)} end
    assert(first.size.y == 480 and third.size.y == lowHeight)
    do ${resizeStackScript('0xc', 'DP-1', false)} end
    assert(first.size.y > 480 and third.size.y < lowHeight and second.size.x == leftWidth)
    do ${resizeStackScript('0xc', 'DP-1', true)} end
    assert(first.size.y == 480 and third.size.y == lowHeight)
  `);
});

test('restores untouched snap participants if the work area changes before verification', () => {
  runLua(`
    first.tags = {"omarchy-floating-workspace"}
    first.metrics = {min_height = 480}
    do ${snapScript('0xc','','DP-1','bottom-right')} end
    local top = third.at.y
    do ${snapScript('0xa','','DP-1','top-right',{token:'stale',assistZones:[]})} end
    assert(third.at.y > top)
    monitor.reserved.top = monitor.reserved.top + 15
    settle()
    assert(last_event == "community.tile-together:snap-result:stale:1:changed::")
    assert(third.at.y == top and first.at.y == 150 and tile_together_snap_undo == nil)
  `);
});

test('pointer divider revalidates a narrow gap, clamps size, and leaves unrelated windows alone', () => {
  const request = (at, delta) => dividerScript('0xa', 'DP-1', 'pointer', { peer: '0xb', at, delta });
  runLua(`
    first.tags, second.tags = {"omarchy-floating-workspace"}, {"omarchy-floating-workspace"}
    first.metrics = {min_width = 610}
    third.workspace = regular
    do ${snapScript('0xa','0xb','DP-1','left')} end
    local before = action_count
    do ${dividerScript('0xa', 'DP-1', '1')} end
    assert(action_count == before + 1)
    assert(last_event:find("divider:1:0xb,x,635,", 1, true))
    local old_width = first.size.x
    do ${request(637, 90)} end
    assert(first.size.x == old_width)
    do ${request(640, -90)} end
    assert(first.size.x == 610)
    do ${request(627, 30)} end
    assert(first.size.x == 640 and second.at.x > first.at.x + first.size.x)
    local end_width = first.size.x
    third.workspace = active
    third.at, third.size = {x = -700, y = 250}, {x = 200, y = 250}
    do ${dividerScript('0xa', 'DP-1', '2')} end
    assert(last_event == "community.tile-together:divider:2:")
    do ${request(657, 25)} end
    assert(first.size.x == end_width and third.at.x == -700 and third.size.y == 250)
  `);
});

test('expands and restores a floating snapped pair using its measured decorated frames', () => {
  runLua(`
    third.workspace = regular
    first.tags = {"omarchy-floating-workspace"}
    second.tags = {"omarchy-floating-workspace", "omarchy-minimized-from-1"}
    first.metrics = {border = 7, top = 24}
    second.metrics = {border = 3, top = 24}
    do ${snapScript('0xa','0xb','DP-1','left')} end
    local paired = first.size.x
    second.workspace = parked
    do ${expandScript('0xa','DP-1',1,'left')} end
    assert(first.size.x > paired and second.workspace == parked)
    do ${snapScript('0xa','0xb','DP-1','left',{restore:true})} end
    assert(first.size.x == paired and second.workspace == active)
  `);
});

test('a delayed client minimum restores a visible window and suppresses Snap Assist', () => {
  runLua(`
    first.tags = {"omarchy-titlebar*"}
    first.at.y, first.size.y = 700, 600
    do ${snapScript('0xa', '', 'DP-1', 'bottom-left', {token: 'size-test', assistZones: ['bottom-right', 'top-left']})} end
    assert(last_event == nil and tile_together_snap_state == nil)
    first.at.y = first.at.y - (600 - first.size.y) / 2
    first.size.y = 600
    settle()
    assert(last_event == "community.tile-together:snap-result:size-test:1:fit::")
    assert(first.at.y == 200 and first.size.y == 600)
    assert(second.at.y == 150 and tile_together_snap_state == nil and tile_together_snap_undo == nil)
  `);
});

test('two windows with the same app ID are offered according to individual size limits', () => {
  const options = { token: 'same-app', assistZones: ['bottom-right', 'right'] };
  runLua(`
    second.class, third.class = "same-app", "same-app"
    second.metrics = {min_height = 600, top = 24}
    third.metrics = {min_height = 200, top = 24}
    do ${snapScript('0xa', '', 'DP-1', 'bottom-left', options)} end
    settle()
    assert(last_event == "community.tile-together:snap-result:same-app:1:ok:bottom-right:0xc")
    local before = action_count
    do ${snapScript('0xa', '0xb', 'DP-1', 'bottom-left', { ...options, companionZone: 'bottom-right' })} end
    assert(last_event == "community.tile-together:snap-result:same-app:1:fit::")
    assert(action_count == before + 1 and second.at.y == 150 and second.size.y == 400)
    third.workspace = regular
    do ${snapScript('0xa', '', 'DP-1', 'bottom-left', options)} end
    settle()
    assert(last_event == "community.tile-together:snap-result:same-app:1:ok:right:0xb")
  `);
});

test('rejects an impossible drop before resizing and fits a fixed-size window inside its slot', () => {
  const options = { token: 'limit-test', assistZones: ['top-right'] };
  runLua(`
    first.metrics = {min_height = 600, top = 24}
    local before = action_count
    do ${snapScript('0xa', '', 'DP-1', 'top-left', options)} end
    assert(last_event == "community.tile-together:snap-result:limit-test:1:fit::")
    assert(action_count == before + 1 and first.at.y == 150 and first.size.y == 400)
    first.metrics = {min_width = 300, max_width = 300, min_height = 200, max_height = 200, top = 24}
    do ${snapScript('0xa', '', 'DP-1', 'bottom-right', options)} end
    settle()
    assert(first.size.x == 300 and first.size.y == 200)
    assert(first.at.x + first.size.x == -12 and first.at.y + first.size.y == 800)
  `);
});

test('Snap Assist still offers a fitting window parked from this workspace', () => {
  runLua(`
    second.workspace = parked
    second.tags = {"omarchy-minimized-from-1"}
    second.metrics = {min_width = 360, min_height = 220, top = 24}
    third.workspace = regular
    do ${snapScript('0xa', '', 'DP-1', 'right', {token: 'parked-test', assistZones: ['left']})} end
    settle()
    assert(last_event == "community.tile-together:snap-result:parked-test:1:ok:left:0xb")
  `);
});
