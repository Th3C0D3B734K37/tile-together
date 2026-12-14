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

local function can_resize(window)
    return not window.pinned and not window.group and not window.hidden
        and not window.swallowing and (window.fullscreen or 0) <= 1
end

local function get_window(address)
    local window = hl.get_window("address:" .. address)
    require_value(window and window.mapped and window.workspace, "A selected window has closed")
    require_value(can_resize(window), "Choose a standalone window outside fullscreen")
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

local function window_metrics(window)
    local query = hl.plugin and hl.plugin.tile_together and hl.plugin.tile_together.window_metrics
    return query and query(window.address) or nil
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

local function title_height(window, metrics)
    metrics = metrics or window_metrics(window)
    if metrics and metrics.top ~= nil and window.floating then return math.ceil(metrics.top) end
    if hl.plugin and not hl.plugin.hyprbars then return 0 end
    if hl.get_config("plugin.hyprbars.enabled") == false then return 0 end
    if window.csd == true or not has_tag(window, "omarchy-titlebar") then return 0 end
    return tonumber(hl.get_config("plugin.hyprbars.bar_height")) or 0
end

local function usable_area(monitor)
    require_value(type(monitor.scale) == "number" and monitor.scale > 0 and monitor.scale < math.huge,
        "The output scale is unavailable")
    local width = math.floor(monitor.width / monitor.scale)
    local height = math.floor(monitor.height / monitor.scale)
    if (monitor.transform or 0) % 2 == 1 then width, height = height, width end

    local reserved = monitor.reserved
    require_value(type(reserved) == "table" and reserve_margin(reserved.left) and reserve_margin(reserved.top)
        and reserve_margin(reserved.right) and reserve_margin(reserved.bottom), "The compositor work area is unavailable")
    local left, top = math.ceil(reserved.left), math.ceil(reserved.top)
    return (monitor.x or 0) + left, (monitor.y or 0) + top,
        width - left - math.ceil(reserved.right), height - top - math.ceil(reserved.bottom)
end

local function work_area(monitor)
    local x, y, width, height = usable_area(monitor)
    local query = hl.plugin and hl.plugin.tile_together and hl.plugin.tile_together.workspace_gaps
    local gaps = query and query(monitor.name) or {}
    local outer = edge_insets(gaps.outer or hl.get_config("general.gaps_out"))
    local inner = edge_insets(gaps.inner or hl.get_config("general.gaps_in"))
    local padding = query and 0 or tonumber(hl.get_config("general.border_size")) or 0
    local left, right = math.max(padding, outer.left), math.max(padding, outer.right)
    local top, bottom = math.max(padding, outer.top), math.max(padding, outer.bottom)
    local wx, wy = x + left, y + top
    local ww, wh = width - left - right, height - top - bottom
    require_value(ww >= 200 and wh >= 160, "The available area is too small")
    inner.left, inner.right = math.max(padding, inner.left), math.max(padding, inner.right)
    inner.top, inner.bottom = math.max(padding, inner.top), math.max(padding, inner.bottom)
    return wx, wy, ww, wh, inner
end

local function box(monitor, zone, title_h, ratio, allow_small, cut)
    local wx, wy, ww, wh, inner = work_area(monitor)
    local split = tonumber(ratio) or 0.5
    local mid_x = cut and cut.axis == "x" and cut.at or math.floor(wx + ww * split + 1e-7)
    local mid_y = cut and cut.axis == "y" and cut.at or math.floor(wy + wh * 0.5)

    local x, y, w, h = wx, wy, ww, wh
    if zone == "left" or zone:sub(-5) == "-left" then
        w = mid_x - inner.right - wx
    elseif zone == "right" or zone:sub(-6) == "-right" then
        x = mid_x + inner.left
        w = wx + ww - x
    end
    if zone == "top" or zone:sub(1, 4) == "top-" then
        h = mid_y - inner.bottom - wy
    elseif zone == "bottom" or zone:sub(1, 7) == "bottom-" then
        y = mid_y + inner.top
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

