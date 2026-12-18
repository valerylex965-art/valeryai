/** Bridge starter files offered for download in the vault. */
export const BRIDGE_FILES = [
  {
    filename: "pc_sovereign_bridge.py",
    label: "PC bridge",
    mime: "text/x-python",
    content: `#!/usr/bin/env python3
"""APEX SOVEREIGN OS - PC bridge.

Run on your computer:  python pc_sovereign_bridge.py --token YOUR_SECRET
Listens on this computer only (127.0.0.1) and accepts a short list of safe actions.
"""
import argparse
import json
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

TOKEN = ""


def run_action(action, payload):
    if action == "ping":
        return {"ok": True, "message": "PC bridge online"}
    if action == "open_url":
        url = str(payload.get("url", ""))
        if not url.startswith(("http://", "https://")):
            return {"ok": False, "message": "Only web links are allowed"}
        webbrowser.open(url)
        return {"ok": True, "message": "Opened " + url}
    if action == "list_downloads":
        folder = Path.home() / "Downloads"
        names = sorted(p.name for p in folder.iterdir())[:200] if folder.exists() else []
        return {"ok": True, "files": names}
    return {"ok": False, "message": "Unknown action"}


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.headers.get("Authorization") != "Bearer " + TOKEN:
            self.send_response(401)
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length", "0"))
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            payload = {}
        body = json.dumps(run_action(payload.get("action"), payload)).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--token", required=True)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    TOKEN = args.token
    print("APEX PC bridge listening on http://127.0.0.1:%d" % args.port)
    HTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
`,
  },
  {
    filename: "android_tasker_bridge.json",
    label: "Android Tasker bridge",
    mime: "application/json",
    content: JSON.stringify(
      {
        name: "APEX Sovereign Android Bridge",
        note: "Reference profile. Recreate these tasks in Tasker with an HTTP Request event, and replace YOUR_SECRET.",
        listen: { method: "POST", path: "/apex", header: "Authorization: Bearer YOUR_SECRET" },
        tasks: [
          { command: "ping", action: "Flash", text: "APEX bridge online" },
          { command: "locate", action: "Get Location v2", reply: "%gl_coordinates" },
          { command: "bluetooth_on", action: "Bluetooth", set: "On" },
          { command: "open_downloads", action: "Launch App", app: "Files" },
        ],
      },
      null,
      2,
    ),
  },
  {
    filename: "car_esp32_relay.ino",
    label: "Car ESP32 relay",
    mime: "text/plain",
    content: `// APEX SOVEREIGN OS - car relay for ESP32.
// Fill in your Wi-Fi and secret, wire the relays, then paste
// http://<esp32-address>/command as the relay address in the vault.
#include <WiFi.h>
#include <WebServer.h>

const char* WIFI_NAME = "YOUR_WIFI";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SECRET = "YOUR_SECRET";

const int PIN_START = 25;
const int PIN_LOCK = 26;
const int PIN_UNLOCK = 27;

WebServer server(80);

void pulse(int pin, int ms) {
  digitalWrite(pin, HIGH);
  delay(ms);
  digitalWrite(pin, LOW);
}

void handleCommand() {
  if (server.header("Authorization") != String("Bearer ") + SECRET) {
    server.send(401, "application/json", "{\\"ok\\":false}");
    return;
  }
  String body = server.arg("plain");
  if (body.indexOf("\\"start\\"") >= 0) pulse(PIN_START, 1200);
  else if (body.indexOf("\\"unlock\\"") >= 0) pulse(PIN_UNLOCK, 400);
  else if (body.indexOf("\\"lock\\"") >= 0) pulse(PIN_LOCK, 400);
  server.send(200, "application/json", "{\\"ok\\":true}");
}

void setup() {
  pinMode(PIN_START, OUTPUT);
  pinMode(PIN_LOCK, OUTPUT);
  pinMode(PIN_UNLOCK, OUTPUT);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) delay(300);
  const char* keep[] = {"Authorization"};
  server.collectHeaders(keep, 1);
  server.on("/command", HTTP_POST, handleCommand);
  server.begin();
}

void loop() {
  server.handleClient();
}
`,
  },
] as const;
