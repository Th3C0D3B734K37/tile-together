# Tile Together

Tile Together brings desktop windows and Herdr panes into one Alt+Tab picker and adds drag-to-snap to Omarchy. Drag a titlebar to an edge, a corner, or a layout at the top of the display.

The tested target is Omarchy 4.6 with Hyprland 0.57.2 and Herdr TUI 0.9.5.

## Usage

- Hold either Alt and use Tab or Shift+Tab to cycle. Release Alt or click a card to select it.
- Alt+Esc cancels an active switch. Outside the picker, the focused application handles that shortcut. Stock cycling takes over if the picker cannot complete activation.
- Herdr panes from the standard Omarchy Herdr launcher appear as individual cards. Selecting one focuses it through Herdr’s local API and raises the terminal window. Snap Assist lists the terminal window because Hyprland places the entire terminal on the desktop.
- After dropping a window, choose a companion for the free slot or press Esc to keep the first placement. Snap Assist preserves existing snapped windows and stays closed when every companion slot is occupied.
- Drag snapping respects the bar, gaps, and titlebars. If an app needs a larger slot, its floating window returns to a visible position in the work area.

## Install

For a fresh install, register the overlay with Omarchy and build the native drag observer. The build needs a C++23 compiler, `pkg-config`, and headers for the running Hyprland version.

```sh
omarchy plugin add https://github.com/Th3C0D3B734K37/tile-together.git --enable
make -C "$HOME/.config/omarchy/plugins/community.tile-together/native"
```

Add this to your user Hyprland bindings after Omarchy’s stock bindings, then run `hyprctl reload` and `hyprctl configerrors`.

```lua
do
  local plugin = os.getenv("HOME") .. "/.config/omarchy/plugins/community.tile-together/"
  hl.plugin.load(plugin .. "native/tile-together-drag.so")
  dofile(plugin .. "hypr/alt-tab.lua")
end
```

For optional keyboard controls, load `hypr/seam-keys.lua` for `Super + [` and `Super + ]` seam resizing, or load `hypr/snap-keys.lua` for seam resizing and `Super + Arrow` snapping. Choose one file.

For a Git-managed installation, update with `omarchy plugin update community.tile-together`. For a manual installation, update the plugin files from the same revision and keep the compiled observer. After updating from 0.5.5 to 0.5.6, run `omarchy restart shell` to reload the QML in a fresh shell process. This update uses the same Alt+Tab bindings and observer binary. If you update Hyprland or replace the observer, rebuild it against matching headers and restart Hyprland to load the new binary. When upgrading from 0.4, remove the older `keybindings.lua` and `edge-snap.lua` loader entries.

The overlay resolves the default Herdr socket at `${XDG_CONFIG_HOME:-$HOME/.config}/herdr/herdr.sock`. `TILE_TOGETHER_HERDR_SOCKET` can select a different local socket for a single configured host. With the host missing, more than one possible host, or an unavailable or unsupported socket, the picker uses ordinary window cards.

## Foreground switching

Selecting another app temporarily lifts a native fullscreen layer. Choosing its original owner again restores the fullscreen state. Herdr’s internal pane zoom stays independent of desktop window geometry.

If the previously focused floating window almost completely covers a selected tile, the picker temporarily minimizes the floating window through Omarchy’s normal mechanism. It returns through Alt+Tab or the dock. This is limited to screen-sized covering windows. Ordinary floating dialogs and tracked snap pairs follow their existing rules.

## Preview scope

Snap Assist fills a second window. Plain titlebar drag covers native Hyprland move operations. Multi-window snap-group cards, full three- or four-window fill sequences, and mouse resizing across a shared divider are outside this preview.

## Verification

```sh
node --test tests/*.test.cjs
lua tests/input-bindings.test.lua
omarchy plugin validate .
make -C native
```

[Design](docs/DESIGN.md) · [Verification](docs/TESTING.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
