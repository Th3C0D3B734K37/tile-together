var ZONES = {
    left: true, right: true, top: true, bottom: true, maximize: true,
    "top-left": true, "top-right": true, "bottom-left": true, "bottom-right": true
};

function windowAddress(value) {
    if (typeof value !== "string" || !/^0x[0-9a-f]{1,16}$/i.test(value))
        throw new Error("Invalid window address");
    return value.toLowerCase();
}

function outputName(value) {
    if (typeof value !== "string" || !/^[a-z0-9_.-]{1,64}$/i.test(value))
        throw new Error("Invalid monitor name");
    return value;
}

function snapZone(value) {
    if (typeof value !== "string" || ZONES[value] !== true)
        throw new Error("Invalid snap zone");
    return value;
}

function clampRatio(value) {
    if (value === undefined || value === null) return 0.5;
    var numeric = Number(value);
    if (!isFinite(numeric) || numeric < 0.25 || numeric > 0.75)
        throw new Error("Invalid split ratio");
    return Math.round(numeric * 1000) / 1000;
}

function snapToken(value) {
    if (typeof value !== "string" || !/^[a-z0-9-]{1,48}$/.test(value))
        throw new Error("Invalid undo token");
    return value;
}

function companionZoneFor(zone) {
    switch (zone) {
    case "left": return "right";
    case "right": return "left";
    case "top": return "bottom";
    case "bottom": return "top";
    case "top-left": return "top-right";
    case "top-right": return "top-left";
    case "bottom-left": return "bottom-right";
    case "bottom-right": return "bottom-left";
    default: return "";
    }
}

