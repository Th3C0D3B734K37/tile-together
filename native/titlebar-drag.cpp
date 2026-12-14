#include <hyprland/src/config/shared/workspace/WorkspaceRuleManager.hpp>
#include <hyprland/src/desktop/view/window/Window.hpp>
#include <hyprland/src/desktop/state/WindowState.hpp>
#include <hyprland/src/ipc/s2/S2.hpp>
#include <hyprland/src/layout/LayoutManager.hpp>
#include <hyprland/src/layout/supplementary/DragController.hpp>
#include <hyprland/src/output/Monitor.hpp>
#include <hyprland/src/plugins/PluginAPI.hpp>
#include <hyprland/src/state/MonitorState.hpp>

#include <algorithm>
#include <charconv>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <format>
#include <stdexcept>
#include <linux/input-event-codes.h>
#include <lua.hpp>
#include <string_view>

namespace {
CHyprSignalListener motionListener;
CHyprSignalListener endedListener;
CHyprSignalListener resizeEndedListener;
PHLWINDOWREF draggedWindow;
std::chrono::steady_clock::time_point lastPreview;
bool resizingWindow = false;

int windowMetrics(lua_State* state) {
    size_t length = 0;
    const auto* input = lua_tolstring(state, 1, &length);
    const std::string_view address(input ? input : "", length);
    if (!address.starts_with("0x") || address.size() <= 2)
        return 0;

    std::uintptr_t id = 0;
    const auto* end = address.data() + address.size();
    const auto result = std::from_chars(address.data() + 2, end, id, 16);
    if (result.ec != std::errc{} || result.ptr != end)
        return 0;

    const auto& windows = Desktop::windowState()->windows();
    const auto match = std::ranges::find_if(windows, [id](const auto& window) {
        return window && reinterpret_cast<std::uintptr_t>(window.get()) == id && window->mapped();
    });
    if (match == windows.end())
        return 0;

    const auto& window = *match;
    const auto target = window->layoutTarget();
    if (!target)
        return 0;

    lua_createtable(state, 0, 6);
    const auto field = [state](const char* name, double value) {
        if (std::isfinite(value) && value >= 0) {
            lua_pushnumber(state, value);
            lua_setfield(state, -2, name);
        }
    };
    if (const auto minimum = target->minSize()) {
        field("min_width", minimum->x);
        field("min_height", minimum->y);
    }
    if (const auto maximum = target->maxSize()) {
        field("max_width", maximum->x);
        field("max_height", maximum->y);
    }
    const auto reserved = window->getFullWindowReservedArea();
    // Hyprland's border is symmetric. The extra top reservation is the titlebar.
    field("border", reserved.bottomRight.y);
    field("top", std::max(0.0, reserved.topLeft.y - reserved.bottomRight.y));
    return 1;
}

int workspaceGaps(lua_State* state) {
    size_t length = 0;
    const auto* input = lua_tolstring(state, 1, &length);
    if (!input || length == 0)
        return 0;
    const std::string_view name(input, length);
    const auto& monitors = State::monitorState()->monitors();
    const auto found = std::ranges::find_if(monitors, [name](const auto& monitor) {
        return monitor && monitor->m_name == name;
    });
    if (found == monitors.end() || !(*found)->m_activeWorkspace)
        return 0;
    const auto rule = Config::workspaceRuleMgr()->getWorkspaceRuleFor((*found)->m_activeWorkspace);
    if (!rule)
        return 0;

    lua_createtable(state, 0, 2);
    const auto addGaps = [state](const char* key, const std::optional<Config::CCssGapData>& value) {
        if (!value)
            return;
        lua_createtable(state, 0, 4);
        lua_pushinteger(state, value->m_top);
        lua_setfield(state, -2, "top");
        lua_pushinteger(state, value->m_right);
        lua_setfield(state, -2, "right");
        lua_pushinteger(state, value->m_bottom);
        lua_setfield(state, -2, "bottom");
        lua_pushinteger(state, value->m_left);
        lua_setfield(state, -2, "left");
        lua_setfield(state, -2, key);
    };
    addGaps("inner", rule->m_gapsIn);
    const auto& floating = rule->m_floatGaps;
    addGaps("outer", floating && floating->m_top >= 0 ? floating : rule->m_gapsOut);
    return 1;
}

void publishDrag(const PHLWINDOW& window, bool commit) {
    const auto& socket = IPC::Socket2::sock();
    if (!socket)
        return;
    const auto cursor = g_pInputManager->getMouseCoordsInternal();
    const auto monitor = State::monitorState()->query().vec(cursor).run();
    if (!monitor) {
        socket->postEvent({"custom", "community.tile-together:snap-cancel"});
        return;
    }
    socket->postEvent({"custom", std::format("community.tile-together:drag-{}:0x{:x}:{}:{}:{}",
        commit ? "end" : "move", reinterpret_cast<std::uintptr_t>(window.get()), monitor->m_name,
        static_cast<int>(std::floor(cursor.x)), static_cast<int>(std::floor(cursor.y)))});
}

void onDragMotion() {
    const auto& drag = g_layoutManager->dragController();
    const auto mode = drag->mode();
    if (mode == MBIND_RESIZE || mode == MBIND_RESIZE_BLOCK_RATIO || mode == MBIND_RESIZE_FORCE_RATIO) {
        if (!resizingWindow && !drag->draggingTiled()) {
            resizingWindow = true;
            if (const auto& socket = IPC::Socket2::sock())
                socket->postEvent({"custom", "community.tile-together:resize-start"});
        }
        return;
    }
    if (mode != MBIND_MOVE || drag->draggingTiled())
        return;
    const auto target = drag->target();
    const auto window = target ? target->window() : nullptr;
    if (!window)
        return;
    const auto now = std::chrono::steady_clock::now();
    if (draggedWindow.lock() == window && now - lastPreview < std::chrono::milliseconds{16})
        return;
    draggedWindow = window;
    lastPreview = now;
    publishDrag(window, false);
}

void onDragEnded() {
    const auto window = draggedWindow.lock();
    draggedWindow.reset();
    if (window)
        publishDrag(window, true);
}
}

