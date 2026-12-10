#include <hyprland/src/desktop/view/window/Window.hpp>
#include <hyprland/src/ipc/s2/S2.hpp>
#include <hyprland/src/layout/LayoutManager.hpp>
#include <hyprland/src/layout/supplementary/DragController.hpp>
#include <hyprland/src/output/Monitor.hpp>
#include <hyprland/src/plugins/PluginAPI.hpp>
#include <hyprland/src/state/MonitorState.hpp>

#include <chrono>
#include <cmath>
#include <cstdint>
#include <format>
#include <stdexcept>
#include <linux/input-event-codes.h>
#include <string_view>

namespace {
CHyprSignalListener motionListener;
CHyprSignalListener endedListener;
PHLWINDOWREF draggedWindow;
std::chrono::steady_clock::time_point lastPreview;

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
    if (drag->mode() != MBIND_MOVE)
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

APICALL EXPORT PLUGIN_DESCRIPTION_INFO PLUGIN_INIT(HANDLE) {
    if (std::string_view{__hyprland_api_get_hash()} != __hyprland_api_get_client_hash())
        throw std::runtime_error("Tile Together was built for a different Hyprland version");

    motionListener = Event::bus()->m_events.input.mouse.move.listen(
        [](Vector2D, Event::SCallbackInfo&) { onDragMotion(); });
    endedListener = Event::bus()->m_events.input.mouse.button.listen(
        [](IPointer::SButtonEvent event, Event::SCallbackInfo&) {
            if (event.button == BTN_LEFT && event.state == WL_POINTER_BUTTON_STATE_RELEASED)
                onDragEnded();
        });
    return {"tile-together-drag", "Observes native window drags for Tile Together", "Tile Together contributors", "0.5.3"};
}

APICALL EXPORT void PLUGIN_EXIT() {
    motionListener.reset();
    endedListener.reset();
    draggedWindow.reset();
}
