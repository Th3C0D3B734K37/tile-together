-- Load after the stock Alt+Tab bindings.
local serial = 0
local cycling
local tab
local pending = {}

local function emit(name, id)
  return hl.dispatch(hl.dsp.event("community.tile-together:" .. name .. ":" .. id))
end

-- Keep the stock fallback armed until the compositor confirms focus.
function tile_together_activate(id, activate)
  if pending[id] == nil or not activate() then return false end
  pending[id] = nil
  if cycling == id then
    cycling = nil
    if tab then tab.stopped = true end
  end
  return true
end

local function step(chord, description, event, forward)
  o.rebind(chord, description, function()
    if tab then
      if tab.stopped or tab.cooling then return {ok = true} end
      -- Pace held Tab independently of the desktop's text repeat rate.
      local held = tab
      held.cooling = true
      hl.timer(function() held.cooling = false end, { type = "oneshot", timeout = 125 })
    else
      tab = {}
    end
    if not cycling then
      serial = serial + 1
      cycling = serial
    end
    if pending[cycling] == nil then pending[cycling] = forward end
    return emit(event, cycling)
  end, { repeating = true })
end

step("ALT + TAB", "Tile Together: next window or pane", "next", true)
step("ALT + SHIFT + TAB", "Tile Together: previous window or pane", "previous", false)

o.bind("ALT + ESCAPE", "Tile Together: cancel switcher", function()
  if not cycling then return {ok = false} end
  local id = cycling
  cycling = nil
  if tab then tab.stopped = true end
  pending[id] = nil
  return emit("switch-cancel", id)
end, { transparent = true, auto_consuming = true })

for _, key in ipairs({"code:64", "code:108"}) do
  o.bind("ALT + " .. key, "Tile Together: commit", function()
    if not cycling then return end
    local id = cycling
    cycling = nil
    if tab then tab.stopped = true end
    if pending[id] == nil then return end
    emit("commit", id)
    hl.timer(function()
      local forward = pending[id]
      if forward == nil then return end
      pending[id] = nil
      hl.dispatch(hl.dsp.window.cycle_next({next = forward}))
    end, { type = "oneshot", timeout = 850 })
  end, { release = true, ignore_mods = true, transparent = true, non_consuming = true })
end

-- A fresh Tab press always advances immediately. Keep release usable by other apps.
o.bind("ALT + TAB", nil, function() tab = nil end,
  { release = true, ignore_mods = true, transparent = true, non_consuming = true })
