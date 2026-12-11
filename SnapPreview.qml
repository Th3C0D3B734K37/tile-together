import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Commons as Commons
import "Windows.js" as Windows

PanelWindow {
  id: preview
  required property var target
  readonly property int inset: Commons.Style.space(8)
  readonly property string zone: target?.zone || target?.side || "left"
  readonly property real splitRatio: Windows.clampSplitRatio(target?.ratio)
  readonly property var frac: Windows.zoneFraction(zone, splitRatio) || { fx: 0, fy: 0, fw: 0.5, fh: 1 }

  screen: Quickshell.screens.find(output => output.name === target?.output) || null
  color: "transparent"
  anchors { top: true; left: true; right: true; bottom: true }
  exclusionMode: ExclusionMode.Normal
  exclusiveZone: 0
  mask: Region {}
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "omarchy-tile-together-preview"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

  Rectangle {
    readonly property real workW: Math.max(1, parent.width - 2 * preview.inset)
    readonly property real workH: Math.max(1, parent.height - 2 * preview.inset)
    readonly property real gap: Commons.Style.space(4)

    x: preview.inset + workW * preview.frac.fx + (preview.frac.fx > 0 ? gap : 0)
    y: preview.inset + workH * preview.frac.fy + (preview.frac.fy > 0 ? gap : 0)
    width: Math.max(1, workW * preview.frac.fw - (preview.frac.fx > 0 ? gap : 0) - (preview.frac.fx + preview.frac.fw < 1 ? gap : 0))
    height: Math.max(1, workH * preview.frac.fh - (preview.frac.fy > 0 ? gap : 0) - (preview.frac.fy + preview.frac.fh < 1 ? gap : 0))
    color: Commons.Util.alpha(Commons.Color.accent, 0.18)
    border.color: Commons.Color.accent
    border.width: 2
    radius: Commons.Style.cornerRadius

    Behavior on x { NumberAnimation { duration: Commons.Style.duration(110); easing.type: Easing.OutCubic } }
    Behavior on y { NumberAnimation { duration: Commons.Style.duration(110); easing.type: Easing.OutCubic } }
    Behavior on width { NumberAnimation { duration: Commons.Style.duration(110); easing.type: Easing.OutCubic } }
    Behavior on height { NumberAnimation { duration: Commons.Style.duration(110); easing.type: Easing.OutCubic } }
  }
}