APICALL EXPORT std::string PLUGIN_API_VERSION() {
    return HYPRLAND_API_VERSION;
}

APICALL EXPORT PLUGIN_DESCRIPTION_INFO PLUGIN_INIT(HANDLE handle) {
    if (std::string_view{__hyprland_api_get_hash()} != __hyprland_api_get_client_hash())
        throw std::runtime_error("Tile Together was built for a different Hyprland version");

    if (!HyprlandAPI::addLuaFunction(handle, "tile_together", "window_metrics", windowMetrics))
        throw std::runtime_error("Tile Together could not register the window metrics query");
    if (!HyprlandAPI::addLuaFunction(handle, "tile_together", "workspace_gaps", workspaceGaps))
        throw std::runtime_error("Tile Together could not register the workspace gaps query");

    motionListener = Event::bus()->m_events.input.mouse.move.listen(
        [](Vector2D, Event::SCallbackInfo&) { onDragMotion(); });
    endedListener = Event::bus()->m_events.input.mouse.button.listen(
        [](IPointer::SButtonEvent event, Event::SCallbackInfo&) {
            if (event.button == BTN_LEFT && event.state == WL_POINTER_BUTTON_STATE_RELEASED)
                onDragEnded();
        });
    resizeEndedListener = g_layoutManager->dragController()->m_events.ended.listen([] {
        if (!resizingWindow)
            return;
        resizingWindow = false;
        if (const auto& socket = IPC::Socket2::sock())
            socket->postEvent({"custom", "community.tile-together:resize-end"});
    });
    return {"tile-together-drag", "Observes window drags and reports size limits", "Tile Together contributors", "0.5.8"};
}

APICALL EXPORT void PLUGIN_EXIT() {
    motionListener.reset();
    endedListener.reset();
    resizeEndedListener.reset();
    draggedWindow.reset();
}