local function frame_border(metrics)
    return metrics and math.ceil(metrics.border or 0) or 0
end

local function window_slot(window, monitor, zone, ratio, metrics, cut)
    local th = title_height(window, metrics)
    local border = frame_border(metrics)
    local x, y, w, h = box(monitor, zone, th, ratio, true, cut)
    x, y, w, h = x + border, y + border, w - 2 * border, h - 2 * border
    metrics = metrics or {}
    local width = math.min(w, metrics.max_width and metrics.max_width > 0 and math.floor(metrics.max_width) or w)
    local height = math.min(h, metrics.max_height and metrics.max_height > 0 and math.floor(metrics.max_height) or h)
    if width < math.max(100, metrics.min_width or 0) or height < math.max(80, metrics.min_height or 0) then return nil end
    if zone == "right" or zone:sub(-6) == "-right" then x = x + w - width end
    if zone == "bottom" or zone:sub(1, 7) == "bottom-" then y = y + h - height end
    return x, y, width, height, th, border
end

local function layout_item(window, monitor, zone, ratio, cut, metrics)
    metrics = metrics or window_metrics(window)
    local x, y, w, h, th, border = window_slot(window, monitor, zone, ratio, metrics, cut)
    if not x then return nil end
    return {
        window = window, zone = zone, rectangle = {x, y, w, h},
        frame = {x - border, y - th - border, w + 2 * border, h + th + 2 * border},
    }
end

local function vertical_zone(zone)
    local side = zone:match("^top%-(.+)$") or zone:match("^bottom%-(.+)$")
    if zone == "top" or zone == "bottom" then side = "" end
    return side, zone:sub(1, 3) == "top"
end

local function opposing_zone(zone)
    if zone == "left" then return "right" end
    if zone == "right" then return "left" end
    local side, upper = vertical_zone(zone)
    if side == nil then return nil end
    return (upper and "bottom" or "top") .. (side == "" and "" or "-" .. side)
end

local function current_snap(window, monitor, workspace)
    local saved = tile_together_snap_state and tile_together_snap_state[window.address]
    if saved and window.floating and window.fullscreen == 0 and window.monitor and window.monitor.name == monitor.name
        and saved.identity == window.stable_id and saved.workspace == workspace and saved.monitor == monitor.name
        and matches_geometry(window, table.unpack(saved.after)) then return saved end
end

local function column_ratio(first, monitor, workspace, zone, ratio)
    local side = vertical_zone(zone)
    if side ~= "left" and side ~= "right" then return ratio end
    local opposite = side == "left" and "right" or "left"
    for _, other in ipairs(hl.get_workspace_windows(workspace)) do
        if other.address ~= first.address and other.mapped then
            local saved = current_snap(other, monitor, workspace)
            if saved and saved.zone == opposite then return saved.ratio end
        end
    end
    return ratio
end

local function adjoining_window(first, monitor, workspace, zone, ratio, allow_horizontal)
    local opposing = opposing_zone(zone)
    if not opposing then return nil end
    if not allow_horizontal and vertical_zone(zone) == nil then return nil, opposing end
    local sibling
    for _, other in ipairs(hl.get_workspace_windows(workspace)) do
        if other.address ~= first.address and other.mapped and can_resize(other) then
            local saved = current_snap(other, monitor, workspace)
            if saved and saved.zone == opposing and saved.ratio == ratio then
                if sibling then return nil end
                sibling = other
            end
        end
    end
    return sibling, opposing
end

