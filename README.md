# Tile Together

Tile Together adds drag-to-snap to Omarchy and puts desktop windows and Herdr panes in one Alt+Tab picker. Tested with Omarchy 4.6, Hyprland 0.57.2, and Herdr TUI 0.9.5.

## Use

- Hold either Alt and use Tab or Shift+Tab to cycle. Release Alt or click a card to select it. Alt+Esc cancels the picker while it is active.
- In Floating mode, drag a titlebar to an edge, a corner, or a slot in the layout bar at the top. The preview shows the affected outer frames. If a dropped window needs more room, Tile Together can move the shared divider with a snapped neighbor in the same column or in the opposite half. An occupied third window keeps its place.
- Choose a companion from Snap Assist when a slot is available, or press Esc to keep the placement. The picker offers windows that fit. A free half can be offered when a quarter is too small. A fixed-size window uses the size it supports within its slot.
- In Floating mode, drag the short line between an active snapped pair. The line previews the new divider and both windows resize on release. The handle needs an unobstructed gap. The optional bracket keys also work without a visible handle.
- Dwindle and Scrolling keep their native tiled drags and directional focus. Adaptive split sizing applies to Floating mode.

The picker focuses a selected Herdr pane through Herdr’s local API and brings its terminal into view. Snap Assist works with the whole terminal window. The default API socket is `${XDG_CONFIG_HOME:-$HOME/.config}/herdr/herdr.sock`. Set `TILE_TOGETHER_HERDR_SOCKET` for a different local socket. The picker shows a window card when it cannot identify a single supported Herdr host and endpoint.

A native fullscreen window can be suspended during switching and restored on return. A single screen-sized float that almost entirely covers the selection can be minimized through Omarchy and restored through the picker or dock. Protected windows and ambiguous cases stay in place, with native cycling available as a fallback.

## Install

The native observer needs Make, a C++23 compiler, `pkg-config`, and Hyprland headers matching the running compositor. Use `hyprctl version` and `pkg-config --modversion hyprland` to check the installed versions.

```sh
omarchy plugin add https://github.com/Th3C0D3B734K37/tile-together.git --enable
make -C "$HOME/.config/omarchy/plugins/community.tile-together/native"
```

Add this block to `~/.config/hypr/bindings.lua` after Omarchy’s stock bindings are loaded.

```lua
do
  local plugin = os.getenv("HOME") .. "/.config/omarchy/plugins/community.tile-together/"
  hl.plugin.load(plugin .. "native/tile-together-drag.so")
  dofile(plugin .. "hypr/alt-tab.lua")
end
```

For optional `Super + [` and `Super + ]` controls, load `hypr/seam-keys.lua` inside the same block. The keys shrink and grow the focused window in a stacked pair, or move the divider of a side-by-side pair. To also opt in to arrow snapping for floating windows, load `hypr/snap-keys.lua` in place of `hypr/seam-keys.lua`. The optional arrow file delegates directional focus to Hyprland when a tiled window is active.

```sh
hyprctl reload
hyprctl configerrors
```

## Update

For a Git-managed install, update the overlay and rebuild the observer when moving to 0.5.8. Rebuild again when Hyprland or the observer changes, using headers that match the compositor.

```sh
omarchy plugin update community.tile-together
make -B -C "$HOME/.config/omarchy/plugins/community.tile-together/native"
```

Save your work and log out and back in to load the rebuilt observer. For a QML-only update, `omarchy restart shell` reloads the overlay. For a manual install, copy the files from one revision and build its observer. If upgrading from 0.4, remove the old `keybindings.lua` and `edge-snap.lua` entries from your Hyprland bindings.

## Uninstall

1. Remove the Tile Together loader block and any optional Tile Together binding imports from `~/.config/hypr/bindings.lua` or the user configuration file where you added them.
2. Run `hyprctl reload`, `hyprctl configerrors`, and `hyprctl plugin list`. Confirm the bindings work as expected and `tile-together-drag` is absent. If it is still loaded, log out and back in before removing its files.
3. Remove the shell plugin with `omarchy plugin remove community.tile-together`. Omarchy prompts before removing a Git checkout.

## Verification

```sh
node --test tests/*.test.cjs
lua tests/input-bindings.test.lua
omarchy plugin validate .
make -C native
```

[Design](docs/DESIGN.md) · [Verification](docs/TESTING.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
