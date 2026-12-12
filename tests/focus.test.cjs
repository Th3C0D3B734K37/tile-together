const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const test = require('node:test')
const { activationScript } = require('../Focus.js')

const fixture = `
local scene = { id = 1 }
local parked = { special = true, name = "special:minimized" }
local monitor = {name = "test", width = 1920, height = 1080, scale = 1, reserved = {left=0, top=26, right=0, bottom=0}}
local a = { address = "0xa", stable_id = "a", mapped = true, workspace = scene, floating = true, monitor = monitor,
            at = {x=10,y=55}, size = {x=1900,y=1012},
            fullscreen_handler = "default", fullscreen = 1, fullscreen_client = 1 }
local b = { address = "0xb", stable_id = "b", mapped = true, workspace = parked, floating = true, monitor = monitor,
            at = {x=22,y=48}, size = {x=900,y=1010},
            fullscreen_handler = "default", fullscreen = 0, fullscreen_client = 0 }
local windows = { ["address:0xa"] = a, ["address:0xb"] = b }
local active = a
local raised
local denyFocus
scene.fullscreen_window = a

hl = {
    get_window = function(address) return windows[address] end,
    get_active_window = function() return active end,
    dsp = {
        focus = function(options) options.operation = "focus"; return options end,
        window = {
            move = function(options) options.operation = "move"; return options end,
            tag = function(options) options.operation = "tag"; return options end,
            fullscreen_state = function(options) options.operation = "fullscreen"; return options end,
            alter_zorder = function(options) options.operation = "raise"; return options end,
        },
    },
    dispatch = function(action)
        local window = action.window
        if action.operation == "focus" then
            if denyFocus or window.workspace == parked or window.workspace.fullscreen_window and window.workspace.fullscreen_window ~= window then
                return { ok = false }
            end
            active = window
        elseif action.operation == "fullscreen" then
            window.fullscreen = action.internal
            window.fullscreen_client = action.client
            window.workspace.fullscreen_window = action.internal ~= 0 and window or nil
        elseif action.operation == "move" then
            assert(action.follow == false)
            window.workspace = action.workspace == "1" and scene or parked
        elseif action.operation == "tag" then
            window.tags = window.tags or {}
            local tag = action.tag:sub(2)
            if action.tag:sub(1,1) == "+" then table.insert(window.tags, tag)
            else
                for index, value in ipairs(window.tags) do
                    if value == tag then table.remove(window.tags, index); break end
                end
            end
        elseif action.operation == "raise" then
            assert(action.mode == "top")
            raised = window
        end
        return { ok = true }
    end,
}
`

function runLua(source) {
  const result = spawnSync('lua', ['-'], { input: fixture + source, encoding: 'utf8' })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
}

const pick = (address, workspace, park) => '\ndo\n' + activationScript(address, workspace, park) + '\nend\n'

test('restores a parked window, suspends the maximizer, then re-maximizes it on return', () => {
  runLua(pick('0xB', 1) + `
    assert(active == b and raised == b and b.workspace == scene)
    assert(a.fullscreen == 0 and a.fullscreen_client == 0 and scene.fullscreen_window == nil)
  ` + pick('0xa') + `
    assert(active == a and raised == a)
    assert(a.fullscreen == 1 and a.fullscreen_client == 1 and scene.fullscreen_window == a)
    assert(next(tile_together_suspended_maxima) == nil)
  `)
})

test('skips floating z-order calls when activating a tiled window', () => {
  runLua('a.fullscreen = 0; scene.fullscreen_window = nil; b.workspace = scene; b.floating = false\n' + pick('0xb') + `
    assert(active == b and raised == nil)
  `)
})

test('keeps true fullscreen with its owner across a switch', () => {
  runLua('a.fullscreen = 2; a.fullscreen_client = 2; b.workspace = scene\n' + pick('0xb') + `
    assert(a.fullscreen == 0 and a.fullscreen_client == 2 and b.fullscreen == 0 and active == b)
  ` + pick('0xa') + `
    assert(active == a and a.fullscreen == 2 and a.fullscreen_client == 2)
  `)
})

test('restores parked windows but leaves other special workspaces under native control', () => {
  runLua(pick('0xb') + `assert(b.workspace == parked and active == a)`)
  runLua('parked.name = "special:scratchpad"\n' + pick('0xb', 1) + `assert(b.workspace == parked and active == a)`)
})

test('uses the dock only for a screen-sized float that covers a selected tile', () => {
  const geometry = 'a.fullscreen = 0; scene.fullscreen_window = nil; b.workspace = scene; b.floating = false\n'
  runLua(geometry + pick('0xb', 0, '0xa') + `
    assert(active == b and a.workspace == parked and a.tags[1] == "omarchy-minimized-from-1")
  ` + pick('0xa', 1, '0xb') + `
    assert(active == a and a.workspace == scene and a.floating and a.at.x == 10 and a.size.x == 1900)
  `)
  runLua(geometry + 'a.size.x = 750\n' + pick('0xb', 0, '0xa') + `assert(active == b and a.workspace == scene)`)
  runLua(geometry + pick('0xb', 0, '0xc') + `assert(active == b and a.workspace == scene)`)
  runLua(geometry + 'denyFocus = true\n' + pick('0xb', 0, '0xa') + `assert(a.workspace == scene and #a.tags == 0)`)
})

test('restores the previous maximization when the requested focus fails', () => {
  runLua('b.workspace = scene; denyFocus = true\n' + pick('0xb') + `
    assert(a.fullscreen == 1 and a.fullscreen_client == 1 and active == a)
    assert(next(tile_together_suspended_maxima) == nil)
  `)
})

test('keeps stock cycling armed when the target vanishes or activation fails', () => {
  runLua(`
    local step, release, deadline
    local stock_cycles = 0
    o = {
        rebind = function(chord, _, run) if chord == "ALT + TAB" then step = run end end,
        bind = function(chord, _, run) if chord == "ALT + code:64" then release = run end end,
    }
    hl.dsp.event = function() return { operation = "event" } end
    hl.dsp.window.cycle_next = function() return { operation = "cycle" } end
    hl.timer = function(run) deadline = run end
    local dispatch = hl.dispatch
    hl.dispatch = function(action)
        if action.operation == "cycle" then stock_cycles = stock_cycles + 1 end
        return dispatch(action)
    end
    dofile("hypr/alt-tab.lua")

    step()
    release()
    windows["address:0xb"] = nil
    ${activationScript('0xb', 1, '', 1)}
    deadline()
    assert(stock_cycles == 1 and active == a)

    windows["address:0xb"] = b
    ${activationScript('0xb', 1, '', 1)}
    assert(b.workspace == parked and active == a)

    step()
    release()
    denyFocus = true
    ${activationScript('0xb', 1, '', 2)}
    assert(b.workspace == parked and a.fullscreen == 1)
    deadline()
    assert(stock_cycles == 2 and active == a)

    step()
    release()
    denyFocus = false
    ${activationScript('0xb', 1, '', 3)}
    deadline()
    assert(active == b and stock_cycles == 2)
  `)
})

test('validates activation inputs before generating Lua', () => {
  assert.throws(() => activationScript('0xa"'), /Invalid window address/)
  for (const invalid of [-1, 2.1, '1', 2147483647, null]) {
    assert.throws(() => activationScript('0xa', invalid), /Invalid restore workspace/)
  }
  assert.throws(() => activationScript('0xa', 0, '', '1'), /Invalid switch gesture/)
})
