-- Load after the stock Alt+Tab bindings.
local serial = 0
local cycling
local pending = {}

local function emit(name, id)
  return hl.dispatch(hl.dsp.event("community.tile-together:" .. name .. ":" .. id))
end

-- Claim the gesture in the same compositor request that sets focus.
-- A late reply cannot switch again after the stock fallback runs.
function tile_together_accept(id)
  if pending[id] == nil then return false end
  pending[id] = nil
  return true
end

local function step(chord, description, event, forward)
  o.rebind(chord, description, function()
    if not cycling then
      serial = serial + 1
      cycling = serial
    end
    if pending[cycling] == nil then pending[cycling] = forward end
    return emit(event, cycling)
  end)
end

step("ALT + TAB", "Tile Together: next window or pane", "next", true)
step("ALT + SHIFT + TAB", "Tile Together: previous window or pane", "previous", false)

o.bind("ALT + ESCAPE", "Tile Together: cancel switcher", function()
  if not cycling then return {ok = false} end
  local id = cycling
  cycling = nil
  pending[id] = nil
  return emit("switch-cancel", id)
end, { transparent = true, auto_consuming = true })

for _, key in ipairs({"code:64", "code:108"}) do
  o.bind("ALT + " .. key, "Tile Together: commit", function()
    if not cycling then return end
    local id = cycling
    cycling = nil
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
