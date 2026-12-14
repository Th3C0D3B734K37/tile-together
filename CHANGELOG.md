# Changelog

## 0.5.9

- Hold Alt+Tab or Alt+Shift+Tab to move through the picker at a steady pace. Release Alt to choose the highlighted entry.
- Reload Hyprland to apply the updated bindings. The 0.5.8 native observer is still used.

## 0.5.8

- Drag the shared divider of an active Floating snap pair. Both frames resize together at release, within their size limits.
- Hide the grip when its gap is blocked or the underlying layout changes. Rebuild the native observer to pick up ordinary window resize events.
- Keep the picker geometry defined while transitioning between Snap Assist and Alt+Tab.

## 0.5.7

- In Floating mode, adjust a stacked or side-by-side split around the windows’ size limits. Keep occupied windows outside that pair in place. Snap Assist can offer a free half when a companion cannot fit a quarter.
- Preview the affected outer frames using Hyprland’s reserved areas, effective workspace gaps, window borders, and titlebar extents. Rebuild the native observer for these measurements.
- Resize a stacked pair with the optional `Super + [` and `Super + ]` bindings. Let Hyprland handle tiled drags in Dwindle and Scrolling, and delegate tiled arrow focus when the optional arrow bindings are loaded.
- Reveal a selected tile hidden by a single screen-sized float, including across workspaces. Preserve protected windows and keep stock cycling available when activation cannot complete.
- Show the Herdr pane identifier once on each card so the title has more room. Small labels follow Omarchy’s font scale and fall back to the standard body size.
- Document installation, updates, and removal of both the shell overlay and the Hyprland loaders.

## 0.5.6

- Check which slots are occupied when dropping on a Snap Layouts card or a screen edge. Keep the existing snapped windows in place and skip Snap Assist when the layout has no free companion slot.
- Verify floating window geometry after Hyprland applies client size limits. If a window outgrows its slot, restore its floating geometry within the usable work area on the same display.
- Use Omarchy’s supported small-text style for the layout picker and window labels. Clarify setup and work-area testing in the documentation.

## 0.5.5

- Keep already snapped windows in place during corner Snap Assist. Offer the other quarter in the same column when the usual companion slot is occupied, and dismiss the preview when the dragged window closes.
- Keep stock Alt+Tab cycling available when a window disappears or Hyprland cannot focus it. Return a failed restore to Omarchy’s minimized workspace.
- Remove unused JavaScript arrow rules and redundant snap state. The keyboard and mouse controls keep their existing bindings.

## 0.5.4

- Added a 4px rounding tolerance to `work_area` validation in `SnapLayout.js` for fractional display scaling.
- Preserved the `left-two-right` (`50 / 25+25`) Snap Layouts bar companion slot (`top-right`).
- Polished `SnapLayoutsBar.qml` (active zone + split percentage label, animated borders), `SnapPreview.qml` (smooth geometry glide), and `OverviewPanel.qml` (Snap Assist target zone header and Herdr pane badges).
- Added standalone `hypr/seam-keys.lua` (`Super + [` / `Super + ]`) for split-seam resizing without overriding stock arrow keys, lowered `HerdrBridge.qml` list timeout to 80ms, and trimmed unused `i18n/en.json` keys.

## 0.5.3 candidate

- Keep native fullscreen with its original window when switching and restore it on return.
- Show a selected tile hidden by the previously focused screen-sized float and restore the float through standard minimized-window handling.
- Put the pane identity first on every Herdr card so long terminal titles leave the panes distinguishable.

## 0.5.2 candidate

- Use the narrower Herdr pane list and check the selected terminal identity before requesting focus.
- Limit drag preview events while preserving the exact release point.

## 0.5.1

- Let stock Hyprland window cycling take over if the picker does not handle Alt+Tab.
- Focus the terminal if a selected Herdr pane closes before activation.
- Pass pointer input through Snap Assist outside the companion zone.

## 0.5.0 preview

- Put Herdr panes and desktop windows in one Alt+Tab picker and focus panes through Herdr’s local socket.
- Start Snap Assist directly from a native titlebar drag and remove the separate arranger shortcut.
- Reserve Alt+Esc for an active Alt+Tab gesture so Herdr keeps its pane-close shortcut while the picker is idle.

## 0.4.1

- Validate monitor reservations and verify snapped geometry against the work area after Hyprland applies the placement.
- Reserve room for a possible Omarchy titlebar on Chromium windows when Hyprland does not report client-side decorations.
- Use Hyprland’s reserved space for the snap layouts bar and allow the desktop bar’s exclusive zone to affect plugin overlays.
- Resolve top-edge snaps using the cursor position at release and limit seam controls to left-right pairs.
- Switch windows from an open overview or companion picker when Alt is released. Wait for the overlay to close before handing focus back.
- Reject changes to stale snap groups and preserve the current window layout when placement fails.
- Let `Alt + Esc` cancel the optional switcher without consuming the shortcut.
- Document input integrations as opt-in and how to restore Omarchy’s directional focus bindings after loading keyboard snapping.

## 0.4.0

- Added support for rule-applied `omarchy-titlebar*` tags in snap geometry.
- Added reserved monitor space to snap geometry and overlay placement.
- Changed the `Alt + Tab` preview to leave keyboard focus with the current window, accept either `Alt` release and skip floating z-order actions for tiled windows.
- Added half and quarter zones, work-area maximize, top-edge layout presets, optional keyboard snapping and paired split resizing.

## 0.3.0

- Condensed window selection to cards and context-specific actions.
- Replaced the separate free-workspace pairing workflow with one placement path on the current workspace.
- Added contextual undo for the last floating snap within the same workspace and output.
- Split input integration into independent opt-in fragments for the overview, edge snapping, and Alt-Tab previews.

## 0.2.0

- Added left and right edge previews to Omarchy’s `Super` drag gesture and a companion picker on the current workspace.
- Fixed clicks on exposed windows when switching away from a maximized window and restored maximization when returning to it.
- Added minimize and restore handling for snapped pairs.

## 0.1.0

- Added a themed window switcher, minimized-window restore, and a two-window split.
