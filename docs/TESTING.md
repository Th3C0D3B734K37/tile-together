# Verification

Run the [build and automated checks](../README.md#verification) from the repository root. Node tests cover placement geometry, occupied slots, client size limits, stale placement rollback, Herdr pane identity, and focus recovery. The Lua tests cover gesture handling and stock fallback. The native build and Omarchy manifest validation require the matching Omarchy and Hyprland environment.

## Isolated desktop checks

For pointer resizing, start with the verified three-window Floating layout below and focus one of the stacked windows. Drag its grip with the pointer. Verify that the other column keeps its exact frame, the guide moves during the drag, and the two windows resize on release. Drag in the opposite direction past a window's minimum and verify that the divider stops at the limit. Repeat with a side-by-side pair. Cover the strip with another floating window to check that the handle goes away and the window receives the click.

Use a disposable Wayland session with a separate compositor, config, shell, and Herdr socket. The 0.5.7 checks used Omarchy 4.6.1, Hyprland 0.57.2, Quickshell, Foot, a Wayland Electron client, and Herdr 0.9.5. The output was 1920×1080 with Omarchy’s 26 px top bar, 30 px floating titlebars, 2 px borders, 10 px outer gaps, and 5 px inner gaps. The test bus had service activation disabled.

| Check | Observed result |
| --- | --- |
| Drop an app with an effective 620 px minimum into the upper-right corner above a snapped Foot window | The shared divider moved. The lower Foot content height went from 478 px to 336 px. The left window kept its position and size, and the rendered outer frames matched the preview. |
| Resize the stack with the optional seam keys | The divider stopped at the app’s minimum. Moving it in the other direction and back adjusted the two windows and restored the previous geometry. |
| Use asymmetric workspace gaps | The preview matched the final borders and frame positions. Adjacent sides combined into the configured 10 px vertical and 11 px horizontal separation. |
| Drag native tiles in Dwindle and Scrolling | The windows stayed tiled. Tile Together emitted no preview or placement for those drags. |
| Alt+Tab across workspaces into a tiled Herdr host | The selected pane received focus from a zoomed Herdr session and the host became visible. A separate window-switching check restored a parked cover to its original geometry through Alt+Tab. A pinned cover stayed in place. |
| Switch away from true fullscreen and back | The original window returned to its compositor fullscreen state. |
| Remove the Tile Together loader and reload | Hyprland unloaded the observer and restored stock Alt+Tab while Omarchy’s titlebars stayed loaded. |

## Repeat before release

1. In Floating mode, snap one app to the left and another to the lower-right. Drag a tall app onto the upper-right slot. Compare the preview with the outer frames after placement. Repeat with a bottom bar or asymmetric workspace gaps.
2. Try a free quarter and a free half with apps that report different minimum sizes. Verify that the picker offers only feasible placements, that occupied frames stay in place, and that an impossible placement stays within the usable display area. Check a fixed-size dialog inside a larger slot.
3. Exercise both seam keys on a stacked pair and a side-by-side pair. Check that the divider respects size constraints and that a window outside the adjusted pair does not move.
4. In Dwindle and Scrolling, drag tiled windows and use directional focus. Repeat with the optional snap keys loaded. In the disposable session, stop the overlay and confirm the regular Alt+Tab fallback still cycles desktop windows.
5. Switch between desktop windows and two panes in one real Herdr host with both Alt keys. Close a selected pane while the picker is open and verify that the terminal stays selectable. Test a single full-screen-sized floating cover, a partly overlapping float, and protected or multiple covers. Check which window is visible in addition to reading keyboard focus.
6. Test a fresh [install and uninstall](../README.md#install) in the disposable session. Confirm a clean `hyprctl configerrors` and verify the expected native observer and bindings after both operations.
7. Hold Alt+Tab and Alt+Shift+Tab with several windows available. Confirm that selection repeats at a readable pace and that focus changes exactly once when Alt is released, even if Tab stays held. Check that Esc cancels without switching, quick separate Tab presses advance immediately, and plain Tab reaches the focused app.