local function divider_limits(first, second, monitor, zone, ratio, anchor, offset)
    local axis = vertical_zone(zone) == nil and "x" or "y"

    local first_metrics, second_metrics = window_metrics(first), second and window_metrics(second)
    local function minimum(window, metrics)
        local border = 2 * frame_border(metrics)
        if axis == "x" then return math.max(100, metrics and metrics.min_width or 0) + border end
        return math.max(80, metrics and metrics.min_height or 0) + border + (window and title_height(window, metrics) or 0)
    end
    local low_window, high_window = first, second
    local low_metrics, high_metrics = first_metrics, second_metrics
    if zone == "right" or zone:sub(1, 6) == "bottom" then
        low_window, high_window = second, first
        low_metrics, high_metrics = second_metrics, first_metrics
    end
    local wx, wy, ww, wh, inner = work_area(monitor)
    local origin, length = wx, ww
    local low_gap, high_gap = inner.right, inner.left
    if axis == "y" then origin, length, low_gap, high_gap = wy, wh, inner.bottom, inner.top end
    local low = math.ceil(origin + minimum(low_window, low_metrics) + low_gap)
    local high = math.floor(origin + length - minimum(high_window, high_metrics) - high_gap)
    if low > high then return nil end
    local preferred = math.floor(origin + length * (axis == "y" and 0.5 or ratio))
    if anchor and second then
        local pos, sz = second.at, second.size
        local border = frame_border(second_metrics)
        if second == low_window then
            preferred = (axis == "x" and pos.x + sz.x or pos.y + sz.y) + border + low_gap
        else
            preferred = (axis == "x" and pos.x or pos.y - title_height(second, second_metrics)) - border - high_gap
        end
    end
    return {axis = axis, low = low, high = high,
        at = math.floor(math.max(low, math.min(high, preferred + (offset or 0))))}
end

local function snap_plan(first, second, monitor, zone, other_zone, ratio, anchor, offset)
    local cut
    if other_zone and opposing_zone(zone) == other_zone then
        cut = divider_limits(first, second, monitor, zone, ratio, anchor, offset)
        if not cut then return nil end
    end
    local primary = layout_item(first, monitor, zone, ratio, cut)
    local secondary = second and layout_item(second, monitor, other_zone, ratio, cut)
    if not primary or (second and not secondary) then return nil end
    local actual_ratio = ratio
    if cut and cut.axis == "x" then
        local wx, _, ww = work_area(monitor)
        actual_ratio = (cut.at - wx) / ww
    end
    return {primary, secondary, ratio = actual_ratio}
end

local function frame_overlaps(a, b, tolerance)
    tolerance = tolerance or 4
    return math.min(a[1] + a[3], b[1] + b[3]) - math.max(a[1], b[1]) > tolerance
        and math.min(a[2] + a[4], b[2] + b[4]) - math.max(a[2], b[2]) > tolerance
end

local function window_frame(window, metrics)
    local pos, size = window.at, window.size
    local title = title_height(window, metrics)
    local border = frame_border(metrics)
    return {pos.x - border, pos.y - title - border, size.x + 2 * border, size.y + title + 2 * border}
end

local function occupied(plan, monitor, workspace)
    for _, other in ipairs(hl.get_workspace_windows(workspace)) do
        if other.address ~= plan[1].window.address and (not plan[2] or other.address ~= plan[2].window.address)
            and other.mapped and current_snap(other, monitor, workspace) then
            local frame = window_frame(other, window_metrics(other))
            for _, item in ipairs(plan) do
                if frame_overlaps(frame, item.frame) then return true end
            end
        end
    end
    return false
end

local function floating_plan(first, second, monitor, workspace, zone, opposite, ratio)
    local adaptive = has_tag(first, "omarchy-floating-workspace")
    local adopted = false
    if adaptive then
        ratio = column_ratio(first, monitor, workspace, zone, ratio)
        if not second then
            second, opposite = adjoining_window(first, monitor, workspace, zone, ratio)
            adopted = second ~= nil
        end
    end
    local plan = snap_plan(first, second, monitor, zone, (second or adaptive) and opposite or nil, ratio, adopted)
    if plan and adaptive and occupied(plan, monitor, workspace) then plan = nil end
    return plan, second, opposite, plan and plan.ratio or ratio, adopted
end

