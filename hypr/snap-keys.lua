-- Windows-style Super + Arrow snapping and shared-seam split-ratio resizing.
local function action(name)
  return hl.dsp.event("community.tile-together:" .. name)
end

o.rebind("SUPER + LEFT", "Tile Together: snap left", action("arrow:left"))
o.rebind("SUPER + RIGHT", "Tile Together: snap right", action("arrow:right"))
o.rebind("SUPER + UP", "Tile Together: maximize or snap top quarter", action("arrow:up"))
o.rebind("SUPER + DOWN", "Tile Together: restore or snap bottom quarter", action("arrow:down"))

o.bind("SUPER + code:34", "Tile Together: shrink left split", action("ratio:shrink"))
o.bind("SUPER + code:35", "Tile Together: grow left split", action("ratio:grow"))
