# Tile Together

Tile Together brings **one Alt+Tab picker for desktop windows and Herdr panes** and **drag-to-snap for floating windows** to Omarchy. Snap windows beneath the desktop bar, give a larger app more room, and move a shared divider with the mouse.

[Workspace modes](#workspace-modes) · [Requirements](#requirements) · [Install](#install) · [Use it](#use-it) · [Troubleshooting](#troubleshooting) · [Uninstall](#uninstall)

## Why it exists

Tile Together started with three everyday needs on Omarchy. Bring back a minimized window without searching the dock, switch from a browser to an exact Herdr pane, and arrange a few apps by dragging them into place. The mouse gestures are inspired by Windows Snap. On Omarchy they follow the compositor's usable area, including the space reserved for the bar and the gaps and borders around windows.

![Alt+Tab picker showing regular desktop windows and individual Herdr panes](docs/images/alt-tab.png)

## Workspace modes

| Feature | Floating workspace | Dwindle (tiling) | Scrolling |
| --- | --- | --- | --- |
| Alt+Tab for windows, minimized apps, and supported Herdr panes | Tile Together | Tile Together | Tile Together |
| Drag an already-floating window to an edge or corner | Tile Together | Basic snapping for individually floated windows | Basic snapping for individually floated windows |
| Adjust a snap around app size limits by resizing its snapped neighbor | Tile Together | Hyprland owns tiled placement | Hyprland owns scrolling placement |
| Mouse drag a shared divider | Supported floating snap pairs | Use Hyprland's native tiled resize | Use Hyprland's native column resize |

For the full snap workflow, select **Floating** in Omarchy's workspace layout menu. The command-line equivalents below report the current workspace mode and set that workspace to Floating.

```sh
omarchy hyprland workspace layout current
omarchy hyprland workspace layout toggle floating
```

## Requirements

| Component | Requirement |
| --- | --- |
| Desktop | Omarchy with its Quickshell desktop shell and Lua-based Hyprland configuration. Tested on **Omarchy 4.6.1 and Hyprland 0.57.2**. |
| Native drag observer | Make, a C++23 compiler, `pkg-config`, Lua headers, and Hyprland development headers that match the running compositor. |
| Herdr integration | Optional. Tested with **Herdr TUI 0.9.5** and a single window from the standard Omarchy Herdr launcher connected to a local API socket. |
| Development tests | Node.js and Lua. GitHub Actions runs the suite on Node.js 24 and Lua 5.4. |

Tile Together uses Omarchy's shell components and Hyprland bindings. Other Hyprland setups, other desktop environments, and other operating systems are outside the tested scope.

```sh
omarchy version
hyprctl version
pkg-config --modversion hyprland
```

## Install

1. Add the shell plugin and build the native observer.

   ```sh
   omarchy plugin add https://github.com/Th3C0D3B734K37/tile-together.git --enable
   make -C "$HOME/.config/omarchy/plugins/community.tile-together/native"
   ```

2. Back up your `~/.config/hypr/bindings.lua`. Add this block to that file after Omarchy's stock bindings are loaded. Tile Together takes over Alt+Tab and Alt+Shift+Tab and keeps Hyprland's stock cycling available as a fallback.

   ```lua
   do
     local plugin = os.getenv("HOME") .. "/.config/omarchy/plugins/community.tile-together/"
     hl.plugin.load(plugin .. "native/tile-together-drag.so")
     dofile(plugin .. "hypr/alt-tab.lua")
   end
   ```

3. Reload Hyprland, check for configuration errors, and confirm `tile-together-drag` appears in the plugin list. Try Alt+Tab with two app windows open. In a Floating workspace, drag a titlebar to an edge and look for the snap outline.

   ```sh
   hyprctl reload
   hyprctl configerrors
   hyprctl plugin list
   ```

**Optional keyboard controls.** Add `dofile(plugin .. "hypr/seam-keys.lua")` inside the same block for **Super + [** and **Super + ]**. They shrink or grow the focused window in a stacked pair, or resize the left side of a side-by-side pair. Use `hypr/snap-keys.lua` in its place if you also want **Super + Arrow** snapping for floating windows. That file keeps native directional focus for tiled windows.

## Use it

### Switch or restore a window

- Hold either **Alt**, then tap or hold **Tab** to cycle through windows across workspaces. Add **Shift** to go backward. Release Alt or click a card to activate it. **Alt+Esc** cancels an open picker. Scratchpads and other special workspaces stay outside the picker, apart from Omarchy's minimized windows.
- Select a window marked **Minimized** to bring it back from Omarchy's dock.
- Choose a Herdr pane card to focus that pane and bring its terminal into view. The default socket is `${XDG_CONFIG_HOME:-$HOME/.config}/herdr/herdr.sock`. Set `TILE_TOGETHER_HERDR_SOCKET` in the environment of the Omarchy shell for a different local endpoint. With multiple candidate Herdr hosts or an unavailable API, the picker offers the terminal window as a regular card.

### Snap windows and resize a split

1. On a **Floating** workspace, drag a titlebar to a screen edge, a corner, or a slot in the **Snap Layouts** bar at the top of the display. The outline shows the proposed outer frame below the reserved bar area.
2. If **Snap Assist** opens, pick a companion or press **Esc** to keep the first placement. It offers windows that fit, including a larger free half when a quarter is too small. You can keep adding windows one at a time.
3. To resize a floating snapped pair, focus either member and drag the short grip in the gap. The line previews the divider position. Releasing the mouse applies the resize to the two windows. The optional bracket keys also work on supported pairs when the grip is hidden.

![Two snap preview outlines in the right column beside an unchanged window on the left](docs/images/snap-preview.png)

*A taller app gets more room in the upper-right corner. The lower-right window gives up space and the left column stays in place.*

![A horizontal guide below the current split during a shared-divider drag](docs/images/shared-divider.png)

*The short guide shows where the split will move when the pointer is released.*

### Placement and focus limits

- Desktop snapping is for ordinary standalone windows. Pinned, grouped, and true fullscreen windows are skipped. Close an open special workspace before snapping from the regular workspace.
- The grip appears on an active snapped pair with a clear gap. A covering window, a manually rearranged pair, or a workspace without a usable gap can hide it.
- Placement uses the window size limits reported to Hyprland. A fixed-size window can leave space in its slot. If no feasible size fits, Tile Together preserves or restores visible geometry. A terminal program's own row and column requirements are only available to the desktop when the terminal exposes them.
- Snap Assist places one companion at a time and treats a Herdr terminal as one desktop window. Pane splitting and resizing inside that terminal belong to Herdr.
- On a supported fullscreen switch, Tile Together can suspend the compositor's fullscreen state and restore it on return. A single nearly fullscreen floating cover can be parked in Omarchy's dock so the selected tile becomes visible. Pinned or otherwise protected windows and ambiguous covers stay in place, with stock cycling available when activation cannot complete.

## Update

For a Git-managed install, run `omarchy plugin update community.tile-together`. After the 0.5.9 keyboard update, run `hyprctl reload` and `hyprctl configerrors`. The native observer used by 0.5.8 works with this update.

If the observer source or Hyprland changes, rebuild with `make -B -C "$HOME/.config/omarchy/plugins/community.tile-together/native"` using headers that match the compositor. Save your work and log out and back in to load the rebuilt observer, then run `hyprctl plugin list`. For a manual install, update the files from the same source revision. If your bindings reference a versioned observer filename, point the loader to the artifact you built. If upgrading from 0.4, remove the old `keybindings.lua` and `edge-snap.lua` includes. A QML-only change can usually be applied with `omarchy shell shell reloadPlugins`.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Dragging a tiled window follows Hyprland's layout | Check `omarchy hyprland workspace layout current`. Dwindle and Scrolling use native tiled drags. Switch the current workspace to Floating for adaptive snapping. |
| Floating window drags show no preview | Check `hyprctl configerrors` and `hyprctl plugin list`. Verify the loader path and the compositor/header versions, rebuild if they differ, and load the rebuilt binary after logging in again. |
| Alt+Tab uses stock cycling | Check that the shell plugin is enabled with `omarchy plugin list`, that the shell responds to `omarchy shell shell ping`, and that the binding fragment loads after stock bindings. |
| The picker has a Herdr window card with no individual panes | Check that one standard Omarchy Herdr host is open and the shell can reach the configured socket. |
| The mouse divider is missing | Focus one of the snapped windows, check the workspace mode, and make sure the gap is clear. Snap the windows again if either was manually moved or resized. |

For a useful bug report, include your Omarchy and Hyprland versions, the workspace mode, the exact gesture, relevant `hyprctl configerrors` or shell log lines, and whether the window was floating, tiled, or fullscreen. The [verification guide](docs/TESTING.md) describes how to reproduce and check the layout independently.

## Uninstall

1. Remove the Tile Together loader block and any optional Tile Together binding imports from the user configuration file where you added them.
2. Run `hyprctl reload`, `hyprctl configerrors`, and `hyprctl plugin list`. Confirm that stock Alt+Tab returns and `tile-together-drag` is absent. If the plugin is still loaded, log out and back in before removing the files.
3. Run `omarchy plugin remove community.tile-together`. Review the prompt. Omarchy deletes a Git-managed checkout or moves a manually installed directory to a backup.

## Verification

Run from the repository root.

```sh
node --test tests/*.test.cjs
lua tests/input-bindings.test.lua
omarchy plugin validate .
make -C native
```

[Design](docs/DESIGN.md) · [Verification guide](docs/TESTING.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
