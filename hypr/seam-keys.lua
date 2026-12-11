-- Non-intrusive split-seam resizing for active snapped pairs (Super + [ / ]).
local function action(name)
  return hl.dsp.event("community.tile-together:" .. name)
end

o.bind("SUPER + code:34", "Tile Together: shrink left split", action("ratio:shrink"))
o.bind("SUPER + code:35", "Tile Together: grow left split", action("ratio:grow"))