var helpers = `
local function require_value(value, message)
    if not value then error("Tile Together: " .. message, 0) end
    return value
end

local function dispatch(action, message)
    local result = hl.dispatch(action)
    require_value(result.ok, message)
end

local function get_window(address)
    local window = hl.get_window("address:" .. address)
    require_value(window and window.mapped and window.workspace, "A selected window has closed")
    require_value(not window.pinned and not window.group and not window.hidden
        and not window.swallowing and (window.fullscreen or 0) <= 1, "Choose a standalone window outside fullscreen")
    require_value(not window.workspace.special or window.workspace.name == "special:minimized",
        "Choose a window from a regular workspace or the dock")
    return window
end

local function get_monitor(name)
    return require_value(hl.get_monitor(name), "The destination monitor is no longer connected")
end

local function workspace_name(workspace)
    return workspace.special and workspace.name or tostring(workspace.id)
end

local function has_tag(window, name)
    local tags = window.tags or {}
    if tags[name] or tags[name .. "*"] then return true end
    for _, tag in ipairs(tags) do
        if tag == name or tag == name .. "*" then return true end
    end
    return false
end

local function is_self_framed(window)
    if has_tag(window, "pip") then return true end
    -- Omarchy's Chromium rule suppresses the Hyprbar only when the browser draws its own frame.
    -- Older Hyprland versions do not expose csd to Lua. Reserve room for a possible Hyprbar there.
    if has_tag(window, "chromium-based-browser") then return window.csd == true end
    local cls = tostring(window.class or "")
    if cls == "WebcamOverlay-small" or cls == "WebcamOverlay-medium" or cls == "WebcamOverlay-large" then return true end
    if cls == "Hermes" and tostring(window.title or "") == "Hermes HUD" then return true end
    return false
end

local function release_float_claim(window)
    if has_tag(window, "omarchy-mode-floated") then
        dispatch(hl.dsp.window.tag({window = window, tag = "-omarchy-mode-floated"}),
            "Could not preserve the snapped window's placement")
    end
end

local function clear_maximized(window)
    if window.fullscreen == 1 then
        dispatch(hl.dsp.window.fullscreen_state({window = window, action = "set", internal = 0, client = 0}),
            "Could not unsnap the maximized window")
    end
end

local function floating(window, value)
    if window.floating ~= value then
        dispatch(hl.dsp.window.float({window = window, action = value and "on" or "off"}),
            "Could not change the layout of a selected window")
    end
end

local function move_workspace(window, name)
    if workspace_name(window.workspace) ~= name then
        dispatch(hl.dsp.window.move({window = window, workspace = name, follow = false}),
            "Could not move a selected window")
        require_value(window.workspace and workspace_name(window.workspace) == name, "The window did not reach the workspace")
    end
end

local function geometry(window, x, y, width, height)
    dispatch(hl.dsp.window.resize({window = window, x = width, y = height, relative = false}),
        "A selected window could not be resized")
    dispatch(hl.dsp.window.move({window = window, x = x, y = y, relative = false}),
        "A selected window could not be placed")
end

local function edge_insets(value)
    if type(value) == "number" then
        return { left = value, right = value, top = value, bottom = value }
    end
    if type(value) == "table" then
        return {
            left = tonumber(value.left) or tonumber(value[1]) or 0,
            top = tonumber(value.top) or tonumber(value[2]) or 0,
            right = tonumber(value.right) or tonumber(value[3]) or 0,
            bottom = tonumber(value.bottom) or tonumber(value[4]) or 0,
        }
    end
    return { left = 0, right = 0, top = 0, bottom = 0 }
end

local function reserve_margin(value)
    return type(value) == "number" and value >= 0 and value < math.huge
end

local function title_height(window)
    if hl.plugin and not hl.plugin.hyprbars then return 0 end
    if hl.get_config("plugin.hyprbars.enabled") == false then return 0 end
    if not has_tag(window, "omarchy-titlebar") or is_self_framed(window) then return 0 end
    return tonumber(hl.get_config("plugin.hyprbars.bar_height")) or 0
end

local function work_area(monitor)
    require_value(type(monitor.scale) == "number" and monitor.scale > 0 and monitor.scale < math.huge,
        "The output scale is unavailable")
    local width = math.floor(monitor.width / monitor.scale)
    local height = math.floor(monitor.height / monitor.scale)
    if (monitor.transform or 0) % 2 == 1 then width, height = height, width end

    local reserved = monitor.reserved
    require_value(type(reserved) == "table" and reserve_margin(reserved.left) and reserve_margin(reserved.top)
        and reserve_margin(reserved.right) and reserve_margin(reserved.bottom), "The compositor work area is unavailable")

    local outer = edge_insets(hl.get_config("general.gaps_out"))
    local inner = edge_insets(hl.get_config("general.gaps_in"))
    local border = tonumber(hl.get_config("general.border_size")) or 0
    local left = math.ceil(reserved.left) + math.max(outer.left, border)
    local top = math.ceil(reserved.top) + math.max(outer.top, border)
    local right = width - math.ceil(reserved.right) - math.max(outer.right, border)
    local bottom = height - math.ceil(reserved.bottom) - math.max(outer.bottom, border)
    local seam_x = math.max(border, inner.left, inner.right)
    local seam_y = math.max(border, inner.top, inner.bottom)
    local wx = (monitor.x or 0) + left
    local wy = (monitor.y or 0) + top
    local ww = right - left
    local wh = bottom - top
    require_value(ww >= 200 and wh >= 160, "The available area is too small")
    return wx, wy, ww, wh, seam_x, seam_y
end

local function box(monitor, zone, title_h, ratio, allow_small)
    local wx, wy, ww, wh, seam_x, seam_y = work_area(monitor)
    local split = math.max(0.25, math.min(0.75, tonumber(ratio) or 0.5))
    local mid_x = math.floor(wx + ww * split)
    local mid_y = math.floor(wy + wh * 0.5)

    local x, y, w, h = wx, wy, ww, wh
    if zone == "left" then
        w = mid_x - seam_x - wx
    elseif zone == "right" then
        x = mid_x + seam_x
        w = wx + ww - x
    elseif zone == "top" then
        h = mid_y - seam_y - wy
    elseif zone == "bottom" then
        y = mid_y + seam_y
        h = wy + wh - y
    elseif zone == "top-left" then
        w = mid_x - seam_x - wx
        h = mid_y - seam_y - wy
    elseif zone == "top-right" then
        x = mid_x + seam_x
        w = wx + ww - x
        h = mid_y - seam_y - wy
    elseif zone == "bottom-left" then
        w = mid_x - seam_x - wx
        y = mid_y + seam_y
        h = wy + wh - y
    elseif zone == "bottom-right" then
        x = mid_x + seam_x
        w = wx + ww - x
        y = mid_y + seam_y
        h = wy + wh - y
    end

    y = y + title_h
    h = h - title_h
    require_value(allow_small or (w >= 100 and h >= 80), "The available area is too small")
    return x, y, w, h
end

local function matches_geometry(window, x, y, width, height)
    local pos, sz = window.at, window.size
    return math.abs(pos.x - x) <= 4 and math.abs(pos.y - y) <= 4
        and math.abs(sz.x - width) <= 4 and math.abs(sz.y - height) <= 4
end

local function snap_companion(first, monitor, workspace, zones, ratio)
    local settled = {}
    local available = {}
    for _, zone in ipairs(zones) do
        local x, y, w, h = box(monitor, zone, 0, ratio, true)
        if w >= 100 and h >= 80 then available[zone] = {x, y, w, h} end
    end
    local function overlaps(x, y, w, h, zx, zy, zw, zh)
        return math.min(x + w, zx + zw) - math.max(x, zx) > 4
            and math.min(y + h, zy + zh) - math.max(y, zy) > 4
    end
    for _, window in ipairs(hl.get_workspace_windows(workspace)) do
        if window.address ~= first.address and window.mapped and not window.hidden then
            local th = title_height(window)
            local saved = tile_together_snap_state and tile_together_snap_state[window.address]
            local placed = saved and saved.identity == window.stable_id and saved.workspace == workspace
                and saved.monitor == monitor.name and matches_geometry(window, table.unpack(saved.after))
            if not placed then
                for _, candidate_ratio in ipairs({ratio, 0.5, 0.65}) do
                    for _, zone in ipairs({"left", "right", "top", "bottom", "top-left", "top-right", "bottom-left", "bottom-right", "maximize"}) do
                        if matches_geometry(window, box(monitor, zone, th, candidate_ratio, true)) then
                            placed = true
                            break
                        end
                    end
                    if placed then break end
                end
            end
            if placed then
                settled[window.address] = true
                local x, y, w, h = window.at.x, window.at.y - th, window.size.x, window.size.y + th
                for zone, slot in pairs(available) do
                    if overlaps(x, y, w, h, table.unpack(slot)) then available[zone] = nil end
                end
            end
        end
    end
    for _, zone in ipairs(zones) do
        if available[zone] then return zone, settled end
    end
    return "", settled
end

local function place_float(window, monitor, zone, ratio)
    floating(window, true)
    local th = title_height(window)
    local x, y, w, h = box(monitor, zone, th, ratio)
    geometry(window, x, y, w, h)
    -- The Lua window geometry reports the compositor's destination, even during animations.
    require_value(window.floating and matches_geometry(window, x, y, w, h),
        "A selected window did not reach its snap zone")
    local wx, wy, ww, wh = work_area(monitor)
    local pos, sz = window.at, window.size
    require_value(pos.x >= wx - 4 and pos.y - th >= wy - 4
        and pos.x + sz.x <= wx + ww + 4 and pos.y + sz.y <= wy + wh + 4,
        "A selected window did not fit its work area")
end

local function snapshot(window)
    local mode = window.fullscreen or 0
    return {
        window = window, workspace = workspace_name(window.workspace), floating = window.floating,
        identity = window.stable_id,
        x = window.at.x, y = window.at.y, width = window.size.x, height = window.size.y,
        mode = mode, client = window.fullscreen_client or mode,
    }
end

local function output_geometry(monitor)
    local reserved = monitor.reserved or {}
    return table.concat({ monitor.x, monitor.y, monitor.width, monitor.height, monitor.scale,
        monitor.transform or 0, reserved.left or 0, reserved.top or 0, reserved.right or 0, reserved.bottom or 0 }, ":")
end

local function undo_item(state, monitor)
    local window = state.window
    local x, y, width, height = box(monitor, "", title_height(window))
    local visible = math.min(80, state.width, width)
    return {
        address = window.address, identity = window.stable_id,
        before = {math.max(x + visible - state.width, math.min(state.x, x + width - visible)),
                  math.max(y, math.min(state.y, y + height - math.min(80, state.height))),
                  state.width, state.height},
        after = {window.at.x, window.at.y, window.size.x, window.size.y},
    }
end

local function record_undo(token, monitor, workspace, native, first, second)
    local output = output_geometry(monitor)
    local previous = tile_together_snap_undo
    tile_together_snap_undo = nil
    if native or not first.floating or first.mode ~= 0
        or (second and (not second.floating or second.mode ~= 0 or second.workspace ~= workspace)) then
        hl.dispatch(hl.dsp.event("community.tile-together:undo-clear"))
        return
    end

    local items = {undo_item(first, monitor)}
    if second then
        if previous and previous.token == token and previous.geometry == output
            and previous.monitor == monitor.name and previous.workspace == workspace then
            local staged = previous.items[1]
            if staged.address == first.window.address and staged.identity == first.window.stable_id
                and math.abs(staged.after[1] - first.x) <= 3 and math.abs(staged.after[2] - first.y) <= 3
                and math.abs(staged.after[3] - first.width) <= 3 and math.abs(staged.after[4] - first.height) <= 3 then
                items[1].before = staged.before
            end
        end
        items[2] = undo_item(second, monitor)
    end
    tile_together_snap_undo = { token = token, monitor = monitor.name, geometry = output, workspace = workspace, items = items }
    local participants = items[1].address .. (items[2] and ":" .. items[2].address or "")
    hl.dispatch(hl.dsp.event("community.tile-together:undo:" .. token .. ":" .. monitor.name .. ":" .. workspace .. ":" .. participants))
end

local function remember_zone(window, monitor, zone, ratio, pre)
    tile_together_snap_state = tile_together_snap_state or {}
    local existing = tile_together_snap_state[window.address]
    local saved_pre = (existing and existing.pre) or pre
    tile_together_snap_state[window.address] = {
        identity = window.stable_id,
        monitor = monitor.name,
        workspace = workspace_name(window.workspace),
        zone = zone,
        ratio = ratio,
        after = { window.at.x, window.at.y, window.size.x, window.size.y },
        pre = saved_pre,
    }
end

local function restore(state)
    local window = state.window
    if not window.mapped or not window.workspace then return end
    move_workspace(window, state.workspace)
    floating(window, state.floating)
    if state.floating and state.mode == 0 then geometry(window, state.x, state.y, state.width, state.height) end
    if state.mode == 1 and window.fullscreen ~= state.mode then
        hl.dispatch(hl.dsp.window.fullscreen_state({window = window, action = "set", internal = state.mode, client = state.client}))
    end
end

local function restore_visible(state, monitor)
    restore(state)
    local window = state.window
    if not state.floating or state.mode ~= 0 or state.workspace ~= workspace_name(monitor.active_workspace) then return end
    local wx, wy, ww, wh = work_area(monitor)
    local th = title_height(window)
    local width = math.min(state.width, ww)
    local height = math.min(state.height, wh - th)
    local x = math.max(wx, math.min(state.x, wx + ww - width))
    local y = math.max(wy + th, math.min(state.y, wy + wh - height))
    if x ~= state.x or y ~= state.y or width ~= state.width or height ~= state.height then
        geometry(window, x, y, width, height)
    end
end

local function verify_slot(expected)
    local window = expected.window
    if not window.mapped or window.stable_id ~= expected.identity or not window.floating
        or not window.workspace or workspace_name(window.workspace) ~= expected.workspace or window.fullscreen ~= 0 then
        return "changed"
    end
    if matches_geometry(window, expected.x, expected.y, expected.width, expected.height) then return "ok" end
    local function same_axis(at, size, target_at, target_size)
        return math.abs(at - target_at) <= 4 or math.abs(at + (size - target_size) / 2 - target_at) <= 4
    end
    -- Hyprland may center the final client size in the requested rectangle.
    if same_axis(window.at.x, window.size.x, expected.x, expected.width)
        and same_axis(window.at.y, window.size.y, expected.y, expected.height) then return "fit" end
    return "changed"
end

local function focus(window)
    return hl.dispatch(hl.dsp.focus({window = window}))
end

local function side_by_side(left, right)
    local left_at, right_at = left.at, right.at
    local left_size, right_size = left.size, right.size
    local overlap = math.min(left_at.y + left_size.y, right_at.y + right_size.y) - math.max(left_at.y, right_at.y)
    return left_at.x < right_at.x and left_at.x + left_size.x <= right_at.x + 4
        and overlap > math.min(left_size.y, right_size.y) / 2
end

local function tile_pair(first, second, side)
    floating(first, true)
    floating(second, true)
    floating(first, false)
    focus(first)
    dispatch(hl.dsp.layout("preselect " .. (side == "left" and "r" or "l")),
        "Could not choose a split direction")
    local ready, issue = pcall(floating, second, false)
    hl.dispatch(hl.dsp.layout("preselect default"))
    if not ready then error(issue, 0) end
    local left, right = first, second
    if side == "right" then left, right = second, first end
    require_value(side_by_side(left, right),
        "The compositor could not place the windows side by side")
    if math.abs(left.size.x - right.size.x) > 2 then
        focus(left)
        dispatch(hl.dsp.layout("splitratio 1.0 exact"), "Could not set an even split")
    end
end
`;

