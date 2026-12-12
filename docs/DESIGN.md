# Tile Together design

The picker uses Hyprland’s window identity and focus history. When one known Omarchy Herdr host is open, it requests a pane list and expands that host into cards. Before requesting pane focus, it reads the current pane identity and compares the terminal ID with the one shown in the picker. If the pane disappeared or the endpoint now identifies an unrelated pane, the picker focuses the containing window. Herdr 0.9.5 serves one API request per connection, so the identity check and focus request are separate calls.

The native observer reads Hyprland’s active move target and publishes position events at most every 16 milliseconds and always publishes the exact release. It neither intercepts pointer events nor assigns geometry. Quickshell resolves those events against the destination monitor’s reserved area and maps it to a visible zone. Companion selection and window changes use the existing validated placement code.

The picker leaves keyboard focus with the app during Alt+Tab. Hyprland consumes Alt+Esc only during the keyboard switch gesture. The gesture keeps a stock-cycling fallback until Hyprland confirms the target has focus. Snap Assist opens on drop and stays within the chosen companion zone. For corner drags, the compositor checks occupied slots before suggesting a companion and checks again before moving it.