local function snap_companion(first, monitor, workspace, zones, ratio, first_zone)
    local candidates = {}
    local available = {}
    for _, zone in ipairs(zones) do
        local x, y, w, h = box(monitor, zone, 0, ratio, true)
        if w >= 100 and h >= 80 then available[zone] = {x, y, w, h} end
    end
    for _, window in ipairs(hl.get_workspace_windows(workspace)) do
        if window.address ~= first.address and window.mapped and not window.hidden then
            local metrics = window_metrics(window)
            local placed = current_snap(window, monitor, workspace)
            if not placed then
                for _, candidate_ratio in ipairs({ratio, 0.5, 0.65}) do
                    for _, zone in ipairs({"left", "right", "top", "bottom", "top-left", "top-right", "bottom-left", "bottom-right", "maximize"}) do
                        local item = layout_item(window, monitor, zone, candidate_ratio, nil, metrics)
                        if item and matches_geometry(window, table.unpack(item.rectangle)) then
                            placed = true
                            break
                        end
                    end
                    if placed then break end
                end
            end
            if placed then
                local frame = window_frame(window, metrics)
                for zone, slot in pairs(available) do
                    if frame_overlaps(frame, slot) then available[zone] = nil end
                end
            elseif window.floating and can_resize(window) then
                candidates[#candidates + 1] = {window = window, metrics = metrics}
            end
        end
    end
    local parked = hl.get_workspace_windows("special:minimized") or {}
    for _, window in ipairs(parked) do
        if window.mapped and can_resize(window) and has_tag(window, "omarchy-minimized-from-" .. workspace) then
            candidates[#candidates + 1] = {window = window, metrics = window_metrics(window)}
        end
    end
    for _, zone in ipairs(zones) do
        if available[zone] then
            local fitting = {}
            for _, entry in ipairs(candidates) do
                local fits
                if opposing_zone(first_zone) == zone and has_tag(first, "omarchy-floating-workspace") then
                    fits = snap_plan(first, entry.window, monitor, first_zone, zone, ratio)
                else
                    fits = window_slot(entry.window, monitor, zone, ratio, entry.metrics)
                end
                if fits then
                    fitting[#fitting + 1] = entry.window.address
                end
            end
            if #fitting > 0 then return zone, fitting end
        end
    end
    return "", {}
end

local function in_frame_bounds(frame, monitor)
    local wx, wy, ww, wh = usable_area(monitor)
    local x, y, w, h = table.unpack(frame)
    return x >= wx and y >= wy and x + w <= wx + ww and y + h <= wy + wh
end

local function place_float(window, monitor, zone, ratio, plan)
    require_value(window.floating, "The selected window is no longer floating")
    plan = require_value(plan or layout_item(window, monitor, zone, ratio), "The window needs more room to snap")
    local x, y, w, h = table.unpack(plan.rectangle)
    geometry(window, x, y, w, h)
    -- The Lua window geometry reports the compositor's destination, even during animations.
    require_value(window.floating and matches_geometry(window, x, y, w, h),
        "A selected window did not reach its snap zone")
    local frame = window_frame(window, window_metrics(window))
    require_value(in_frame_bounds(frame, monitor),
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
    local x, y, w, h, gaps = work_area(monitor)
    return table.concat({ monitor.x, monitor.y, monitor.width, monitor.height, monitor.scale,
        monitor.transform or 0, x, y, w, h, gaps.left, gaps.top, gaps.right, gaps.bottom }, ":")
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
    for address, state in pairs(tile_together_snap_state) do
        local live = hl.get_window("address:" .. address)
        if not live or not live.mapped or live.stable_id ~= state.identity then
            tile_together_snap_state[address] = nil
        end
    end
    local existing = tile_together_snap_state[window.address]
    local saved_pre = (existing and existing.identity == window.stable_id and existing.pre) or pre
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

local function keep_visible(state, monitor)
    local window = state.window
    if not state.floating or state.mode ~= 0 or state.workspace ~= workspace_name(monitor.active_workspace) then return end
    local wx, wy, ww, wh = work_area(monitor)
    local th = title_height(window, window_metrics(window))
    local width = math.min(state.width, ww)
    local height = math.min(state.height, wh - th)
    local x = math.max(wx, math.min(state.x, wx + ww - width))
    local y = math.max(wy + th, math.min(state.y, wy + wh - height))
    if x ~= state.x or y ~= state.y or width ~= state.width or height ~= state.height then
        geometry(window, x, y, width, height)
    end
end

local function restore_visible(state, monitor)
    restore(state)
    keep_visible(state, monitor)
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

local function resize_pair(plan, monitor, destination)
    if not plan or occupied(plan, monitor, destination) then return false end
    local states = {snapshot(plan[1].window), snapshot(plan[2].window)}
    local ok, issue = pcall(function()
        for _, item in ipairs(plan) do place_float(item.window, monitor, item.zone, plan.ratio, item) end
    end)
    if not ok then
        for _, state in ipairs(states) do pcall(restore, state) end
        error(issue, 0)
    end
    for _, item in ipairs(plan) do remember_zone(item.window, monitor, item.zone, plan.ratio) end
    return true
end

local function pointer_pair(first, monitor)
    local active = monitor and monitor.active_workspace
    local special = monitor and monitor.special_workspace
    if not first or not active or active.id < 1 or not first.workspace or active.id ~= first.workspace.id
        or active.fullscreen_window or (special and special.name ~= "") or not has_tag(first, "omarchy-floating-workspace")
        or not first.mapped or not can_resize(first) then return nil end
    local destination = tostring(active.id)
    local saved = current_snap(first, monitor, destination)
    if not saved then return nil end
    local second, opposite = adjoining_window(first, monitor, destination, saved.zone, saved.ratio, true)
    if not second then return nil end
    local cut = divider_limits(first, second, monitor, saved.zone, saved.ratio, true)
    if not cut or cut.low >= cut.high then return nil end

    local a = window_frame(first, window_metrics(first))
    local b = window_frame(second, window_metrics(second))
    local axis = cut.axis == "x" and 1 or 2
    if a[axis] > b[axis] then a, b = b, a end
    local gap_start = math.ceil(a[axis] + a[axis + 2])
    local gap_end = math.floor(b[axis])
    local cross = 3 - axis
    local start = math.ceil(math.max(a[cross], b[cross]))
    local finish = math.floor(math.min(a[cross] + a[cross + 2], b[cross] + b[cross + 2]))
    local gap, length = gap_end - gap_start, math.min(72, finish - start)
    if gap < 3 or gap > 24 or length < 48 then return nil end
    local center = math.floor((start + finish - length) / 2)
    local rectangle = axis == 1 and {gap_start, center, gap, length} or {center, gap_start, length, gap}
    for _, other in ipairs(hl.get_windows()) do
        if other.address ~= first.address and other.address ~= second.address and other.mapped
            and not other.hidden and other.workspace and (other.pinned or other.workspace.id == active.id)
            and frame_overlaps(window_frame(other, window_metrics(other)), rectangle, 0) then return nil end
    end
    return {peer = second, opposite = opposite, saved = saved, cut = cut, rectangle = rectangle, destination = destination}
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
local floating_workspace = has_tag(first, "omarchy-floating-workspace")
local other_windows = false
for _, window in ipairs(hl.get_workspace_windows(destination)) do
    if window.address ~= first.address and (not second or window.address ~= second.address) then
        other_windows = true
        require_value((window.fullscreen or 0) == 0, "Restore the maximized window before snapping")
    end
end
local native = second and not other_windows and workspace.tiled_layout == "dwindle" and not floating_workspace
    and (zone == "left" or zone == "right") and opposite == (zone == "left" and "right" or "left")
    and math.abs(ratio - 0.5) <= 0.005
local plan, adopted_sibling
if not native then
    require_value(first.floating and (not second or second.floating),
        "Use the workspace's native tiling for tiled windows")
    plan, second, opposite, ratio, adopted_sibling = floating_plan(first, second, monitor, destination, zone, opposite, ratio)
end
${assist ? `
local zones = {${slots}}
local function emit_result(status, available, candidates)
    hl.dispatch(hl.dsp.event("community.tile-together:snap-result:${token}:" .. destination .. ":"
        .. status .. ":" .. (available or "") .. ":" .. (candidates or "")))
end
if not native and not plan then
    keep_visible(snapshot(first), monitor)
    emit_result("fit")
    return
end
if second and not adopted_sibling and not native then
    local available, fitting = snap_companion(first, monitor, destination, {opposite}, ratio, zone)
    local eligible = false
    for _, address in ipairs(fitting) do
        if address == second.address then eligible = true; break end
    end
    require_value(available == opposite and eligible, "The snapped layout has changed")
end
` : 'require_value(native or plan, "The window needs more room to snap")'}
if ${!!(options && options.restore)} then
    require_value(second and second.workspace.name == "special:minimized", "The companion is no longer minimized")
    local saved = current_snap(first, monitor, destination)
    local unchanged = saved and (saved.zone == zone or (not other_windows and saved.zone == "maximize"))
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
        place_float(first, monitor, zone, ratio, plan[1])
        if second and opposite ~= "" then
            place_float(second, monitor, opposite, ratio, plan[2])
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
    local result = verify_slot(expected_first)
    local companion_result = expected_second and verify_slot(expected_second) or "ok"
    if not current or not current.active_workspace or workspace_name(current.active_workspace) ~= destination
        or output_geometry(current) ~= bounds or result == "changed" or companion_result == "changed" then
        if current then
            if expected_second and companion_result == "ok" then pcall(restore_visible, second_state, current) end
            if result == "ok" then pcall(restore_visible, first_state, current) end
        end
        emit_result("changed")
        return
    end
    local primary_frame = window_frame(first, window_metrics(first))
    local secondary_frame = second and window_frame(second, window_metrics(second))
    if result == "fit" or companion_result == "fit" or not in_frame_bounds(primary_frame, current)
        or (secondary_frame and (not in_frame_bounds(secondary_frame, current) or frame_overlaps(primary_frame, secondary_frame, 0))) then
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
    local available, fitting = snap_companion(first, current, destination, zones, ratio, zone)
    commit()
    emit_result("ok", available, table.concat(fitting, ",", 1, math.min(#fitting, 32)))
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
    local state = current_snap(window, monitor, tostring(workspace.id))
    return state and state.zone == zone
end
require_value(still_snapped(left, left_zone) and still_snapped(right, right_zone), "The snapped layout has changed")
local plan = require_value(snap_plan(left, right, monitor, left_zone, right_zone, ratio),
    "The windows need more room to resize the split")
require_value(resize_pair(plan, monitor, tostring(workspace.id)), "The snapped layout has changed")
`;
}

function resizeStackScript(address, monitorName, grow) {
    var window = windowAddress(address);
    var output = outputName(monitorName);
    return helpers + `
local first = get_window("${window}")
local monitor = get_monitor("${output}")
local workspace = monitor.active_workspace
local special = monitor.special_workspace
if not workspace or first.workspace.id ~= workspace.id or (special and special.name ~= "") then return end
local destination = tostring(workspace.id)
local saved = current_snap(first, monitor, destination)
if not saved or not has_tag(first, "omarchy-floating-workspace") then return end
local second, opposite = adjoining_window(first, monitor, destination, saved.zone, saved.ratio)
if not second then return end
local _, upper = vertical_zone(saved.zone)
local _, _, _, height = work_area(monitor)
local delta = math.floor(height * 0.05) * (upper and 1 or -1) * ${grow ? 1 : -1}
local plan = snap_plan(first, second, monitor, saved.zone, opposite, saved.ratio, true, delta)
resize_pair(plan, monitor, destination)
`;
}

function dividerScript(address, monitorName, token, drag) {
    var addressValue = windowAddress(address);
    var output = outputName(monitorName);
    var id = snapToken(token);
    var operation;
    if (drag) {
        var peer = windowAddress(drag.peer);
        if (!Number.isInteger(drag.at) || Math.abs(drag.at) > 1000000
            || !Number.isInteger(drag.delta) || Math.abs(drag.delta) > 1000000)
            throw new Error("Invalid divider position");
        operation = `
if not pair or pair.peer.address ~= "${peer}" or pair.cut.at - origin ~= ${drag.at} then return end
local plan = snap_plan(first, pair.peer, monitor, pair.saved.zone, pair.opposite, pair.saved.ratio, true, ${drag.delta})
if resize_pair(plan, monitor, pair.destination) and pair.cut.axis == "x" then
    hl.dispatch(hl.dsp.event("community.tile-together:divider-ratio:" .. pair.destination .. ":" .. tostring(plan.ratio)))
end`;
    } else {
        operation = `
local data = ""
if pair then
    local x, y, w, h = table.unpack(pair.rectangle)
    data = string.format("%s,%s,%d,%d,%d,%d,%d,%d,%d", pair.peer.address, pair.cut.axis,
        x - monitor.x, y - monitor.y, w, h,
        pair.cut.at - origin, pair.cut.low - origin, pair.cut.high - origin)
end
hl.dispatch(hl.dsp.event("community.tile-together:divider:${id}:" .. data))`;
    }
    return helpers + `
local first = hl.get_active_window()
if not first or first.address ~= "${addressValue}" then return end
local monitor = hl.get_monitor("${output}")
local pair = pointer_pair(first, monitor)
local origin = pair and (pair.cut.axis == "x" and monitor.x or monitor.y) or 0
${operation}
`;
}

function previewScript(address, monitorName, zone, ratio, token) {
    var window = windowAddress(address);
    var output = outputName(monitorName);
    var target = snapZone(zone);
    var split = clampRatio(ratio);
    var preview = snapToken(token);
    return helpers + `
local monitor = hl.get_monitor("${output}")
local first = hl.get_window("address:${window}")
local workspace = monitor and monitor.active_workspace
local special = monitor and monitor.special_workspace
local frames = {}
if first and first.mapped and first.floating and can_resize(first) and first.workspace and workspace
    and workspace.id > 0 and first.workspace.id == workspace.id and (not special or special.name == "")
    and (not workspace.fullscreen_window or workspace.fullscreen_window.address == first.address) then
    local plan = floating_plan(first, nil, monitor, tostring(workspace.id), "${target}", "", ${split})
    for _, item in ipairs(plan or {}) do
        local x, y, w, h = table.unpack(item.frame)
        frames[#frames + 1] = string.format("%d,%d,%d,%d",
            math.floor(x - monitor.x), math.floor(y - monitor.y), math.floor(w), math.floor(h))
    end
end
hl.dispatch(hl.dsp.event("community.tile-together:preview:${preview}:" .. table.concat(frames, ";")))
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
if not target.floating then
    hl.dispatch(hl.dsp.focus({direction = ({left = "l", right = "r", up = "u", down = "d"})["${direction}"]}))
    return
end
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
    local saved = current_snap(window, monitor, tostring(window.workspace.id))
    if not saved or saved.zone ~= edge then return end
end
place_float(window, monitor, "maximize", ${split})
remember_zone(window, monitor, "maximize", ${split})
`;
}

if (typeof module !== "undefined")
    module.exports = {
        snapScript: snapScript,
        previewScript: previewScript,
        adjustSplitScript: adjustSplitScript,
        resizeStackScript: resizeStackScript,
        dividerScript: dividerScript,
        arrowSnapScript: arrowSnapScript,
        expandScript: expandScript,
        undoScript: undoScript
    };
