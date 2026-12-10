import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.Commons as Commons
import "Windows.js" as Windows

PanelWindow {
  id: barWindow
  required property var target
  readonly property var monitor: Hyprland.monitorFor(screen)
  readonly property var reserved: monitor?.lastIpcObject?.reserved || null
  readonly property real monitorX: monitor?.lastIpcObject?.x || 0
  readonly property real monitorY: monitor?.lastIpcObject?.y || 0

  readonly property int layoutsCount: Windows.SNAP_LAYOUTS.length
  readonly property int thumbW: Commons.Style.space(76)
  readonly property int thumbH: Commons.Style.space(48)
  readonly property int cardPad: Commons.Style.space(10)
  readonly property int cardGap: Commons.Style.space(8)
  readonly property int barW: layoutsCount * thumbW + (layoutsCount - 1) * cardGap + 2 * cardPad
  readonly property int barH: thumbH + 2 * cardPad
  readonly property real barX: Math.max(8, (width - barW) / 2)
  readonly property real barY: Commons.Style.space(8)

  readonly property var hoveredSlot: slotAt(target?.x ?? -1, target?.y ?? -1)

  function slotAt(x, y) {
    if (reserved?.length !== 4) return null
    return hitTestSlot(x - monitorX - reserved[0], y - monitorY - reserved[1])
  }

  function hitTestSlot(cx, cy) {
    if (cx < barX || cx > barX + barW || cy < barY || cy > barY + barH) return null
    for (let i = 0; i < Windows.SNAP_LAYOUTS.length; i++) {
      const layout = Windows.SNAP_LAYOUTS[i]
      const tx = barX + cardPad + i * (thumbW + cardGap)
      const ty = barY + cardPad
      if (cx >= tx && cx <= tx + thumbW && cy >= ty && cy <= ty + thumbH) {
        for (let j = 0; j < layout.slots.length; j++) {
          const s = layout.slots[j]
          const sx = tx + s.x * thumbW
          const sy = ty + s.y * thumbH
          if (cx >= sx && cx <= sx + s.w * thumbW && cy >= sy && cy <= sy + s.h * thumbH) {
            return { layoutId: layout.id, slotIndex: j, zone: s.zone, ratio: s.ratio }
          }
        }
      }
    }
    return null
  }

  screen: Quickshell.screens.find(output => output.name === target?.output) || null
  color: "transparent"
  anchors { top: true; left: true; right: true; bottom: true }
  exclusionMode: ExclusionMode.Normal
  exclusiveZone: 0
  mask: Region {}
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "omarchy-tile-together-snap-bar"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

  Rectangle {
    x: barWindow.barX
    y: barWindow.barY
    width: barWindow.barW
    height: barWindow.barH
    radius: Commons.Style.cornerRadius
    color: Commons.Color.popups.background
    border.width: 1
    border.color: Commons.Color.popups.border

    Row {
      anchors.centerIn: parent
      spacing: barWindow.cardGap

      Repeater {
        model: Windows.SNAP_LAYOUTS

        Item {
          id: layoutThumb
          required property var modelData
          required property int index
          width: barWindow.thumbW
          height: barWindow.thumbH

          Repeater {
            model: layoutThumb.modelData.slots

            Rectangle {
              required property var modelData
              required property int index
              readonly property bool active: barWindow.hoveredSlot?.layoutId === layoutThumb.modelData.id
                                            && barWindow.hoveredSlot?.slotIndex === index
              x: modelData.x * layoutThumb.width + 2
              y: modelData.y * layoutThumb.height + 2
              width: Math.max(4, modelData.w * layoutThumb.width - 4)
              height: Math.max(4, modelData.h * layoutThumb.height - 4)
              radius: Commons.Style.space(3)
              color: active ? Commons.Util.alpha(Commons.Color.accent, 0.45) : Commons.Style.normalFill
              border.width: active ? 2 : 1
              border.color: active ? Commons.Color.accent : Commons.Util.alpha(Commons.Color.popups.text, 0.35)
            }
          }
        }
      }
    }
  }
}
