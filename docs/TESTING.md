# Verification

The desktop checks use an isolated Wayland session with Omarchy 4.6, Hyprland 0.57.2, Quickshell, Foot and Herdr TUI 0.9.5. The session uses a 1920×1080 output with Omarchy’s 26-pixel top bar and 30-pixel titlebars. The test bus has service activation disabled.

## 0.5.6 work-area checks

- Place a wide window on the left and a second in the bottom-right quarter. Drop a third onto the top-right slot of the three-slot card in Snap Layouts. The left and bottom-right windows should keep their geometry, and Snap Assist should stay closed.
- Use a floating app with a minimum height greater than a quarter of the work area. Drop it in a lower corner and wait for the app’s size to settle. Its frame should remain visible inside the work area and the slot should remain unassigned. Then drop it onto a full-height half and confirm that the usual companion picker still works.
- Open the switcher and the layout bar. Check the shell log for missing font-size values and confirm that the overlays respect the top panel.

The 0.5.6 checks used a Wayland Electron test app with a 600-pixel minimum height. On 0.5.5, the client’s frame extended below the display after placement. With 0.5.6, the floating window was restored inside the work area and the same client fit into a full-height half.

## 0.5.5 regressions

- Snap a window to the left half. Drop a second window into the top-right with a third window loose. Snap Assist should offer only the loose window for the bottom-right. After choosing it, compare the first window’s position and size with its previous geometry.
- Close the window while its drag preview is visible, then release the mouse button. The preview should disappear without opening Snap Assist.
- Switch between a desktop window and two panes in one Herdr host. In the disposable session, stop Quickshell and verify that pressing and releasing Alt+Tab still cycles windows. The focus tests also cover a disappeared target, a rejected focus and an expired gesture.

## 0.5.3 foreground checks

- With one screen-sized floating window over a tile, 0.5.1 focused the Herdr pane while the floating window still covered it. The candidate exposed Herdr. Switching back restored the floating window to the same position and size.
- Herdr fullscreen covers the display by design. Switching away keeps the next app in its tile and brings back the native bar. Returning to Herdr restores its original fullscreen. Work-area maximization also survives the round trip.
- Selecting a pane in another Herdr tab changes the visible tab while the containing window stays maximized.
- The candidate was tested in the isolated Omarchy 4.6 Dwindle workspace with a 1920×1080 output and a 26-pixel bar. Physical multi-monitor and other layout handlers remain outside this check.

## 0.5.2 compatibility checks

- Use two real Herdr servers with matching pane IDs and different terminal IDs. Change the picker’s socket endpoint while Alt is held. 0.5.1 focused the pane on the wrong server. 0.5.2 left that pane alone and focused the intended window.
- Normal switching still focused the exact pane. Native titlebar drag and companion selection still respected the reserved top bar.
- A 160-step virtual-pointer drag produced 160 preview events in 0.5.1 and 13 in 0.5.2. Each version emitted one release event.

## 0.5.1 audit regressions

- Closing a pane during a held Alt+Tab gesture focuses its containing terminal on release.
- Clicking an exposed Herdr pane works while Snap Assist is open. The companion remains selectable.
- Stopping Quickshell allows Hyprland’s stock cycling to handle Alt+Tab after the response deadline.

## Passed

- A real Herdr session with two panes shared a single Alt+Tab picker with a second desktop window. Reverse Tab selected the second pane, a quick switch with right Alt returned to the first, and switching to the desktop app and back selected the expected pane. The same sequence passed after snapping the terminal and the other window.
- Alt+Esc during the switcher canceled it and left both panes open. Lua tests also exercised the pass-through behavior outside the switcher.
- An ordinary titlebar drag to the left edge showed a preview and offered the second window in Snap Assist. Clicking its card placed both windows within the work area. A titlebar drag to the top opened the Snap Layouts bar below the native panel and started companion selection when dropped on a layout slot.
- The candidate configuration had no separate Super+Alt+M arranger binding. Hyprland reported no configuration errors.
- The Node tests, the Lua input tests, Omarchy’s manifest validation and the native observer build passed.

To repeat the release checks, run the commands in the [README](../README.md#verification), then use a disposable Omarchy session to repeat the pane selection and titlebar drags. Keep the live desktop out of the test session.
