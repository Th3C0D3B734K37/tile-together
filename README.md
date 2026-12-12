# Tile Together

Tile Together adds one Alt+Tab picker for desktop windows and Herdr panes, plus drag-to-snap for Omarchy. Drag a window by its titlebar to a side or corner, or drag toward the top for layout previews. Choose a window to fill the companion slot.

The tested target is Omarchy 4.6 with Hyprland 0.57.2 and Herdr TUI 0.9.5.

## Usage

- Hold either Alt and use Tab or Shift+Tab to cycle. Release Alt or click a card to select it.
- Alt+Esc cancels an active switch. Outside the picker, the focused application handles that shortcut. Stock cycling takes over if the picker cannot complete activation.
- Herdr panes from the standard Omarchy Herdr launcher appear as individual cards. Selecting one focuses it through Herdr’s local API and raises the terminal window. Snap Assist lists the terminal window because Hyprland places the entire terminal on the desktop.
- Drag a titlebar to an edge or corner, or to a layout card at the top. After dropping, click a companion or choose **Skip**. For corner drags, Snap Assist leaves existing snapped windows in place and offers a free quarter when one is available.

## Components

The Quickshell overlay uses `hypr/alt-tab.lua` for the switcher, optional `hypr/seam-keys.lua` (`Super + [` / `]`) for split-seam resizing, and optional `hypr/snap-keys.lua` for full keyboard snap controls. A small native observer publishes Hyprland's real drag motion and release. It requires headers matching the running compositor and refuses to load when its build hash differs.

Build the observer from the source directory with a C++23 compiler and the target Hyprland headers.

```sh
make -C native
```

A manual deployment consists of registering the QML plugin in Omarchy, loading the compiled observer with `hl.plugin.load("/absolute/path/to/tile-together-drag.so")` from the user Hyprland config, and loading `hypr/alt-tab.lua` after the stock bindings. Upgrade the overlay and its Alt+Tab bindings together. When upgrading from 0.4, remove the older `keybindings.lua` and `edge-snap.lua` loader entries. A Hyprland restart after upgrading a native plugin ensures the new binary is used. Load only one optional keyboard file. `seam-keys.lua` keeps stock arrow keys and `snap-keys.lua` includes both seam resizing and keyboard snapping.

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
