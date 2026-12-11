import QtQuick
import QtQuick.Layouts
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
  readonly property int thumbW: Commons.Style.space(86)
  readonly property int thumbH: Commons.Style.space(52)
  readonly property int headerH: Commons.Style.space(20)
  readonly property int headerGap: Commons.Style.space(6)
  readonly property int cardPad: Commons.Style.space(10)
  readonly property int cardGap: Commons.Style.space(8)
  readonly property int barW: layoutsCount * thumbW + (layoutsCount - 1) * cardGap + 2 * cardPad
  readonly property int barH: headerH + headerGap + thumbH + 2 * cardPad
  readonly property real barX: Math.max(8, (width - barW) / 2)
  readonly property real barY: Commons.Style.space(8)

  readonly property var hoveredSlot: slotAt(target?.x ?? -1, target?.y ?? -1)

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  function slotAt(x, y) {
    if (reserved?.length !== 4) return null
    return hitTestSlot(x - monitorX - reserved[0], y - monitorY - reserved[1])
  }

  function hitTestSlot(cx, cy) {
    if (cx < barX || cx > barX + barW || cy < barY || cy > barY + barH) return null
    const ty = barY + cardPad + headerH + headerGap
    if (cy < ty || cy > ty + thumbH) return null
    for (let i = 0; i < Windows.SNAP_LAYOUTS.length; i++) {
      const layout = Windows.SNAP_LAYOUTS[i]
      const tx = barX + cardPad + i * (thumbW + cardGap)
      if (cx >= tx && cx <= tx + thumbW) {
        for (let j = 0; j < layout.slots.length; j++) {
          const s = layout.slots[j]
          const sx = tx + s.x * thumbW
          const sy = ty + s.y * thumbH
          if (cx >= sx && cx <= sx + s.w * thumbW && cy >= sy && cy <= sy + s.h * thumbH) {
            return {
              layoutId: layout.id,
              slotIndex: j,
              zone: s.zone,
              ratio: s.ratio,
              companionZone: s.companionZone || "",
            }
          }
        }
      }
    }
    return null
  }

  function activeSlotLabel() {
    if (!hoveredSlot) return ""
    const base = strings.t("snap.zone." + hoveredSlot.zone)
    if (hoveredSlot.zone === "left" || hoveredSlot.zone === "right") {
      const pct = hoveredSlot.zone === "left"
        ? Math.round(hoveredSlot.ratio * 100)
        : Math.round((1 - hoveredSlot.ratio) * 100)
      return base + " · " + pct + "%"
    }
    return base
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
    border.color: barWindow.hoveredSlot ? Commons.Util.alpha(Commons.Color.accent, 0.7) : Commons.Color.popups.border

    Behavior on border.color {
      ColorAnimation { duration: Commons.Style.duration(120); easing.type: Easing.OutCubic }
    }

    Column {
      anchors.fill: parent
      anchors.margins: barWindow.cardPad
      spacing: barWindow.headerGap

      RowLayout {
        width: parent.width
        height: barWindow.headerH

        OverviewText {
          text: strings.t("snap.barTitle")
          font.pixelSize: Commons.Style.font.small
          font.bold: true
          opacity: 0.85
        }

        Item { Layout.fillWidth: true }

        OverviewText {
          visible: barWindow.hoveredSlot !== null
          text: barWindow.activeSlotLabel()
          font.pixelSize: Commons.Style.font.small
          font.bold: true
          color: Commons.Color.accent
        }
      }

      Row {
        spacing: barWindow.cardGap

        Repeater {
          model: Windows.SNAP_LAYOUTS

          Item {
            id: layoutThumb
            required property var modelData
            required property int index
            readonly property bool cardHovered: barWindow.hoveredSlot?.layoutId === layoutThumb.modelData.id
            width: barWindow.thumbW
            height: barWindow.thumbH

            Rectangle {
              anchors.fill: parent
              radius: Commons.Style.space(4)
              color: "transparent"
              border.width: 1
              border.color: layoutThumb.cardHovered
                ? Commons.Util.alpha(Commons.Color.accent, 0.55)
                : Commons.Util.alpha(Commons.Color.popups.border, 0.5)
            }

            Repeater {
              model: layoutThumb.modelData.slots

              Rectangle {
                required property var modelData
                required property int index
                readonly property bool active: layoutThumb.cardHovered
                                              && barWindow.hoveredSlot?.slotIndex === index
                x: modelData.x * (layoutThumb.width - 6) + 3 + (modelData.x > 0 ? 1 : 0)
                y: modelData.y * (layoutThumb.height - 6) + 3 + (modelData.y > 0 ? 1 : 0)
                width: Math.max(4, modelData.w * (layoutThumb.width - 6) - (modelData.x > 0 ? 1 : 0) - (modelData.x + modelData.w < 1 ? 1 : 0))
                height: Math.max(4, modelData.h * (layoutThumb.height - 6) - (modelData.y > 0 ? 1 : 0) - (modelData.y + modelData.h < 1 ? 1 : 0))
                radius: Commons.Style.space(3)
                color: active ? Commons.Util.alpha(Commons.Color.accent, 0.48) : Commons.Style.normalFill
                border.width: active ? 2 : 1
                border.color: active ? Commons.Color.accent : Commons.Util.alpha(Commons.Color.popups.text, 0.32)

                Behavior on color {
                  ColorAnimation { duration: Commons.Style.duration(110); easing.type: Easing.OutCubic }
                }
                Behavior on border.color {
                  ColorAnimation { duration: Commons.Style.duration(110); easing.type: Easing.OutCubic }
                }
              }
            }
          }
        }
      }
    }
  }
}
