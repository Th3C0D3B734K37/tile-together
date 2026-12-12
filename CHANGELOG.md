# Changelog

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
