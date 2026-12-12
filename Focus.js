function activationScript(address, restoreWorkspace, coverAddress = "", gesture = 0) {
  if (typeof address !== "string" || !/^0x[\da-f]{1,16}$/i.test(address))
    throw new Error("Invalid window address")
  if (restoreWorkspace !== undefined && restoreWorkspace !== 0 &&
      (!Number.isInteger(restoreWorkspace) || restoreWorkspace < 1 || restoreWorkspace >= 2147483647))
    throw new Error("Invalid restore workspace")
  if (typeof coverAddress !== "string" || (coverAddress && !/^0x[\da-f]{1,16}$/i.test(coverAddress)))
    throw new Error("Invalid covering window address")
  if (!Number.isInteger(gesture) || gesture < 0 || gesture > 999999999)
    throw new Error("Invalid switch gesture")

  const activate = `
local target = hl.get_window("address:${address.toLowerCase()}")
if not target or not target.mapped or not target.workspace then return end

local source = hl.get_active_window()
local minimized = "special:minimized"
local function move(window, name)
    return hl.dispatch(hl.dsp.window.move({window = window, workspace = name, follow = false})).ok
end
local function setTag(window, prefix, tag)
    return hl.dispatch(hl.dsp.window.tag({window = window, tag = prefix .. tag})).ok
end
local function setFullscreen(window, internal, client)
    return hl.dispatch(hl.dsp.window.fullscreen_state({
        window = window, internal = internal, client = client, action = "set", layout_aware = false,
    })).ok
end

local restored = target.workspace.special
if restored then
    local restoreWorkspace = ${restoreWorkspace || "nil"}
    if target.workspace.name ~= minimized or not restoreWorkspace then return end
    if not move(target, tostring(restoreWorkspace)) or not target.workspace
        or target.workspace.id ~= restoreWorkspace then return end
end

tile_together_suspended_maxima = tile_together_suspended_maxima or {}
local suspended = tile_together_suspended_maxima
for key, previous in pairs(suspended) do
    local window = hl.get_window("address:" .. key)
    if not window or not window.mapped or window.stable_id ~= previous.identity
        or not window.workspace or window.workspace.id ~= previous.workspace or window.fullscreen ~= 0
        or (window.fullscreen_client or 0) ~= (previous.backgroundClient or 0) then
        suspended[key] = nil
    end
end

local function isScreenSizedCover(window, chosen)
    if not window or window == chosen or window.floating ~= true or chosen.floating ~= false
        or window.fullscreen ~= 0 or window.pinned or window.group or not window.mapped
        or not window.workspace or window.workspace.id ~= chosen.workspace.id
        or not window.monitor or not chosen.monitor or window.monitor.name ~= chosen.monitor.name then return false end

    local monitor = window.monitor
    local reserved = monitor.reserved
    if not reserved or not monitor.scale or monitor.scale <= 0 then return false end
    local w, h = monitor.width / monitor.scale, monitor.height / monitor.scale
    if (monitor.transform or 0) % 2 == 1 then w, h = h, w end
    local workArea = (w - reserved.left - reserved.right) * (h - reserved.top - reserved.bottom)
    local a, b, sa, sb = window.at, chosen.at, window.size, chosen.size
    if workArea <= 0 or sa.x * sa.y < 0.85 * workArea then return false end

    local overlapWidth = math.max(0, math.min(a.x + sa.x, b.x + sb.x) - math.max(a.x, b.x))
    local overlapHeight = math.max(0, math.min(a.y + sa.y, b.y + sb.y) - math.max(a.y, b.y))
    return sb.x > 0 and sb.y > 0 and overlapWidth * overlapHeight >= 0.95 * sb.x * sb.y
end

local function parkCover(window, workspace)
    local tag = "omarchy-minimized-from-" .. workspace.id
    local existing = {}
    for _, value in ipairs(window.tags or {}) do
        if value:match("^omarchy%-minimized%-from%-%d+$") then
            existing[#existing + 1] = value
            setTag(window, "-", value)
        end
    end
    local function restoreTags()
        setTag(window, "-", tag)
        for _, value in ipairs(existing) do setTag(window, "+", value) end
    end
    if not setTag(window, "+", tag) or not move(window, minimized)
        or not window.workspace or window.workspace.name ~= minimized then
        restoreTags()
        return nil
    end
    return function()
        move(window, tostring(workspace.id))
        restoreTags()
    end
end

local workspace = target.workspace
local blocker = not workspace.special and workspace.fullscreen_window
local saved = suspended[target.address]
local rollback
if blocker and blocker.address ~= target.address and blocker.fullscreen > 0
    and blocker.fullscreen_handler == "default" and not blocker.group and not blocker.pinned then
    local mode = blocker.fullscreen
    local client = blocker.fullscreen_client or 0
    -- Keep app-driven presentation state while lifting the compositor cover.
    local backgroundClient = client >= 2 and client or 0
    if setFullscreen(blocker, 0, backgroundClient) and blocker.fullscreen == 0 then
        suspended[blocker.address] = {
            identity = blocker.stable_id, workspace = workspace.id, mode = mode,
            client = client, backgroundClient = backgroundClient,
        }
        rollback = function()
            setFullscreen(blocker, mode, client)
            suspended[blocker.address] = nil
        end
    end
elseif source and source.address == "${coverAddress.toLowerCase()}" and isScreenSizedCover(source, target) then
    rollback = parkCover(source, workspace)
end

local result = hl.dispatch(hl.dsp.focus({ window = target }))
local active = hl.get_active_window()
if not result.ok or not active or active.address ~= target.address then
    if rollback then rollback() end
    if restored then move(target, minimized) end
    return
end

if saved and not workspace.fullscreen_window
    and setFullscreen(target, saved.mode or 1, saved.client) then
    suspended[target.address] = nil
end
if target.floating then
    hl.dispatch(hl.dsp.window.alter_zorder({ window = target, mode = "top" }))
end
`
  if (!gesture) return activate
  return `
if tile_together_activate then
    tile_together_activate(${gesture}, function()
${activate}
        return true
    end)
end
`
}

if (typeof module !== "undefined") module.exports = { activationScript }
