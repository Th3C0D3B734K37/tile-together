import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Commons as Commons

PanelWindow {
  id: handle
  required property var target
  signal moved(int delta)
  readonly property bool across: target?.axis === "x"

  screen: Quickshell.screens.find(output => output.name === target?.output) || null
  color: "transparent"
  anchors { top: true; left: true; right: true; bottom: true }
  exclusionMode: ExclusionMode.Ignore
  exclusiveZone: 0
  mask: Region { item: grip }
  WlrLayershell.layer: WlrLayer.Top
  WlrLayershell.namespace: "omarchy-tile-together-divider"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

  MouseArea {
    id: grip
    property real start: 0
    property int delta: 0
    x: handle.target?.x ?? 0
    y: handle.target?.y ?? 0
    width: handle.target?.width ?? 0
    height: handle.target?.height ?? 0
    acceptedButtons: Qt.LeftButton
    hoverEnabled: true
    cursorShape: handle.across ? Qt.SizeHorCursor : Qt.SizeVerCursor

    onPressed: mouse => {
      start = handle.across ? mouse.x : mouse.y
      delta = 0
    }
    onPositionChanged: mouse => {
      if (!pressed || !handle.target) return
      const requested = Math.round((handle.across ? mouse.x : mouse.y) - start)
      delta = Math.max(handle.target.low - handle.target.at,
                       Math.min(handle.target.high - handle.target.at, requested))
    }
    onReleased: {
      const movement = delta
      delta = 0
      if (Math.abs(movement) >= 2) handle.moved(movement)
    }
    onCanceled: delta = 0
  }

  Rectangle {
    visible: grip.width > 0 && grip.height > 0
    width: handle.across ? Math.min(2, grip.width) : Math.min(grip.pressed ? 72 : 28, grip.width)
    height: handle.across ? Math.min(grip.pressed ? 72 : 28, grip.height) : Math.min(2, grip.height)
    x: grip.x + Math.floor((grip.width - width) / 2) + (handle.across ? grip.delta : 0)
    y: grip.y + Math.floor((grip.height - height) / 2) + (handle.across ? 0 : grip.delta)
    color: Commons.Color.accent
    opacity: grip.containsMouse || grip.pressed ? 0.95 : 0.40
  }
}
