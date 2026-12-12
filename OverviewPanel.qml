import QtQuick
import QtQuick.Controls as Controls
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.Commons as Commons
import "Windows.js" as Windows

PanelWindow {
  id: panel
  required property var controller
  readonly property bool choosing: controller.mode === "snap"
  readonly property bool switching: controller.mode === "switch"
  readonly property var area: choosing
    ? Windows.zoneFraction(controller.snapChoice?.partnerZone, controller.snapChoice?.ratio)
    : { fx: 0, fy: 0, fw: 1, fh: 1 }
  readonly property int spacing: Commons.Style.space(10)

  screen: controller.screenForOutput
  color: "transparent"
  mask: Region { item: panel.choosing ? companionSurface : card }
  anchors { top: true; right: true; bottom: true; left: true }
  exclusionMode: ExclusionMode.Normal
  exclusiveZone: 0
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "omarchy-tile-together"
  WlrLayershell.keyboardFocus: panel.choosing ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  Item {
    anchors.fill: parent
    focus: panel.choosing

    Keys.onPressed: function(event) {
      if (panel.switching) return
      const controller = panel.controller
      switch (event.key) {
      case Qt.Key_Escape:
        controller.dismiss()
        break
      case Qt.Key_Tab:
      case Qt.Key_Backtab:
        controller.selectRelative(event.key === Qt.Key_Backtab || (event.modifiers & Qt.ShiftModifier) ? -1 : 1)
        break
      case Qt.Key_Left:
      case Qt.Key_Right: {
        const forward = (event.key === Qt.Key_Right) !== Commons.I18n.rightToLeft
        controller.selectRelative(forward ? 1 : -1)
        break
      }
      case Qt.Key_Up:
      case Qt.Key_Down:
        controller.selectRelative(event.key === Qt.Key_Down ? grid.columns : -grid.columns)
        break
      case Qt.Key_Z:
        if (!(event.modifiers & Qt.ControlModifier)) return
        controller.undoSnap()
        break
      case Qt.Key_Return:
      case Qt.Key_Enter:
        controller.activate(controller.selected)
        break
      default:
        return
      }
      event.accepted = true
    }

    Rectangle {
      id: companionSurface
      x: panel.area.fx * parent.width
      y: panel.area.fy * parent.height
      width: panel.area.fw * parent.width
      height: panel.area.fh * parent.height
      color: Commons.Util.alpha(Commons.Color.background, panel.choosing ? 0.25 : 0.45)
      MouseArea {
        anchors.fill: parent
        enabled: !panel.switching
        onPressed: function(mouse) {
          const point = mapToItem(card, mouse.x, mouse.y)
          mouse.accepted = point.x < 0 || point.x >= card.width || point.y < 0 || point.y >= card.height
        }
        onClicked: panel.controller.dismiss()
      }
    }

    Rectangle {
      id: card
      readonly property real areaWidth: panel.area.fw * parent.width
      readonly property real areaHeight: panel.area.fh * parent.height
      x: panel.area.fx * parent.width + (areaWidth - width) / 2
      y: panel.area.fy * parent.height + (areaHeight - height) / 2
      width: Math.max(1, Math.min(areaWidth - 2 * panel.spacing, Commons.Style.space(Math.max(260, Math.min(1060, grid.count * 204 + 44)))))
      height: Math.max(1, Math.min(areaHeight - 2 * panel.spacing, contents.implicitHeight + 4 * panel.spacing))
      radius: Commons.Style.cornerRadius
      color: Commons.Color.popups.background
      border.width: 1
      border.color: Commons.Color.popups.border

      ColumnLayout {
        id: contents
        anchors.fill: parent
        anchors.margins: 2 * panel.spacing
        spacing: panel.spacing

        OverviewText {
          Layout.fillWidth: true
          visible: panel.choosing
          font.pixelSize: Commons.Style.font.bodySmall
          font.bold: true
          color: Commons.Color.accent
          text: {
            const partnerZone = panel.controller.snapChoice?.partnerZone || "right"
            return strings.t("snap.assistTitle").arg(strings.t("snap.zone." + partnerZone))
          }
        }

        GridView {
          id: grid
          Layout.fillWidth: true
          Layout.fillHeight: true
          Layout.minimumHeight: Commons.Style.space(62)
          Layout.preferredHeight: Math.min(3, Math.max(1, Math.ceil(count / columns))) * cellHeight
          readonly property int columns: Math.max(1, Math.floor(width / Commons.Style.space(192)))
          cellWidth: width / columns
          cellHeight: Commons.Style.space(126)
          clip: true
          boundsBehavior: Flickable.StopAtBounds
          model: panel.controller.addresses
          currentIndex: panel.controller.addresses.indexOf(panel.controller.selected)
          onCurrentIndexChanged: if (currentIndex >= 0) positionViewAtIndex(currentIndex, GridView.Contain)

          Controls.ScrollBar.vertical: Controls.ScrollBar { policy: Controls.ScrollBar.AsNeeded }

          OverviewText {
            anchors.centerIn: parent
            visible: grid.count === 0
            text: strings.t("snap.empty")
          }

          delegate: Item {
            id: tile
            required property string modelData
            readonly property var entry: panel.controller.displayRow(modelData)
            readonly property bool chosen: panel.controller.selected === modelData
            readonly property string title: entry?.title || strings.t("window.untitled")
            readonly property string displayTitle: entry?.pane ? strings.t("window.herdrPane").arg(title).arg(entry.pane) : title
            width: grid.cellWidth
            height: grid.cellHeight

            Rectangle {
              anchors.fill: parent
              anchors.margins: 3
              radius: Math.min(Commons.Style.cornerRadius, Commons.Style.space(6))
              border.width: tile.chosen ? 2 : 1
              border.color: Commons.Util.alpha(Commons.Color.accent, tile.chosen ? 0.95 : 0.24)
              color: tile.chosen ? Commons.Util.alpha(Commons.Color.accent, 0.17) : Commons.Style.normalFill

              Behavior on color {
                ColorAnimation { duration: Commons.Style.duration(90); easing.type: Easing.OutCubic }
              }
              Behavior on border.color {
                ColorAnimation { duration: Commons.Style.duration(90); easing.type: Easing.OutCubic }
              }

              ColumnLayout {
                anchors.fill: parent
                anchors.margins: Commons.Style.space(7)
                spacing: Commons.Style.space(4)

                Item {
                  id: windowCard
                  Layout.fillWidth: true
                  Layout.fillHeight: true
                  implicitHeight: previewColumn.implicitHeight

                  ColumnLayout {
                    id: previewColumn
                    anchors.fill: parent
                    spacing: Commons.Style.space(4)

                    Rectangle {
                      id: thumbnail
                      Layout.fillWidth: true
                      Layout.fillHeight: true
                      color: Commons.Util.alpha(Commons.Color.background, 0.72)
                      radius: Math.min(Commons.Style.cornerRadius, Commons.Style.space(4))
                      clip: true

                      Image {
                        id: appIcon
                        anchors.centerIn: parent
                        width: Commons.Style.space(30)
                        height: width
                        opacity: 0.72
                        visible: !capture.hasContent && status === Image.Ready
                        source: {
                          if (capture.hasContent) return ""
                          const app = tile.entry?.app || ""
                          const entry = DesktopEntries.heuristicLookup(app)
                          const library = panel.controller.shell?.appLibrary
                          return entry && library ? library.iconSource(entry.icon) : ""
                        }
                      }

                      OverviewText {
                        anchors.centerIn: parent
                        text: tile.entry?.pane ? "" : "▣"
                        font.pixelSize: Commons.Style.space(26)
                        opacity: 0.78
                        color: tile.entry?.pane ? Commons.Color.accent : Commons.Color.popups.text
                        visible: !capture.hasContent && appIcon.status !== Image.Ready
                      }

                      ScreencopyView {
                        id: capture
                        anchors.centerIn: parent
                        width: implicitWidth
                        height: implicitHeight
                        captureSource: tile.entry?.capture || null
                        constraintSize: Qt.size(Math.max(1, thumbnail.width), Math.max(1, thumbnail.height))
                        opacity: tile.entry?.minimized ? 0.50 : 1
                      }

                      Rectangle {
                        anchors.left: parent.left
                        anchors.bottom: parent.bottom
                        anchors.margins: Commons.Style.space(4)
                        visible: !!tile.entry?.pane
                        width: paneBadgeLabel.implicitWidth + Commons.Style.space(8)
                        height: paneBadgeLabel.implicitHeight + Commons.Style.space(3)
                        radius: Commons.Style.space(3)
                        color: Commons.Color.popups.background
                        border.color: Commons.Util.alpha(Commons.Color.accent, 0.65)
                        border.width: 1

                        OverviewText {
                          id: paneBadgeLabel
                          anchors.centerIn: parent
                          font.pixelSize: Commons.Style.font.bodySmall
                          color: Commons.Color.accent
                          text: strings.t("window.herdrBadge").arg(tile.entry?.pane || "")
                        }
                      }

                      Rectangle {
                        anchors.right: parent.right
                        anchors.bottom: parent.bottom
                        anchors.margins: Commons.Style.space(4)
                        visible: tile.entry?.minimized === true
                        width: minimizedLabel.implicitWidth + Commons.Style.space(10)
                        height: minimizedLabel.implicitHeight + Commons.Style.space(4)
                        radius: Commons.Style.space(3)
                        color: Commons.Color.popups.background
                        border.color: Commons.Color.popups.border

                        OverviewText {
                          id: minimizedLabel
                          anchors.centerIn: parent
                          font.pixelSize: Commons.Style.font.bodySmall
                          text: strings.t("window.minimized")
                        }
                      }
                    }

                    OverviewText {
                      Layout.fillWidth: true
                      font.bold: tile.chosen
                      text: tile.displayTitle
                    }
                  }

                  Accessible.role: Accessible.Button
                  Accessible.name: tile.entry?.minimized ? strings.t("window.minimizedName").arg(tile.displayTitle) : tile.displayTitle
                  Accessible.onPressAction: panel.controller.activate(tile.modelData)
                  TapHandler { onTapped: panel.controller.activate(tile.modelData) }
                }

              }
            }
          }
        }

        OverviewText {
          Layout.fillWidth: true
          visible: !!panel.controller.errorKey
          text: strings.t(panel.controller.errorKey)
          color: Commons.Color.warning
        }

        OverviewButton {
          Layout.alignment: Qt.AlignRight
          visible: panel.choosing
          text: strings.t("snap.skip")
          enabled: !panel.controller.busy
          onClicked: panel.controller.dismiss()
        }
      }
    }
  }
}
