# Tile Together design

The picker uses Hyprland’s window identity and focus history. When one known Omarchy Herdr host is open, it requests a pane list and expands that host into cards. Before requesting pane focus, it reads the current pane identity and compares the terminal ID with the one shown in the picker. If the pane disappeared or the endpoint now identifies an unrelated pane, the picker focuses the containing window. Herdr 0.9.5 serves one API request per connection, so the identity check and focus request are separate calls.

The native observer reads Hyprland’s active move target. It publishes motion at most every 16 milliseconds and reports the exact release point. Quickshell maps that point to an edge, corner, or slot in a layout card. Placement uses the monitor’s logical work area, compositor gaps and borders, and the window’s titlebar height.

Edge drops and layout cards share the same occupancy check. The compositor uses live geometry to recognize occupied slots and checks placement again before moving a companion. For floating snaps it waits briefly for client size limits to take effect before recording a successful snap. A client that grows beyond the requested slot returns to a visible position within the work area.

The picker leaves keyboard focus with the app during Alt+Tab. Hyprland consumes Alt+Esc only during the keyboard switch gesture. The gesture keeps a stock-cycling fallback until Hyprland confirms the target has focus.
