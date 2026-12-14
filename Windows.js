const SNAP_LAYOUTS = [
  {
    id: "split-even",
    slots: [
      { zone: "left", ratio: 0.5, x: 0, y: 0, w: 0.5, h: 1 },
      { zone: "right", ratio: 0.5, x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: "split-wide",
    slots: [
      { zone: "left", ratio: 0.65, x: 0, y: 0, w: 0.65, h: 1 },
      { zone: "right", ratio: 0.65, x: 0.65, y: 0, w: 0.35, h: 1 },
    ],
  },
  {
    id: "left-two-right",
    slots: [
      { zone: "left", ratio: 0.5, x: 0, y: 0, w: 0.5, h: 1, companionZone: "top-right" },
      { zone: "top-right", ratio: 0.5, x: 0.5, y: 0, w: 0.5, h: 0.5, companionZone: "left" },
      { zone: "bottom-right", ratio: 0.5, x: 0.5, y: 0.5, w: 0.5, h: 0.5, companionZone: "left" },
    ],
  },
  {
    id: "quarters",
    slots: [
      { zone: "top-left", ratio: 0.5, x: 0, y: 0, w: 0.5, h: 0.5 },
      { zone: "top-right", ratio: 0.5, x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { zone: "bottom-left", ratio: 0.5, x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { zone: "bottom-right", ratio: 0.5, x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
]

function addressOf(value) {
  const address = String(value || "").toLowerCase()
  if (!/^(0x)?[0-9a-f]{1,16}$/.test(address)) return ""
  return address.startsWith("0x") ? address : "0x" + address
}

function minimizedWorkspace(workspace) {
  return workspace === "special:minimized"
}

function includeWindow(workspace) {
  return workspace && (!workspace.startsWith("special:") || minimizedWorkspace(workspace))
}

function herdrPanes(window, catalog) {
  if (catalog?.type !== "pane_list" || !Array.isArray(catalog.panes)) return []
  const seen = new Set()
  const panes = []
  for (const entry of catalog.panes.slice(0, 128)) {
    const pane = entry?.pane_id
    if (typeof pane !== "string" || !/^w[0-9]{1,10}:p[0-9]{1,10}$/.test(pane) || seen.has(pane)) continue
    seen.add(pane)
    const title = String(entry.terminal_title_stripped || window.title).slice(0, 160)
      .replace(/[\x00-\x1f\x7f]/g, "")
    const terminal = typeof entry.terminal_id === "string" && /^term_[A-Za-z0-9_-]{1,120}$/.test(entry.terminal_id)
      ? entry.terminal_id : ""
    if (!terminal) continue
    panes.push(Object.assign({}, window, { key: window.address + ":" + pane, pane, terminal,
      paneFocused: entry.focused === true, title, capture: null }))
  }
  return panes
}

function isSamePane(entry, pane, terminal) {
  return !!terminal && entry?.pane_id === pane && entry.terminal_id === terminal
}

function originalWorkspace(tags) {
  for (const tag of tags || []) {
    const match = /^omarchy-minimized-from-([1-9][0-9]{0,8})$/.exec(tag)
    if (match) return Number(match[1])
  }
  return 0
}

function sortWindows(rows, recent) {
  const order = new Map(recent.map((address, index) => [address, index]))
  return rows.slice().sort((a, b) => {
    return (order.get(a.address) ?? Infinity) - (order.get(b.address) ?? Infinity)
      || a.focusHistory - b.focusHistory
      || a.address.localeCompare(b.address)
  })
}

function cycle(index, delta, count) {
  return count > 0 ? ((index + delta) % count + count) % count : -1
}

function clampSplitRatio(ratio) {
  const numeric = Number(ratio)
  if (!Number.isFinite(numeric)) return 0.5
  return Math.round(Math.max(0.25, Math.min(0.75, numeric)) * 100) / 100
}

function companionZoneFor(zone) {
  switch (zone) {
  case "left": return "right"
  case "right": return "left"
  case "top": return "bottom"
  case "bottom": return "top"
  case "top-left": return "top-right"
  case "top-right": return "top-left"
  case "bottom-left": return "bottom-right"
  case "bottom-right": return "bottom-left"
  default: return ""
  }
}

function snapCompanionZones(zone, layoutId) {
  const layout = SNAP_LAYOUTS.find(entry => entry.id === layoutId)
  const selected = layout?.slots.find(slot => slot.zone === zone)
  const preferred = selected?.companionZone || companionZoneFor(zone)
  if (selected) {
    const others = layout.slots.map(slot => slot.zone).filter(slot => slot !== zone && slot !== preferred)
    return preferred ? [preferred, ...others] : others
  }
  if (!preferred) return []
  const corner = /^(top|bottom)-(left|right)$/.exec(zone)
  if (!corner) return [preferred]
  const sibling = (corner[1] === "top" ? "bottom-" : "top-") + corner[2]
  return [preferred, sibling, companionZoneFor(corner[2])]
}

function isLeftSide(zone) {
  return zone === "left" || zone === "top-left" || zone === "bottom-left"
}

function isRightSide(zone) {
  return zone === "right" || zone === "top-right" || zone === "bottom-right"
}

function stackedCompanionZone(zone) {
  const match = /^(top|bottom)(-left|-right)?$/.exec(zone || "")
  return match ? (match[1] === "top" ? "bottom" : "top") + (match[2] || "") : ""
}

function zoneFraction(zone, ratio) {
  const split = clampSplitRatio(ratio)
  switch (zone) {
  case "left": return { fx: 0, fy: 0, fw: split, fh: 1 }
  case "right": return { fx: split, fy: 0, fw: 1 - split, fh: 1 }
  case "top": return { fx: 0, fy: 0, fw: 1, fh: 0.5 }
  case "bottom": return { fx: 0, fy: 0.5, fw: 1, fh: 0.5 }
  case "maximize": return { fx: 0, fy: 0, fw: 1, fh: 1 }
  case "top-left": return { fx: 0, fy: 0, fw: split, fh: 0.5 }
  case "top-right": return { fx: split, fy: 0, fw: 1 - split, fh: 0.5 }
  case "bottom-left": return { fx: 0, fy: 0.5, fw: split, fh: 0.5 }
  case "bottom-right": return { fx: split, fy: 0.5, fw: 1 - split, fh: 0.5 }
  default: return null
  }
}

function dragEvent(data) {
  const match = /^community\.tile-together:drag-(move|end):(0x[0-9a-fA-F]{1,16}):([a-zA-Z0-9_.-]{1,64}):(-?\d{1,6}):(-?\d{1,6})$/.exec(data)
  return match ? { commit: match[1] === "end", address: addressOf(match[2]),
                   output: match[3], x: Number(match[4]), y: Number(match[5]) } : null
}

function dragZone(event, monitor) {
  if (!monitor || !Number.isFinite(monitor.scale) || monitor.scale <= 0 ||
      monitor.reserved?.length !== 4) return ""
  const rotated = monitor.transform % 2 === 1
  const width = Math.floor((rotated ? monitor.height : monitor.width) / monitor.scale)
  const height = Math.floor((rotated ? monitor.width : monitor.height) / monitor.scale)
  const edges = Array.from(monitor.reserved)
  if (!edges.every(edge => Number.isFinite(edge) && edge >= 0)) return ""
  const [left, top, right, bottom] = edges
  const x = event.x - monitor.x - left
  const y = event.y - monitor.y - top
  const workWidth = width - left - right
  const workHeight = height - top - bottom
  if (!(workWidth > 48 && workHeight > 160)) return ""

  const corner = Math.min(140, Math.floor(workHeight * 0.16))
  const side = x < 24 ? "left" : workWidth - x <= 24 ? "right" : ""
  if (side) {
    if (y < corner) return "top-" + side
    if (workHeight - y <= corner) return "bottom-" + side
    return side
  }
  return y >= -top && y <= 96 && x >= workWidth * 0.25 && x <= workWidth * 0.75 ? "bar" : ""
}

function arrowEvent(data) {
  const match = /^community\.tile-together:arrow:(left|right|up|down)$/.exec(data)
  return match ? match[1] : ""
}

function ratioEvent(data) {
  const match = /^community\.tile-together:ratio:(shrink|grow)$/.exec(data)
  return match ? match[1] : ""
}

function snapResultEvent(data) {
  const match = /^community\.tile-together:snap-result:([a-z0-9-]{1,48}):([1-9][0-9]{0,9}):(ok|fit|changed):([a-z-]*):((?:0x[0-9a-f]{1,16}(?:,0x[0-9a-f]{1,16}){0,31})?)$/.exec(data)
  if (!match || (match[4] && !zoneFraction(match[4]))) return null
  return { token: match[1], workspace: Number(match[2]), status: match[3], zone: match[4],
           candidates: match[5] ? match[5].split(",").map(addressOf) : [] }
}

function previewEvent(data) {
  const match = /^community\.tile-together:preview:([1-9]\d{0,9}):([^:]{0,59})$/.exec(data)
  if (!match) return null
  const frames = match[2] ? match[2].split(";") : []
  if (frames.length > 2 || frames.some(frame => !/^-?\d{1,6},-?\d{1,6},[1-9]\d{0,5},[1-9]\d{0,5}$/.test(frame))) return null
  return { token: match[1], frames: frames.map(frame => frame.split(",").map(Number)) }
}

function dividerEvent(data) {
  const prefix = /^community\.tile-together:divider:([1-9]\d{0,9}):([^:]{0,80})$/.exec(data)
  if (!prefix) return null
  if (!prefix[2]) return { token: prefix[1], handle: null }
  const payload = /^(0x[0-9a-f]{1,16}),([xy]),(-?\d{1,6}),(-?\d{1,6}),([1-9]\d?),([1-9]\d?),(-?\d{1,6}),(-?\d{1,6}),(-?\d{1,6})$/.exec(prefix[2])
  if (!payload) return null
  const [x, y, width, height, at, low, high] = payload.slice(3).map(Number)
  const across = payload[2] === "x"
  const gap = across ? width : height
  const length = across ? height : width
  if (gap < 3 || gap > 24 || length < 48 || length > 72 || low > at || at > high) return null
  return { token: prefix[1], handle: { peer: payload[1], axis: payload[2], x, y, width, height, at, low, high } }
}

function undoEvent(data) {
  const match = /^community\.tile-together:undo:([a-z0-9-]{1,48}):([a-zA-Z0-9_.-]{1,64}):([1-9][0-9]{0,9}):(0x[0-9a-fA-F]{1,16})(?::(0x[0-9a-fA-F]{1,16}))?$/.exec(data)
  return match ? { token: match[1], output: match[2], workspace: Number(match[3]),
                   participants: [addressOf(match[4]), addressOf(match[5])].filter(Boolean) } : null
}

if (typeof module !== "undefined") {
  module.exports = {
    SNAP_LAYOUTS,
    addressOf, minimizedWorkspace, includeWindow, herdrPanes, isSamePane, originalWorkspace, sortWindows, cycle,
    clampSplitRatio, companionZoneFor, snapCompanionZones, isLeftSide, isRightSide, stackedCompanionZone,
    zoneFraction, dragEvent, dragZone, arrowEvent, ratioEvent, snapResultEvent, previewEvent, dividerEvent, undoEvent,
  }
}
