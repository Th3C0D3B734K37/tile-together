import QtQuick
import qs.Commons as Commons

Text {
  property bool compact: false

  textFormat: Text.PlainText
  elide: Text.ElideRight
  color: Commons.Color.popups.text
  font.family: Commons.Style.font.family
  font.pixelSize: compact ? (Commons.Style.font.bodySmall ?? Commons.Style.font.body) : Commons.Style.font.body
}
