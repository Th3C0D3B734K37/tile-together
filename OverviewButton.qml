import QtQuick
import qs.Commons as Commons

FocusScope {
  id: root
  signal clicked()
  property string text: ""
  implicitWidth: label.implicitWidth + Commons.Style.space(24)
  implicitHeight: label.implicitHeight + Commons.Style.space(14)
  opacity: enabled ? 1 : 0.45

  Rectangle {
    anchors.fill: parent
    radius: Math.min(Commons.Style.cornerRadius, Commons.Style.space(4))
    color: pointer.pressed ? Commons.Style.pressedFill : pointer.containsMouse ? Commons.Style.hoverFill : Commons.Style.normalFill
    border.width: root.activeFocus ? 2 : 1
    border.color: Commons.Util.alpha(Commons.Color.accent, root.activeFocus ? 0.80 : 0.32)
  }

  OverviewText {
    id: label
    anchors.centerIn: parent
    text: root.text
  }

  MouseArea {
    id: pointer
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }

  Accessible.role: Accessible.Button
  Accessible.name: text
  Accessible.onPressAction: if (root.enabled) root.clicked()
}
