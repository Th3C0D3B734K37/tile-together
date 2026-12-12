const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { snapScript, adjustSplitScript, arrowSnapScript, expandScript, undoScript } = require('../SnapLayout.js');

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
    plugin = { hyprbars = {} },
    get_window = function(selector)
        for _, window in ipairs(windows) do if selector == "address:" .. window.address then return window end end
    end,
    get_monitor = function(name) if name == monitor.name then return monitor end end,
    get_active_window = function() return current end,
    get_workspace_windows = function(name)
        local result = {}
        for _, window in ipairs(windows) do
            if name == tostring(window.workspace.id) then table.insert(result, window) end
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

test('matches rule-applied omarchy-titlebar* array tags and excludes explicitly self-framed Chromium', () => {
  runLua(`
    first.tags = {"omarchy-titlebar*", "terminal*"}
    second.tags = {"omarchy-titlebar*", "chromium-based-browser*"}
    second.class = "chromium"
    second.csd = true
    ${snapScript('0xa', '0xb', 'DP-1', 'left', { ratio: 0.65 })}
    assert(first.floating and second.floating)
    assert(first.at.y == 78 and first.size.y == 722)
    assert(second.at.y == 54 and second.size.y == 746)
    assert(first.size.x > second.size.x)
  `);
});

test('snaps within the 1920×1054 work area and allows for the system titlebar on Chromium', () => {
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
      second.tags = {"omarchy-titlebar*", "chromium-based-browser*"}
      second.class = "chromium"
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
    ${arrowSnapScript('0xa', 'DP-1', 'left')}
    assert(first.floating and tile_together_snap_state["0xa"].zone == "left")
    ${arrowSnapScript('0xa', 'DP-1', 'up')}
    assert(tile_together_snap_state["0xa"].zone == "top-left")
    ${arrowSnapScript('0xa', 'DP-1', 'up')}
    assert(tile_together_snap_state["0xa"].zone == "maximize")
    ${arrowSnapScript('0xa', 'DP-1', 'down')}
    assert(tile_together_snap_state["0xa"] == nil)
    assert(first.at.x == -1000 and first.at.y == 150 and first.size.x == 500 and first.size.y == 400)
  `);
});

test('undo coalesces staging and pairing while restoring only the chosen floats', () => {
  const options = { token: 'arrange-1' };
  runLua(`
    first.tags = {"omarchy-floating-workspace"}
    second.at = {x=-800, y=220}
    ${snapScript('0xa','','DP-1','left',options)}
    ${snapScript('0xa','0xb','DP-1','left',options)}
    assert(last_event == "community.tile-together:undo:arrange-1:DP-1:1:0xa:0xb")
    ${undoScript('arrange-1')}
    assert(first.at.x == -1000 and first.at.y == 150 and first.size.x == 500)
    assert(second.at.x == -800 and second.at.y == 220 and second.size.x == 500)
  `);
});

test('undo preserves a manual move between staging and pairing', () => {
  const options = { token: 'manual-move' };
  runLua(`
    ${snapScript('0xa', '', 'DP-1', 'left', options)}
    first.at.x = first.at.x + 100
    local before_pair = first.at.x
    ${snapScript('0xa', '0xb', 'DP-1', 'left', options)}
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
      assert(last_event == "community.tile-together:snap-result:corner-test:1:ok:${sibling}:0xb")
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
    assert(last_event == "community.tile-together:snap-result:corner-test:1:ok:top-left:")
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
    assert(last_event:find("layout%-test:1:ok::"))
    assert(last_event:find("0xb") and last_event:find("0xc"))
    assert(second.size.x == left_width and third.at.y == lower_y)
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
