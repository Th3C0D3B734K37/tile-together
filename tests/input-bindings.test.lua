local function fixture()
  local bindings = {}
  local function record(kind)
    return function(chord, _, event, options)
      bindings[#bindings + 1] = {kind = kind, chord = chord, event = event, options = options}
    end
  end
  o = {bind = record("bind"), rebind = record("rebind")}
  local events, timers = {}, {}
  local repeat_timers = {}
  hl = {
    dsp = {
      event = function(event) return event end,
      window = { cycle_next = function(options) return options.next and "stock-next" or "stock-previous" end },
    },
    timer = function(callback, options)
      assert(options.type == "oneshot")
      if options.timeout == 125 then
        repeat_timers[#repeat_timers + 1] = callback
      else
        assert(options.timeout == 850)
        timers[#timers + 1] = callback
      end
    end,
    dispatch = function(event) events[#events + 1] = event; return {ok = true} end,
  }
  return bindings, events, timers, repeat_timers
end

local switcher, events, timers = fixture()
dofile("hypr/alt-tab.lua")
assert(#switcher == 6)
assert(switcher[1].kind == "rebind" and switcher[1].chord == "ALT + TAB")
assert(switcher[2].kind == "rebind" and switcher[2].chord == "ALT + SHIFT + TAB")
assert(switcher[1].options.repeating and switcher[2].options.repeating)
local tab_up = switcher[6]
assert(tab_up.chord == "ALT + TAB" and tab_up.options.release and tab_up.options.ignore_mods and tab_up.options.non_consuming)
assert(switcher[3].chord == "ALT + ESCAPE" and switcher[3].options.auto_consuming)
assert(switcher[3].event().ok == false and #events == 0)
switcher[1].event()
assert(events[#events] == "community.tile-together:next:1")
tab_up.event()
assert(switcher[3].event().ok == true and events[#events] == "community.tile-together:switch-cancel:1")
assert(switcher[3].event().ok == false)
for index, code in ipairs({64, 108}) do
  local release = switcher[index + 3]
  assert(release.chord == "ALT + code:" .. code)
  assert(release.options.release and release.options.non_consuming)
  switcher[2].event()
  local id = index + 1
  assert(events[#events] == "community.tile-together:previous:" .. id)
  tab_up.event()
  release.event()
  assert(events[#events] == "community.tile-together:commit:" .. id)
  if index == 1 then
    assert(tile_together_activate(id, function() return true end))
    timers[index]()
    assert(events[#events] == "community.tile-together:commit:" .. id)
  else
    timers[index]()
    assert(events[#events] == "stock-previous")
    assert(not tile_together_activate(id, function() error("expired gesture ran") end))
  end
end

local repeat_keys, repeat_events, _, repeat_timers = fixture()
dofile("hypr/alt-tab.lua")
local next_window, reverse, cancel, alt_up, release_tab =
  repeat_keys[1].event, repeat_keys[2].event, repeat_keys[3].event, repeat_keys[4].event, repeat_keys[6].event
next_window()
next_window()
next_window()
assert(#repeat_events == 2 and repeat_events[2] == "community.tile-together:next:1")
repeat_timers[1]()
next_window()
assert(#repeat_events == 3)
alt_up()
repeat_timers[2]()
next_window()
assert(#repeat_events == 4 and repeat_events[4] == "community.tile-together:commit:1")
release_tab()
reverse()
reverse()
cancel()
repeat_timers[3]()
reverse()
assert(#repeat_events == 7 and repeat_events[7] == "community.tile-together:switch-cancel:2")
release_tab()
reverse()
release_tab()
reverse()
assert(#repeat_events == 9 and repeat_events[8] == "community.tile-together:previous:3"
  and repeat_events[9] == repeat_events[8])
assert(tile_together_activate(3, function() return true end))
reverse()
alt_up()
assert(#repeat_events == 9)
release_tab()

local snapkeys = fixture()
dofile("hypr/snap-keys.lua")
assert(#snapkeys == 6)
assert(snapkeys[1].kind == "rebind" and snapkeys[1].chord == "SUPER + LEFT" and snapkeys[1].event == "community.tile-together:arrow:left")
assert(snapkeys[2].kind == "rebind" and snapkeys[2].chord == "SUPER + RIGHT" and snapkeys[2].event == "community.tile-together:arrow:right")
assert(snapkeys[3].kind == "rebind" and snapkeys[3].chord == "SUPER + UP" and snapkeys[3].event == "community.tile-together:arrow:up")
assert(snapkeys[4].kind == "rebind" and snapkeys[4].chord == "SUPER + DOWN" and snapkeys[4].event == "community.tile-together:arrow:down")
assert(snapkeys[5].kind == "bind" and snapkeys[5].chord == "SUPER + code:34" and snapkeys[5].event == "community.tile-together:ratio:shrink")
assert(snapkeys[6].kind == "bind" and snapkeys[6].chord == "SUPER + code:35" and snapkeys[6].event == "community.tile-together:ratio:grow")

local seamkeys = fixture()
dofile("hypr/seam-keys.lua")
assert(#seamkeys == 2)
assert(seamkeys[1].kind == "bind" and seamkeys[1].chord == "SUPER + code:34" and seamkeys[1].event == "community.tile-together:ratio:shrink")
assert(seamkeys[2].kind == "bind" and seamkeys[2].chord == "SUPER + code:35" and seamkeys[2].event == "community.tile-together:ratio:grow")

print("ok - both Alt keys, paced Tab repeat, scoped cancellation, seam keys, and optional snap keys")