function snapScript(address, companion, monitor, zone, options) {
    var first = windowAddress(address);
    var second = companion ? windowAddress(companion) : "";
    if (first === second) throw new Error("Choose two different windows");
    var output = outputName(monitor);
    var targetZone = snapZone(zone);
    var partnerZone = options && options.companionZone ? snapZone(options.companionZone) : companionZoneFor(targetZone);
    var ratio = clampRatio(options && options.ratio);
    var token = options && options.token ? snapToken(options.token) : "";
    var assist = token && Array.isArray(options.assistZones);
    var slots = assist ? options.assistZones.map(snapZone).map(function (value) { return '"' + value + '"'; }).join(", ") : "";
    return helpers + `
local first = get_window("${first}")
local second = ${second ? 'get_window("' + second + '")' : "nil"}
local monitor = get_monitor("${output}")
local workspace = monitor.active_workspace
require_value(workspace and workspace.id and workspace.id > 0
    and first.workspace.id == workspace.id, "The drag ended outside the window's active workspace")
local open_special = monitor.special_workspace
require_value(not open_special or open_special.name == "", "Close the special workspace before snapping")
local destination = tostring(workspace.id)
if second then
    require_value(second.workspace.id == workspace.id or (second.workspace.name == "special:minimized"
        and has_tag(second, "omarchy-minimized-from-" .. destination)), "The companion has changed workspaces")
end
local zone = "${targetZone}"
local opposite = "${partnerZone}"
local ratio = ${ratio}
local other_windows = false
for _, window in ipairs(hl.get_workspace_windows(destination)) do
    if window.address ~= first.address and (not second or window.address ~= second.address) then
        other_windows = true
        require_value((window.fullscreen or 0) == 0, "Restore the maximized window before snapping")
    end
end
${assist ? `
local zones = {${slots}}
if second then
    local available, settled = snap_companion(first, monitor, destination, zones, ratio)
    require_value(available == opposite and not settled[second.address], "The snapped layout has changed")
end
local function emit_result(status, available, excluded)
    hl.dispatch(hl.dsp.event("community.tile-together:snap-result:${token}:" .. destination .. ":"
        .. status .. ":" .. (available or "") .. ":" .. (excluded or "")))
end
` : ""}

local floating_workspace = has_tag(first, "omarchy-floating-workspace")
local native = second and not other_windows and workspace.tiled_layout == "dwindle" and not floating_workspace
    and (zone == "left" or zone == "right") and opposite == (zone == "left" and "right" or "left")
    and math.abs(ratio - 0.5) <= 0.005
if ${!!(options && options.restore)} then
    require_value(second and second.workspace.name == "special:minimized", "The companion is no longer minimized")
    local title = title_height(first)
    local unchanged = first.floating and (matches_geometry(first, box(monitor, zone, title, ratio))
        or (not other_windows and matches_geometry(first, box(monitor, "", title))))
    require_value(unchanged or (native and not first.floating), "The snapped layout has changed")
end
local first_state = snapshot(first)
local second_state = second and snapshot(second)
local old_focus = hl.get_active_window()
local function rollback(restore_window)
    if second_state then pcall(restore_window, second_state, monitor) end
    pcall(restore_window, first_state, monitor)
    if old_focus and old_focus.mapped then focus(old_focus) end
end
local ok, issue = pcall(function()
    clear_maximized(first)
    if second then
        clear_maximized(second)
        move_workspace(second, destination)
    end
    if native then
        tile_pair(first, second, zone)
    else
        place_float(first, monitor, zone, ratio)
        if second and opposite ~= "" then
            place_float(second, monitor, opposite, ratio)
        end
        if second and not floating_workspace and second_state.workspace ~= destination then
            release_float_claim(second)
        end
    end
end)
if not ok then
    rollback(${assist ? "restore_visible" : "restore"})
    error(issue, 0)
end
local function commit()
    if not native then
        remember_zone(first, monitor, zone, ratio, first_state)
        if second and opposite ~= "" then
            remember_zone(second, monitor, opposite, ratio, second_state)
        end
    end
    if tile_together_suspended_maxima then
        tile_together_suspended_maxima[first.address] = nil
        if second then tile_together_suspended_maxima[second.address] = nil end
    end
    ${token ? 'record_undo("' + token + '", monitor, destination, native, first_state, second_state)' : ''}
end

${assist ? `
if native then
    commit()
    emit_result("ok")
    return
end

local expected_first = snapshot(first)
local expected_second = second and snapshot(second)
local bounds = output_geometry(monitor)
-- Client size constraints can change the rectangle after this IPC request ends.
hl.timer(function()
    local current = hl.get_monitor("${output}")
    if not current or output_geometry(current) ~= bounds or not current.active_workspace
        or workspace_name(current.active_workspace) ~= destination then
        emit_result("changed")
        return
    end
    local result = verify_slot(expected_first)
    local companion_result = expected_second and verify_slot(expected_second) or "ok"
    if result == "changed" or companion_result == "changed" then
        emit_result("changed")
        return
    end
    if result == "fit" or companion_result == "fit" then
        if second_state then pcall(restore_visible, second_state, current) end
        pcall(restore_visible, first_state, current)
        emit_result("fit")
        return
    end
    if second then
        commit()
        emit_result("ok")
        return
    end
    local available, settled = snap_companion(first, current, destination, zones, ratio)
    local excluded = {}
    for address in pairs(settled) do
        if #excluded == 32 then
            available, excluded = "", {}
            break
        end
        excluded[#excluded + 1] = address
    end
    commit()
    emit_result("ok", available, table.concat(excluded, ","))
end, {type = "oneshot", timeout = 140})
` : "commit()"}
`;
}

function adjustSplitScript(leftAddress, rightAddress, monitorName, ratio, leftZone, rightZone) {
    var leftAddr = windowAddress(leftAddress);
    var rightAddr = windowAddress(rightAddress);
    if (leftAddr === rightAddr) throw new Error("Choose two different windows");
    var output = outputName(monitorName);
    var nextRatio = clampRatio(ratio);
    var lZone = snapZone(leftZone || "left");
    var rZone = rightZone ? snapZone(rightZone) : companionZoneFor(lZone);
    return helpers + `
local left = get_window("${leftAddr}")
local right = get_window("${rightAddr}")
local monitor = get_monitor("${output}")
local workspace = monitor.active_workspace
local special = monitor.special_workspace
local ratio = ${nextRatio}
local left_zone, right_zone = "${lZone}", "${rZone}"
require_value(workspace and workspace.id > 0 and (not special or special.name == "")
    and left.workspace.id == workspace.id and right.workspace.id == workspace.id
    and left.monitor and left.monitor.name == monitor.name and right.monitor and right.monitor.name == monitor.name
    and left.fullscreen == 0 and right.fullscreen == 0, "The snapped layout has changed")
if not left.floating or not right.floating then
    local members = hl.get_workspace_windows(tostring(workspace.id))
    require_value(not left.floating and not right.floating and workspace.tiled_layout == "dwindle"
        and #members == 2 and left_zone == "left" and right_zone == "right"
        and ((members[1] == left and members[2] == right) or (members[1] == right and members[2] == left))
        and side_by_side(left, right), "The snapped layout has changed")
    dispatch(hl.dsp.focus({window = left}), "Could not focus the split")
    require_value(hl.get_active_window() == left, "Could not focus the split")
    dispatch(hl.dsp.layout("splitratio " .. string.format("%.4f", ratio * 2) .. " exact"), "Could not resize the split")
    return
end
local function still_snapped(window, zone)
    local state = tile_together_snap_state and tile_together_snap_state[window.address]
    return state and state.identity == window.stable_id and state.monitor == monitor.name
        and state.workspace == tostring(workspace.id) and state.zone == zone
        and matches_geometry(window, table.unpack(state.after))
end
require_value(still_snapped(left, left_zone) and still_snapped(right, right_zone), "The snapped layout has changed")
local left_state = snapshot(left)
local right_state = snapshot(right)
local ok, issue = pcall(function()
    place_float(left, monitor, left_zone, ratio)
    place_float(right, monitor, right_zone, ratio)
end)
if not ok then
    pcall(restore, left_state)
    pcall(restore, right_state)
    error(issue, 0)
end
remember_zone(left, monitor, left_zone, ratio)
remember_zone(right, monitor, right_zone, ratio)
`;
}

function arrowSnapScript(address, monitorName, direction, ratio) {
    var targetAddr = address ? windowAddress(address) : "";
    var output = outputName(monitorName);
    if (direction !== "left" && direction !== "right" && direction !== "up" && direction !== "down")
        throw new Error("Invalid arrow direction");
    var split = clampRatio(ratio);
    return helpers + `
local target = ${targetAddr ? 'get_window("' + targetAddr + '")' : 'hl.get_active_window()'}
require_value(target and target.mapped and target.workspace and not target.workspace.special, "No active window to snap")
require_value(not target.pinned and not target.group and not target.hidden and (target.fullscreen or 0) <= 1,
    "Choose a standalone window outside fullscreen")
local monitor = get_monitor("${output}")
if target.monitor and target.monitor.name and target.monitor.name ~= "" then
    monitor = get_monitor(target.monitor.name)
end
tile_together_snap_state = tile_together_snap_state or {}
local saved = tile_together_snap_state[target.address]
local th = title_height(target)
local current_zone = ""
local active_ratio = ${split}

if saved and saved.identity == target.stable_id and saved.monitor == monitor.name
    and saved.workspace == workspace_name(target.workspace) and target.floating
    and matches_geometry(target, table.unpack(saved.after)) then
    current_zone = saved.zone
    active_ratio = saved.ratio or active_ratio
elseif target.floating then
    for _, candidate in ipairs({"left", "right", "top-left", "top-right", "bottom-left", "bottom-right", "maximize", "top", "bottom"}) do
        if matches_geometry(target, box(monitor, candidate, th, active_ratio)) then
            current_zone = candidate
            break
        end
    end
end

local dir = "${direction}"
local next_zone = ""
if current_zone == "" then
    if dir == "left" then next_zone = "left"
    elseif dir == "right" then next_zone = "right"
    elseif dir == "up" then next_zone = "maximize"
    else next_zone = "restore" end
elseif current_zone == "maximize" then
    if dir == "down" then next_zone = "restore"
    elseif dir == "left" or dir == "right" then next_zone = dir
    else next_zone = "maximize" end
elseif current_zone == "left" then
    if dir == "up" then next_zone = "top-left"
    elseif dir == "down" then next_zone = "bottom-left"
    elseif dir == "right" then next_zone = "restore"
    else next_zone = "left" end
elseif current_zone == "right" then
    if dir == "up" then next_zone = "top-right"
    elseif dir == "down" then next_zone = "bottom-right"
    elseif dir == "left" then next_zone = "restore"
    else next_zone = "right" end
elseif current_zone == "top-left" then
    if dir == "down" then next_zone = "left"
    elseif dir == "right" then next_zone = "top-right"
    elseif dir == "up" then next_zone = "maximize"
    else next_zone = "top-left" end
elseif current_zone == "bottom-left" then
    if dir == "up" then next_zone = "left"
    elseif dir == "right" then next_zone = "bottom-right"
    elseif dir == "down" then next_zone = "restore"
    else next_zone = "bottom-left" end
elseif current_zone == "top-right" then
    if dir == "down" then next_zone = "right"
    elseif dir == "left" then next_zone = "top-left"
    elseif dir == "up" then next_zone = "maximize"
    else next_zone = "top-right" end
elseif current_zone == "bottom-right" then
    if dir == "up" then next_zone = "right"
    elseif dir == "left" then next_zone = "bottom-left"
    elseif dir == "down" then next_zone = "restore"
    else next_zone = "bottom-right" end
end

local before = snapshot(target)
clear_maximized(target)
if next_zone == "restore" then
    if saved and saved.pre and saved.pre.floating then
        floating(target, true)
        local wx, wy, ww, wh = work_area(monitor)
        local p = saved.pre
        local rw = math.min(p.width, ww)
        local rh = math.min(p.height, wh - th)
        local rx = math.max(wx, math.min(p.x, wx + ww - rw))
        local ry = math.max(wy + th, math.min(p.y, wy + wh - rh))
        geometry(target, rx, ry, rw, rh)
    elseif saved and saved.pre and not saved.pre.floating then
        floating(target, false)
    elseif target.floating then
        local wx, wy, ww, wh = work_area(monitor)
        local rw = math.floor(ww * 0.64)
        local rh = math.floor((wh - th) * 0.68)
        geometry(target, wx + math.floor((ww - rw) / 2), wy + th + math.floor((wh - th - rh) / 2), rw, rh)
    end
    tile_together_snap_state[target.address] = nil
    hl.dispatch(hl.dsp.event("community.tile-together:zone-clear:" .. target.address))
    return
end

local ok, issue = pcall(function()
    place_float(target, monitor, next_zone, active_ratio)
    remember_zone(target, monitor, next_zone, active_ratio, current_zone == "" and before or nil)
    hl.dispatch(hl.dsp.event("community.tile-together:zone:" .. target.address .. ":" .. monitor.name .. ":" .. next_zone .. ":" .. tostring(active_ratio)))
end)
if not ok then
    pcall(restore, before)
    error(issue, 0)
end
`;
}

function undoScript(token) {
    return helpers + `
local record = tile_together_snap_undo
require_value(record and record.token == "${snapToken(token)}", "The snapped layout has changed")
tile_together_snap_undo = nil
hl.dispatch(hl.dsp.event("community.tile-together:undo-clear"))

local monitor = get_monitor(record.monitor)
require_value(output_geometry(monitor) == record.geometry and monitor.active_workspace
    and tostring(monitor.active_workspace.id) == record.workspace, "The snapped layout has changed")

local current = {}
for index, item in ipairs(record.items) do
    local window = get_window(item.address)
    require_value(window.floating and window.fullscreen == 0 and window.stable_id == item.identity
        and workspace_name(window.workspace) == record.workspace and matches_geometry(window, table.unpack(item.after)),
        "The snapped layout has changed")
    current[index] = snapshot(window)
end
local ok, issue = pcall(function()
    for index, item in ipairs(record.items) do
        geometry(current[index].window, table.unpack(item.before))
    end
end)
if not ok then
    for _, state in ipairs(current) do pcall(restore, state) end
    error(issue, 0)
end
`;
}

function expandScript(address, monitor, workspaceId, zone, ratio) {
    var window = windowAddress(address);
    var output = outputName(monitor);
    var edge = zone === undefined ? "" : snapZone(zone);
    var split = clampRatio(ratio);
    if (typeof workspaceId !== "number" || !Number.isInteger(workspaceId)
        || workspaceId < 1 || workspaceId >= 2147483647)
        throw new Error("Invalid snap workspace");
    return helpers + `
local window = get_window("${window}")
local monitor = get_monitor("${output}")
if not window.floating or window.fullscreen ~= 0 or window.workspace.id ~= ${workspaceId}
    or not window.monitor or window.monitor.name ~= monitor.name then
    return
end
for _, other in ipairs(hl.get_workspace_windows(tostring(window.workspace.id))) do
    if other.address ~= window.address then return end
end
local edge = "${edge}"
if edge ~= "" then
    if not matches_geometry(window, box(monitor, edge, title_height(window), ${split})) then return end
end
geometry(window, box(monitor, "", title_height(window)))
`;
}

if (typeof module !== "undefined")
    module.exports = {
        snapScript: snapScript,
        adjustSplitScript: adjustSplitScript,
        arrowSnapScript: arrowSnapScript,
        expandScript: expandScript,
        undoScript: undoScript
    };
