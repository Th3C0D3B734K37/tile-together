import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Commons as Commons

PanelWindow {
  id: preview
  required property var target

  screen: Quickshell.screens.find(output => output.name === target?.output) || null
  color: "transparent"
  anchors { top: true; left: true; right: true; bottom: true }
  exclusionMode: ExclusionMode.Ignore
  exclusiveZone: 0
  mask: Region {}
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "omarchy-tile-together-preview"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

  Repeater {
    model: preview.target?.frames || []
    Rectangle {
      required property var modelData
      x: modelData[0]
      y: modelData[1]
      width: modelData[2]
      height: modelData[3]
      color: Commons.Util.alpha(Commons.Color.accent, 0.18)
      border.color: Commons.Color.accent
      border.width: 2
      radius: Commons.Style.cornerRadius
    }
  }
}
