# Contributing

## Run the checks

From the repository root, run the unit tests using Node.js 22 or newer and Lua 5.4.

```sh
node --test tests/*.test.cjs
lua tests/input-bindings.test.lua
```

Run `omarchy plugin validate .` on an Omarchy system. For input, focus, and window-placement changes, also follow the [desktop verification checklist](docs/TESTING.md) in a nested Wayland session with test windows.

## Report a bug

Include the Tile Together, Omarchy, and Hyprland versions, the workspace mode, and any optional bindings you loaded. For geometry problems, include your display size, scale, bar location, the chosen snap slot, the app that failed to fit, and any occupied slots or maximized windows. Include the shortest steps to reproduce the issue. Use test windows in screenshots and remove personal window titles from logs.

## Submit a change

Keep window placement in `SnapLayout.js` so the overview and edge gesture use the same rules. Add a focused regression test when changing layout, input, or restoration. New UI copy belongs in `i18n/` and should be limited to actions or state the interface needs to communicate. Contributions are distributed under the [MIT license](LICENSE).
