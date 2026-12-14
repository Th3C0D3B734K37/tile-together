import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs.Commons as Commons
import "Windows.js" as Windows
import "SnapLayout.js" as SnapLayout
import "Focus.js" as Focus

Item {
  id: root

  property var shell: null
  property string mode: ""
  readonly property bool opened: mode !== ""
  property bool switchVisible: false
  property string output: ""
  property var screenForOutput: Quickshell.screens.find(screen => screen.name === output) || null
  property var recent: []
  property var recentTargets: []
  property var addresses: []
  property string selected: ""
  property var edgePreview: null
  property var previewRequest: null
  property int previewSequence: 0
  property var snapBarTarget: null
  property var snapChoice: null
  property var divider: null
  property int dividerSequence: 0
  property bool nativeDrag: false
  property var savedPairs: ({})
  property var snapGroups: ({})
  property var windowZones: ({})
  property var undoRecord: null
  property var switchRows: []
  property bool readingPanes: false
  property bool releasedAlt: false
  property int switchOffset: 0
  property int switchGesture: 0
  property int pendingGesture: 0
  property string switchOrigin: ""
  property string pendingPane: ""
  property string pendingTerminal: ""
  property string pendingFocus: ""
  property int pendingRestoreWorkspace: 0
  property bool pickerMapped: false
  property string errorKey: ""
  readonly property bool busy: applyLayout.running || snapSettlement.running
  property bool sessionLocked: shell ? shell.sessionLocked === true : false

  readonly property var windowRows: {
    const rows = []
    for (const window of Hyprland.toplevels.values) {
      const info = window.lastIpcObject || ({})
      const workspace = String(info.workspace?.name || window.workspace?.name || "")
      const address = Windows.addressOf(window.address)
      if (!address || !Windows.includeWindow(workspace) || info.mapped === false) continue
      const app = String(window.wayland?.appId || info.class || info.initialClass || "").slice(0, 256)
      const fullscreen = Number(info.fullscreen) || 0
      const ineligible = info.pinned || (info.grouped || []).length > 0
      rows.push({ address, workspace, app,
        title: String(window.title || info.title || app).slice(0, 512),
        capture: window.wayland || null,
        minimized: Windows.minimizedWorkspace(workspace),
        floating: !!info.floating,
        from: Windows.originalWorkspace(info.tags),
        focusHistory: info.focusHistoryID >= 0 ? info.focusHistoryID : Infinity,
        canSnap: !(fullscreen >= 2 || ineligible) })
    }
    return rows
  }

  function row(address) {
    return windowRows.find(entry => entry.address === address) || null
  }

  function displayRow(key) {
    return mode === "switch" ? switchRows.find(entry => entry.key === key) || null : row(key)
  }

  function beginSwitch(direction, gesture) {
    const current = Windows.addressOf(Hyprland.activeToplevel?.address)
    if (current) rememberActive(current)
    switchOrigin = current || recent[0] || ""
    switchOffset = direction
    switchGesture = gesture
    releasedAlt = false
    output = Hyprland.focusedMonitor?.name || ""
    previewSnap(null)
    snapBarTarget = null
    snapChoice = null
    errorKey = ""
    mode = "switch"

    const hosts = windowRows.filter(entry => entry.app === "org.omarchy.herdr")
    if (hosts.length === 1) {
      readingPanes = true
      const host = hosts[0].address
      herdr.listPanes(result => finishSwitchList(host, result))
    } else {
      herdr.cancel()
      finishSwitchList("", null)
    }
  }

  function finishSwitchList(host, catalog) {
    if (mode !== "switch") return
    readingPanes = false
    const rows = []
    for (const window of Windows.sortWindows(windowRows, recent)) {
      if (window.address === host) {
        const panes = Windows.herdrPanes(window, catalog)
        if (panes.length) {
          rows.push(...panes)
          continue
        }
      }
      rows.push(Object.assign({ key: window.address }, window))
    }
    const activePane = switchOrigin === host && rows.find(entry => entry.pane && entry.paneFocused)
    const origin = activePane ? activePane.key : switchOrigin
    rememberTarget(origin)
    const order = new Map(recentTargets.map((key, rank) => [key, rank]))
    rows.sort((a, b) => (order.get(a.key) ?? Infinity) - (order.get(b.key) ?? Infinity))
    switchRows = rows
    addresses = rows.map(entry => entry.key)
    const index = addresses.indexOf(origin)
    const first = index >= 0 ? Windows.cycle(index, switchOffset, addresses.length)
                              : switchOffset < 0 ? addresses.length - 1 : 0
    selected = addresses[first] || ""
    if (releasedAlt) releaseAlt()
  }

  function close() {
    if (!pendingPane) herdr.cancel()
    readingPanes = false
    releasedAlt = false
    switchGesture = 0
    switchRows = []
    mode = ""
    switchVisible = false
    addresses = []
    selected = ""
    previewSnap(null)
    snapBarTarget = null
    snapChoice = null
  }

  function dismiss() {
    const wasOpened = opened
    close()
    if (shell && wasOpened) shell.hide("community.tile-together")
  }

  function step(direction, gesture) {
    if (busy || sessionLocked) return
    if (mode !== "switch" || switchGesture !== gesture) beginSwitch(direction, gesture)
    else if (readingPanes) switchOffset += direction
    else selectRelative(direction)
  }

  function selectRelative(offset) {
    const index = Windows.cycle(addresses.indexOf(selected), offset, addresses.length)
    selected = addresses[index] || ""
  }

  function rememberActive(address) {
    if (address && recent[0] !== address)
      recent = [address].concat(recent.filter(entry => entry !== address)).slice(0, 256)
  }

  function rememberTarget(key) {
    if (key && recentTargets[0] !== key)
      recentTargets = [key].concat(recentTargets.filter(entry => entry !== key)).slice(0, 256)
  }

  function releaseAlt(gesture) {
    if (mode !== "switch" || (gesture !== undefined && gesture !== switchGesture)) return
    if (readingPanes) {
      releasedAlt = true
      return
    }
    const target = selected
    if (!target) {
      dismiss()
      return
    }
    activate(target)
  }

  function cancelSwitch(gesture) {
    if (mode === "switch" && switchGesture === gesture) dismiss()
  }

  function activate(key, skipPair) {
    if (sessionLocked || busy) return
    if (mode === "snap") {
      chooseCompanion(key)
      return
    }
    const entry = displayRow(key)
    const address = entry?.address || key
    const pane = entry?.pane || ""
    const terminal = entry?.terminal || ""
    const window = row(address)
    if (!window) {
      if (mode === "switch") dismiss()
      else errorKey = "status.missing"
      return
    }
    let restoreWorkspace = 0
    if (window.minimized) {
      const last = savedPairs[address]
      const partner = last ? row(last.partner) : null
      const original = String(window.from)
      if (!skipPair && last?.output && partner?.workspace === original) {
        const monitor = Hyprland.monitors.values.find(entry => entry.name === last.output)
        if (monitor?.activeWorkspace?.id === window.from) {
          try {
            executeLayout(
              SnapLayout.snapScript(partner.address, address, last.output, last.partnerZone, {
                restore: true,
                ratio: last.ratio,
                companionZone: last.zone,
              }),
              "restore",
              { address, key, pane, terminal }
            )
            return
          } catch (error) {
            console.warn("Tile Together could not resnap the restored window:", error)
          }
        }
      }
      const previous = Hyprland.workspaces.values.find(space => space.id === window.from)
      const current = Hyprland.focusedMonitor?.activeWorkspace
      const workspace = previous?.id > 0 ? previous.id : current?.id
      if (!(workspace > 0)) {
        errorKey = "status.unavailable"
        return
      }
      restoreWorkspace = workspace
    }
    finishWithFocus(address, restoreWorkspace, pane, terminal)
  }

  function finishWithFocus(address, restoreWorkspace, pane, terminal) {
    const waitForLayer = mode === "snap" || switchVisible || pickerMapped
    pendingGesture = mode === "switch" ? switchGesture : 0
    pendingFocus = address
    pendingPane = pane || ""
    pendingTerminal = terminal || ""
    pendingRestoreWorkspace = restoreWorkspace || 0
    dismiss()
    if (waitForLayer) focusFallback.restart()
    else flushFocus()
  }

  function flushFocus() {
    const address = pendingFocus
    const workspace = pendingRestoreWorkspace
    const pane = pendingPane
    const terminal = pendingTerminal
    pendingTerminal = ""
    const gesture = pendingGesture
    pendingGesture = 0
    pendingPane = ""
    pendingFocus = ""
    pendingRestoreWorkspace = 0
    focusFallback.stop()
    if (!address || sessionLocked || opened || !row(address)) {
      if (!opened) herdr.cancel()
      return
    }
    const focusHost = (focusedPane) => {
      if (!sessionLocked && !opened && row(address)) {
        rememberTarget(focusedPane ? address + ":" + focusedPane : address)
        const coveringWindow = Windows.addressOf(Hyprland.activeToplevel?.address)
        const cover = gesture && !savedPairs[coveringWindow] ? coveringWindow : ""
        Quickshell.execDetached(["hyprctl", "eval",
          Focus.activationScript(address, workspace, cover, gesture)])
      }
    }
    if (pane) herdr.focusPane(pane, terminal, result => {
      focusHost(result?.pane?.pane_id === pane && result.pane.focused === true ? pane : "")
    })
    else focusHost()
  }

  function beginSnap(request) {
    const snap = Object.assign({}, request, {
      ratio: Windows.clampSplitRatio(request.ratio),
      assistZones: Windows.snapCompanionZones(request.zone, request.layoutId),
      token: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
    })
    try {
      executeLayout(SnapLayout.snapScript(snap.address, "", snap.output, snap.zone, snap), "snap-first", snap)
    } catch (error) {
      console.warn("Tile Together could not prepare the snap:", error)
    }
  }

  function previewSnap(request) {
    const previous = previewRequest
    if (request && previous && request.address === previous.address && request.output === previous.output
        && request.zone === previous.zone && request.ratio === previous.ratio) return
    edgePreview = null
    previewRequest = request ? Object.assign({}, request, { token: String(++previewSequence) }) : null
    sendPreview()
  }

  function sendPreview() {
    const request = previewRequest
    if (!request || previewQuery.running || previewQuery.token === request.token) return
    previewQuery.token = request.token
    previewQuery.command = ["hyprctl", "eval", SnapLayout.previewScript(
      request.address, request.output, request.zone, request.ratio, request.token)]
    previewQuery.running = true
  }

  function showPreview(event) {
    const request = previewRequest
    if (!request || request.token !== event.token || opened || busy || sessionLocked) return
    edgePreview = event.frames.length ? Object.assign({}, request, { frames: event.frames }) : null
  }

  function refreshDivider() {
    divider = null
    dividerSequence++
    dividerDelay.restart()
  }

  function queryDivider() {
    if (dividerQuery.running || opened || busy || sessionLocked || nativeDrag) return
    const address = Windows.addressOf(Hyprland.activeToplevel?.address)
    const monitor = Hyprland.focusedMonitor?.name
    if (!address || !monitor || !windowZones[address] || !row(address)?.floating) return
    dividerQuery.request = { address, output: monitor, token: String(dividerSequence) }
    dividerQuery.command = ["hyprctl", "eval", SnapLayout.dividerScript(address, monitor, dividerQuery.request.token)]
    dividerQuery.running = true
  }

  function commitDivider(delta) {
    if (!divider || busy || opened || sessionLocked || nativeDrag) return
    const frame = Object.assign({ delta }, divider)
    executeLayout(SnapLayout.dividerScript(frame.address, frame.output, frame.token, frame), "resize-stack")
  }

  function handleSnapEvent(data) {
    if (data === "community.tile-together:snap-cancel") {
      if (nativeDrag) {
        nativeDrag = false
        refreshDivider()
      }
      previewSnap(null)
      snapBarTarget = null
      return
    }
    const event = Windows.dragEvent(data)
    if (!event) return
    const moving = !event.commit
    if (nativeDrag !== moving) {
      nativeDrag = moving
      refreshDivider()
    }
    if (sessionLocked || opened || busy) return
    const monitor = Hyprland.monitors.values.find(entry => entry.name === event.output)
    const window = row(event.address)
    const eligible = window?.canSnap && window.floating && window.workspace === monitor?.activeWorkspace?.name
    const monitorInfo = monitor?.lastIpcObject
    const zone = eligible ? Windows.dragZone(event, monitorInfo) : ""
    if (zone === "bar" && !event.commit) {
      if (!snapBarTarget) previewSnap(null)
      snapBarTarget = event
      return
    }

    const slot = zone === "bar" ? snapBarLoader.item?.slotAt(event.x, event.y) : null
    snapBarTarget = null
    const request = zone === "bar"
      ? (slot ? Object.assign({}, event, { zone: slot.zone, ratio: slot.ratio, layoutId: slot.layoutId }) : null)
      : (zone ? Object.assign({}, event, { zone }) : null)
    previewSnap(event.commit ? null : request)
    if (event.commit && request) beginSnap(request)
  }

  function handleArrowEvent(direction) {
    if (sessionLocked || opened || busy) return
    const active = Windows.addressOf(Hyprland.activeToplevel?.address)
    const monitor = Hyprland.focusedMonitor?.name || output
    if (!monitor) return
    try {
      executeLayout(SnapLayout.arrowSnapScript(active, monitor, direction, 0.5), "arrow-snap")
    } catch (error) {
      console.warn("Tile Together could not arrow-snap window:", error)
    }
  }

  function activeWorkspaceGroup() {
    const monitor = Hyprland.focusedMonitor || (screenForOutput ? Hyprland.monitorFor(screenForOutput) : null)
    const ws = monitor?.activeWorkspace
    if (!ws) return null
    const group = snapGroups[String(ws.id)]
    if (!group) return null
    const l = row(group.left)
    const r = row(group.right)
    if (!l || !r || l.workspace !== ws.name || r.workspace !== ws.name) return null
    return { group, monitor: monitor.name, wsId: ws.id }
  }

  function adjustSplit(delta) {
    if (busy || opened || sessionLocked) return
    const active = Windows.addressOf(Hyprland.activeToplevel?.address)
    const monitor = Hyprland.focusedMonitor
    const window = row(active)
    const opposite = Windows.stackedCompanionZone(windowZones[active])
    if (window?.floating && monitor && opposite && windowRows.some(entry => entry.address !== active
        && entry.floating && entry.workspace === window.workspace && windowZones[entry.address] === opposite)) {
      executeLayout(SnapLayout.resizeStackScript(active, monitor.name, delta > 0), "resize-stack")
      return
    }
    const info = activeWorkspaceGroup()
    if (!info) return
    const ratio = Windows.clampSplitRatio(info.group.ratio + delta)
    try {
      executeLayout(
        SnapLayout.adjustSplitScript(info.group.left, info.group.right, info.monitor, ratio, info.group.leftZone, info.group.rightZone),
        "adjust-split",
        { wsId: String(info.wsId), ratio }
      )
    } catch (error) {
      console.warn("Tile Together could not resize split:", error)
    }
  }

  function updatePairRatio(wsId, ratio) {
    const current = snapGroups[wsId]
    if (!current) return
    const group = Object.assign({}, current, { ratio })
    snapGroups = Object.assign({}, snapGroups, { [wsId]: group })
    const pairs = Object.assign({}, savedPairs)
    if (pairs[group.left]?.partner === group.right && pairs[group.right]?.partner === group.left) {
      pairs[group.left] = Object.assign({}, pairs[group.left], { ratio })
      pairs[group.right] = Object.assign({}, pairs[group.right], { ratio })
      savedPairs = pairs
    }
  }

  function offerCompanions(event, plan) {
    if (sessionLocked || opened) return
    const partnerZone = plan.zone
    const monitor = Hyprland.monitors.values.find(entry => entry.name === event.output)
    const workspace = monitor?.activeWorkspace
    if (!workspace || !row(event.address) || plan.workspace !== workspace.id) return
    if (!partnerZone) {
      finishWithFocus(event.address)
      return
    }
    const choices = windowRows.filter(entry => plan.candidates.includes(entry.address) && entry.canSnap
      && (entry.workspace === workspace.name || (entry.minimized && entry.from === workspace.id)))
    if (!choices.length) {
      finishWithFocus(event.address)
      return
    }
    snapChoice = Object.assign({}, event, { partnerZone })
    output = event.output
    addresses = Windows.sortWindows(choices, recent).map(entry => entry.address)
    selected = addresses[0]
    errorKey = ""
    mode = "snap"
  }

  function chooseCompanion(address) {
    const choice = snapChoice
    if (!choice || !addresses.includes(address) || !row(address)?.canSnap) return
    try {
      executeLayout(
        SnapLayout.snapScript(choice.address, address, choice.output, choice.zone, {
          ratio: choice.ratio,
          companionZone: choice.partnerZone,
          token: choice.token,
          assistZones: choice.assistZones,
        }),
        "snap-pair",
        Object.assign({}, choice, { companion: address })
      )
    } catch (error) {
      console.warn("Tile Together could not prepare a snap companion:", error)
      errorKey = "pair.failed"
    }
  }

  function undoSnap() {
    if (!undoRecord || undoRecord.output !== output || busy || sessionLocked) return
    executeLayout(SnapLayout.undoScript(undoRecord.token), "undo", undoRecord)
  }

  function forgetPair(records, address) {
    if (!records[address]) return
    delete records[records[address].partner]
    delete records[address]
  }

  function rememberPair(snap) {
    const { zone, partnerZone, ratio } = snap

    const records = Object.assign({}, savedPairs)
    forgetPair(records, snap.address)
    forgetPair(records, snap.companion)
    records[snap.address] = { partner: snap.companion, zone, partnerZone, ratio, output: snap.output }
    records[snap.companion] = { partner: snap.address, zone: partnerZone, partnerZone: zone, ratio, output: snap.output }
    savedPairs = records

    const monitor = Hyprland.monitors.values.find(entry => entry.name === snap.output)
    const wsId = monitor?.activeWorkspace?.id
    if (wsId) {
      const groups = Object.assign({}, snapGroups)
      const firstIsLeft = Windows.isLeftSide(zone)
      if ((firstIsLeft && Windows.isRightSide(partnerZone))
          || (Windows.isRightSide(zone) && Windows.isLeftSide(partnerZone))) {
        groups[String(wsId)] = {
          left: firstIsLeft ? snap.address : snap.companion,
          right: firstIsLeft ? snap.companion : snap.address,
          leftZone: firstIsLeft ? zone : partnerZone,
          rightZone: firstIsLeft ? partnerZone : zone,
          ratio,
        }
      } else {
        delete groups[String(wsId)]
      }
      snapGroups = groups
    }
  }

  function updateZoneTracking(address, monitorName, zone, ratio) {
    const nextZones = Object.assign({}, windowZones)
    if (!zone) {
      delete nextZones[address]
      windowZones = nextZones
      return
    }
    nextZones[address] = zone
    windowZones = nextZones

    const winRow = row(address)
    const monitor = Hyprland.monitors.values.find(entry => entry.name === monitorName)
    const ws = monitor?.activeWorkspace
    if (!winRow || !ws || winRow.workspace !== ws.name) return

    const partnerZone = Windows.companionZoneFor(zone)
    if (!partnerZone) return
    const partnerEntry = windowRows.find(entry => entry.address !== address && entry.workspace === ws.name
      && nextZones[entry.address] === partnerZone)
    if (partnerEntry) {
      rememberPair({
        address,
        companion: partnerEntry.address,
        zone,
        partnerZone,
        ratio: Windows.clampSplitRatio(ratio),
        output: monitorName,
      })
    }
  }

  function executeLayout(script, operation, context) {
    applyLayout.operation = operation
    applyLayout.context = context || null
    applyLayout.command = ["hyprctl", "eval", script]
    if (context?.assistZones) snapSettlement.restart()
    applyLayout.running = true
    errorKey = ""
  }

  function finishSnap(result) {
    const context = applyLayout.context
    if (!snapSettlement.running || context?.token !== result.token) return
    snapSettlement.stop()
    if (result.status !== "ok") {
      const key = result.status === "fit" ? "snap.slotTooSmall" : "pair.failed"
      if (mode === "snap") {
        if (result.status === "fit" && context.companion) {
          addresses = addresses.filter(address => address !== context.companion)
          selected = addresses[0] || ""
        }
        errorKey = key
      }
      else if (result.status === "fit" && !sessionLocked)
        Quickshell.execDetached(["notify-send", "--app-name=Tile Together", "Tile Together", strings.t(key)])
      return
    }
    const zones = Object.assign({}, windowZones, { [context.address]: context.zone })
    if (context.companion) zones[context.companion] = context.partnerZone
    windowZones = zones
    if (applyLayout.operation === "snap-first") {
      offerCompanions(context, result)
    } else if (mode === "snap") {
      rememberPair(context)
      finishWithFocus(context.address)
    }
  }

  function expandSnapPartner(address) {
    if (busy || opened || sessionLocked) return
    const last = savedPairs[address]
    const partner = last?.output ? row(last.partner) : null
    if (!partner?.floating || partner.minimized) return
    const monitor = Hyprland.monitors.values.find(entry => entry.name === last.output)
    const workspace = monitor?.activeWorkspace
    if (!workspace || workspace.name !== partner.workspace
        || windowRows.some(entry => entry.workspace === workspace.name && entry.address !== address && entry.address !== partner.address)) return
    try {
      executeLayout(
        SnapLayout.expandScript(partner.address, last.output, workspace.id, last.partnerZone, last.ratio),
        "snap-expand"
      )
    } catch (error) {
      console.warn("Tile Together could not expand the remaining window:", error)
    }
  }

  onWindowRowsChanged: {
    if (!mode) return
    if (mode === "switch") {
      switchRows = switchRows.filter(entry => row(entry.address))
      addresses = switchRows.map(entry => entry.key)
      if (!addresses.includes(selected)) selected = addresses[0] || ""
      return
    }
    const live = new Set(windowRows.map(entry => entry.address))
    const remaining = addresses.filter(address => live.has(address))
    if (remaining.length !== addresses.length) addresses = remaining
    if (!live.has(selected)) selected = addresses[0] || ""
    if (mode === "snap" && (!live.has(snapChoice?.address) || !remaining.length)) dismiss()
  }

  onSessionLockedChanged: {
    if (sessionLocked) dismiss()
    refreshDivider()
  }
  onBusyChanged: refreshDivider()
  onWindowZonesChanged: refreshDivider()

  onModeChanged: {
    refreshDivider()
    switchVisible = false
    if (mode === "switch") revealSwitch.restart()
    else revealSwitch.stop()
  }

  Connections {
    target: Hyprland
    function onActiveToplevelChanged() {
      const address = Windows.addressOf(Hyprland.activeToplevel?.address)
      root.rememberActive(address)
      if (root.row(address)?.app !== "org.omarchy.herdr") root.rememberTarget(address)
      root.refreshDivider()
    }
    function onFocusedMonitorChanged() { root.refreshDivider() }
    function onRawEvent(event) {
      if (event.name === "custom") {
        const dividerResult = Windows.dividerEvent(event.data)
        if (dividerResult) {
          const request = dividerQuery.request
          if (request?.token === dividerResult.token && request.token === String(root.dividerSequence)
              && dividerResult.handle && !root.opened && !root.busy && !root.sessionLocked && !root.nativeDrag)
            root.divider = Object.assign({}, request, dividerResult.handle)
          return
        }
        const newRatio = /^community\.tile-together:divider-ratio:([1-9]\d{0,9}):(0\.\d{1,17})$/.exec(event.data)
        if (newRatio) {
          root.updatePairRatio(newRatio[1], Number(newRatio[2]))
          return
        }
        if (event.data === "community.tile-together:resize-start" || event.data === "community.tile-together:resize-end") {
          root.nativeDrag = event.data.endsWith("start")
          root.refreshDivider()
          return
        }
        const input = /^community\.tile-together:(next|previous|commit|switch-cancel):([1-9]\d{0,8})$/.exec(event.data)
        if (input) {
          const gesture = Number(input[2])
          if (input[1] === "commit") root.releaseAlt(gesture)
          else if (input[1] === "switch-cancel") root.cancelSwitch(gesture)
          else root.step(input[1] === "next" ? 1 : -1, gesture)
          return
        }
        switch (event.data) {
        case "community.tile-together:undo-clear": root.undoRecord = null; break
        default: {
          const arrowDir = Windows.arrowEvent(event.data)
          if (arrowDir) {
            root.handleArrowEvent(arrowDir)
            break
          }
          const ratioDir = Windows.ratioEvent(event.data)
          if (ratioDir) {
            root.adjustSplit(ratioDir === "grow" ? 0.05 : -0.05)
            break
          }
          if (event.data.startsWith("community.tile-together:zone-clear:")) {
            const addr = Windows.addressOf(event.data.slice("community.tile-together:zone-clear:".length))
            if (addr) root.updateZoneTracking(addr, "", "", 0.5)
            break
          }
          if (event.data.startsWith("community.tile-together:zone:")) {
            const parts = event.data.split(":")
            if (parts.length >= 6) {
              root.updateZoneTracking(Windows.addressOf(parts[2]), parts[3], parts[4], Number(parts[5]))
            }
            break
          }
          const record = Windows.undoEvent(event.data)
          if (record) {
            root.undoRecord = record
            break
          }
          const snapResult = Windows.snapResultEvent(event.data)
          if (snapResult) {
            root.finishSnap(snapResult)
            break
          }
          const preview = Windows.previewEvent(event.data)
          if (preview) {
            root.showPreview(preview)
            break
          }
          root.handleSnapEvent(event.data)
          break
        }
        }
        return
      }
      if (/^(workspacev2|movewindowv2|monitoraddedv2|monitorremovedv2|openwindow|closewindow|fullscreen|changefloatingmode|pin|activespecialv2|configreloaded)$/.test(event.name))
        root.refreshDivider()
      if (event.data === "omarchy-tile-together") {
        if (event.name === "openlayer") root.pickerMapped = true
        if (event.name === "closelayer") {
          root.pickerMapped = false
          if (root.pendingFocus) Qt.callLater(root.flushFocus)
        }
        return
      }
      if (event.name === "movewindowv2" && event.data.endsWith(",special:minimized")) {
        const parked = Windows.addressOf(event.data.split(",")[0])
        if (root.savedPairs[parked]?.output) Qt.callLater(function() { root.expandSnapPartner(parked) })
        return
      }
      if (event.name !== "closewindow") return
      const address = Windows.addressOf(event.data)
      if (root.previewRequest?.address === address) root.previewSnap(null)
      if (root.snapBarTarget?.address === address) root.snapBarTarget = null
      if (root.windowZones[address]) root.updateZoneTracking(address, "", "", 0.5)
      if (!root.savedPairs[address]) return
      const previous = Object.assign({}, root.savedPairs)
      root.forgetPair(previous, address)
      root.savedPairs = previous
    }
  }

  HerdrBridge { id: herdr }
  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  Process {
    id: previewQuery
    property string token: ""
    onExited: root.sendPreview()
  }

  Process {
    id: dividerQuery
    property var request: null
    onExited: {
      if (request?.token !== String(root.dividerSequence)) dividerDelay.restart()
    }
  }

  Timer { id: dividerDelay; interval: 75; onTriggered: root.queryDivider() }

  Process {
    id: applyLayout
    property string operation: ""
    property var context: null
    stdout: StdioCollector { id: reply }
    stderr: StdioCollector { id: diagnostics }
    onExited: function(exitCode) {
      const result = reply.text.trim()
      if (exitCode === 0 && result === "ok") {
        if (context?.assistZones) return
        if (operation === "snap-expand" || operation === "arrow-snap" || operation === "resize-stack") return
        if (operation === "adjust-split") {
          if (context?.wsId) root.updatePairRatio(context.wsId, context.ratio)
          return
        }
        if (operation === "undo") {
          root.undoRecord = null
          const records = Object.assign({}, root.savedPairs)
          const zones = Object.assign({}, root.windowZones)
          for (const participant of context.participants) {
            root.forgetPair(records, participant)
            delete zones[participant]
          }
          root.savedPairs = records
          root.windowZones = zones
          root.dismiss()
          return
        }
        root.finishWithFocus(context.address, 0, context.pane, context.terminal)
      } else {
        snapSettlement.stop()
        const detail = result + " " + diagnostics.text.trim()
        console.warn("Tile Together layout:", detail)
        if (operation === "restore") {
          const key = context.key
          Qt.callLater(function() { if (root.opened) root.activate(key, true) })
        } else if (operation === "undo") {
          root.undoRecord = null
          root.errorKey = "snap.undoUnavailable"
        } else if (operation !== "snap-first" && operation !== "snap-expand" && operation !== "arrow-snap"
                   && operation !== "resize-stack") {
          root.errorKey = "pair.failed"
        }
      }
    }
  }

  Timer {
    id: snapSettlement
    interval: 1500
    onTriggered: {
      console.warn("Tile Together: Snap placement was not confirmed.")
      if (root.mode === "snap") root.errorKey = "pair.failed"
    }
  }

  Timer {
    id: revealSwitch
    interval: 90
    onTriggered: root.switchVisible = root.mode === "switch"
  }

  Timer {
    id: focusFallback
    interval: 160
    onTriggered: root.flushFocus()
  }

  Loader {
    active: (root.mode === "snap" || root.switchVisible) && !root.sessionLocked
    sourceComponent: OverviewPanel { controller: root }
  }

  Loader {
    id: snapBarLoader
    active: root.snapBarTarget !== null && !root.sessionLocked
    sourceComponent: SnapLayoutsBar {
      target: root.snapBarTarget
      onHoveredSlotChanged: {
        if (!root.snapBarTarget) return
        root.previewSnap(hoveredSlot
          ? { address: root.snapBarTarget.address, output: root.snapBarTarget.output, zone: hoveredSlot.zone, ratio: hoveredSlot.ratio }
          : null)
      }
    }
  }

  Loader {
    active: root.edgePreview !== null && !root.sessionLocked
    sourceComponent: SnapPreview { target: root.edgePreview }
  }

  Loader {
    active: root.divider !== null
    sourceComponent: SplitHandle {
      target: root.divider
      onMoved: delta => root.commitDivider(delta)
    }
  }
}
