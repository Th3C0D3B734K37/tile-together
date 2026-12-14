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
        or target.workspace.id ~= restoreWorkspace then
        if target.workspace and target.workspace.name ~= minimized then move(target, minimized) end
        return
    end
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
    if window.address == chosen.address or not window.floating
        or window.fullscreen ~= 0 or not window.mapped or window.hidden or window.visible == false
        or not window.workspace or window.workspace.id ~= chosen.workspace.id
        or not window.monitor or not chosen.monitor or window.monitor.name ~= chosen.monitor.name then return false end
    if chosen.fullscreen > 0 then
        if not window.allowed_over_fullscreen and not window.pinned then return false end
    elseif chosen.floating and not window.pinned then
        return false
    end

    local monitor = window.monitor
    local reserved = monitor.reserved
    if not reserved or not monitor.scale or monitor.scale <= 0 then return false end
    local w, h = monitor.width / monitor.scale, monitor.height / monitor.scale
    if (monitor.transform or 0) % 2 == 1 then w, h = h, w end
    local x, y = monitor.x, monitor.y
    local left, top = x + reserved.left, y + reserved.top
    local right, bottom = x + w - reserved.right, y + h - reserved.bottom
    local workArea = (right - left) * (bottom - top)
    local a, b, sa, sb = window.at, chosen.at, window.size, chosen.size
    if workArea <= 0 or sa.x * sa.y < 0.85 * workArea then return false end

    local bx1, by1 = math.max(b.x, left), math.max(b.y, top)
    local bx2, by2 = math.min(b.x + sb.x, right), math.min(b.y + sb.y, bottom)
    if bx2 <= bx1 or by2 <= by1 then return false end
    local overlapWidth = math.max(0, math.min(a.x + sa.x, bx2) - math.max(a.x, bx1))
    local overlapHeight = math.max(0, math.min(a.y + sa.y, by2) - math.max(a.y, by1))
    return overlapWidth * overlapHeight >= 0.95 * (bx2 - bx1) * (by2 - by1)
end

local function screenSizedCover(chosen)
    local cover
    for _, window in ipairs(hl.get_workspace_windows(tostring(chosen.workspace.id))) do
        if isScreenSizedCover(window, chosen) then
            if cover then return nil, true end
            cover = window
        end
    end
    return cover, false
end

local function stillSnapped(window)
    local snap = tile_together_snap_state and tile_together_snap_state[window.address]
    if not snap or snap.identity ~= window.stable_id or snap.workspace ~= tostring(window.workspace.id)
        or not snap.after then return false end
    local at, size = window.at, window.size
    return math.abs(snap.after[1] - at.x) <= 3 and math.abs(snap.after[2] - at.y) <= 3
        and math.abs(snap.after[3] - size.x) <= 3 and math.abs(snap.after[4] - size.y) <= 3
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
        if window.workspace and window.workspace.name == minimized then
            move(window, tostring(workspace.id))
        end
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
local restoreBlocker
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
        restoreBlocker = function()
            if setFullscreen(blocker, mode, client) and blocker.fullscreen == mode then
                suspended[blocker.address] = nil
            end
        end
    end
end

local function focused()
    local active = hl.get_active_window()
    return active and active.address == target.address
end

local restoredFullscreen
local restoreCover
local function rollback()
    if restoreCover then restoreCover() end
    if restoredFullscreen and setFullscreen(target, 0, saved.backgroundClient) then
        suspended[target.address] = saved
    end
    if restoreBlocker then restoreBlocker() end
    if restored then move(target, minimized) end
    local active = hl.get_active_window()
    if source and source.mapped and (not active or source.address ~= active.address) then
        hl.dispatch(hl.dsp.focus({window = source}))
    end
end

local function reveal()
    if not hl.dispatch(hl.dsp.focus({window = target})).ok or not focused() then return false end
    if saved and not workspace.fullscreen_window
        and setFullscreen(target, saved.mode, saved.client) and target.fullscreen == saved.mode then
        restoredFullscreen = true
        suspended[target.address] = nil
    end
    if target.floating and not hl.dispatch(hl.dsp.window.alter_zorder({window = target, mode = "top"})).ok then
        return false
    end

    local preferredCover = "${coverAddress.toLowerCase()}"
    if not (${gesture > 0} or preferredCover ~= "") or workspace.special or workspace.id <= 0 then return true end
    local fullscreen = workspace.fullscreen_window
    if fullscreen and fullscreen.address ~= target.address and not target.allowed_over_fullscreen then return false end
    local cover, multiple = screenSizedCover(target)
    if multiple then return false end
    if not cover then return true end

    -- Hyprland's tiled and floating layers cannot be reordered against each other.
    -- Reuse the dock's reversible minimize path only for a single covering window.
    if cover.pinned or cover.group or cover.swallowing or (cover.fullscreen_client or 0) >= 2
        or stillSnapped(cover)
        or (source and source.address == cover.address and preferredCover ~= cover.address) then return false end
    restoreCover = parkCover(cover, workspace)
    return restoreCover ~= nil and focused()
end

if reveal() then return true end
rollback()
return false
`
  if (!gesture) return activate
  return `
if tile_together_activate then
    tile_together_activate(${gesture}, function()
${activate}
    end)
end
`
}

if (typeof module !== "undefined") module.exports = { activationScript }
