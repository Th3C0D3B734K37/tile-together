# Tile Together design

## Work area and frame geometry

The monitor’s mode and scale give its full logical size. Hyprland reports space reserved on each edge, so a 1920×1080 output with a 26 px top bar has a 1920×1054 usable area starting at y = 26. Workspace gaps then constrain the layout inside that area. The native observer reads effective gaps, window size limits, borders, and reserved titlebar extents. Placement uses content dimensions for the resize request and outer frame dimensions for preview and bounds checks.

## Snapping and resizing

The native observer follows Hyprland’s active drag, limits preview events to one per 16 ms, and reports the exact release position. The overlay maps the pointer to a slot and asks the compositor for a preview. Preview and placement use the same geometry calculation. Placement recalculates from current metadata at release and checks the resulting frame after the client applies its limits.

Omarchy marks Floating workspaces on their windows while Hyprland retains the workspace’s underlying tiled layout. Tile Together uses that workspace marker for adaptive sizing. The planner checks how far a divider can move while keeping both frames within their size limits. It can adjust same-column corner pairs and two side-by-side windows. It preserves occupied frames outside the affected pair, checks for a compatible free slot, and can offer a free half when no companion fits a quarter. A failed placement restores the affected window geometry. Stored window identities and geometry let later resize, restore, and undo operations reject stale placements.

Tiled drags belong to Hyprland in Dwindle and Scrolling. The drag overlay accepts eligible windows that already float. The optional seam bindings change only an active supported pair. The optional arrow bindings dispatch native directional focus for tiled windows.

The mouse divider is available for a current snapped pair in a Floating workspace. Its input region is the short strip inside the physical gap. The compositor checks that the strip is free of other windows and supplies the permitted travel range. While the pointer is held, the shell moves the guide line locally. On release, the compositor checks the pair, its existing divider position, and the live constraints before resizing both frames. Native window moves and resizes hide the handle while they are in progress.

## Switching

The picker leaves keyboard focus with the current app while Alt is held. Hyprland consumes Alt+Esc during an active gesture. A stock-cycling timeout stays armed until the plugin completes activation.

With one supported Omarchy Herdr host, the picker makes a card for each pane. Before focusing a pane, it checks that the pane still has the terminal ID the picker showed. Herdr 0.9.5 serves one API request per connection, so the identity check and focus request use separate connections. If the pane disappears or the endpoint changes, the picker focuses the terminal window.

Native fullscreen is stored with its original window and restored on return when supported. Floating selections can be raised within their compositor layer. For a single nearly complete screen-sized cover, Tile Together uses Omarchy’s minimized workspace and return tag. Protected or ambiguous cases keep native fallback available. Failed focus transitions undo changes made during activation.
