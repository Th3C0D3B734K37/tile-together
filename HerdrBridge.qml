import QtQuick
import Quickshell
import Quickshell.Io
import "Windows.js" as Windows

Item {
  id: bridge

  readonly property string configHome: Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config"
  readonly property string socketPath: Quickshell.env("TILE_TOGETHER_HERDR_SOCKET") || configHome + "/herdr/herdr.sock"
  property int sequence: 0
  property string requestId: ""
  property string request: ""
  property var callback: null

  function send(method, params, done, timeoutMs) {
    cancel()
    requestId = "tile-together:" + (++sequence)
    request = JSON.stringify({ id: requestId, method, params }) + "\n"
    callback = done
    deadline.interval = timeoutMs || 120
    deadline.restart()
    socket.connected = true
  }

  function listPanes(done) {
    send("pane.list", {}, done, 80)
  }

  function focusPane(pane, terminal, done) {
    if (!terminal) {
      done(null)
      return
    }
    // Herdr 0.9.5 handles one API request per connection. Recheck the
    // terminal identity before asking a fresh connection to focus a pane.
    send("pane.get", { pane_id: pane }, current => {
      if (!Windows.isSamePane(current?.pane, pane, terminal)) {
        done(null)
        return
      }
      send("pane.focus", { pane_id: pane }, result => {
        done(Windows.isSamePane(result?.pane, pane, terminal) ? result : null)
      })
    })
  }

  function cancel() {
    callback = null
    requestId = ""
    request = ""
    deadline.stop()
    socket.connected = false
  }

  function finish(result) {
    const done = callback
    cancel()
    if (done) done(result)
  }

  Socket {
    id: socket
    path: bridge.socketPath
    onConnectionStateChanged: {
      if (connected && bridge.request) {
        write(bridge.request)
        flush()
      } else if (!connected && bridge.callback) {
        bridge.finish(null)
      }
    }
    onError: if (bridge.callback) bridge.finish(null)
    parser: SplitParser {
      onRead: line => {
        if (!bridge.callback) return
        if (line.length > 2097152) {
          bridge.finish(null)
          return
        }
        try {
          const response = JSON.parse(line)
          if (response.id === bridge.requestId) bridge.finish(response.result || null)
        } catch (error) {
          bridge.finish(null)
        }
      }
    }
  }

  Timer {
    id: deadline
    interval: 200
    onTriggered: bridge.finish(null)
  }
}
