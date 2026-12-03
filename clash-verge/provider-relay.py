"""Serve ClaudeVPS to Mihomo without exposing the upstream subscription URL."""

from http.client import HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
import winreg


HOST = "127.0.0.1"
PORT = 8765
PROVIDER_PATH = "/providers/ClaudeVPS.yaml"
MAX_BYTES = 8 * 1024 * 1024


def provider_url():
    # PowerToys updates HKCU, not the environment snapshot of a running process.
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as key:
        try:
            value, kind = winreg.QueryValueEx(key, "CLAUDE_VPS_URL")
        except FileNotFoundError:
            value, kind = os.getenv("CLAUDE_VPS_URL", ""), None
    if kind == winreg.REG_EXPAND_SZ:
        value = winreg.ExpandEnvironmentStrings(value)
    if not isinstance(value, str):
        raise ValueError("CLAUDE_VPS_URL must be a string")
    parsed = urlsplit(value)
    if parsed.scheme != "https" or not parsed.hostname or any(c.isspace() for c in value):
        raise ValueError("CLAUDE_VPS_URL must be an HTTPS URL")
    return value


class HTTPSRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlsplit(newurl).scheme != "https":
            raise ValueError("non-HTTPS redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


# Use direct access, even when Verge has set a system proxy.
UPSTREAM = build_opener(ProxyHandler({}), HTTPSRedirects())


class ProviderHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # Do not record subscription data or URLs.
        pass

    def do_GET(self):
        # Refuse browser DNS rebinding to the loopback endpoint.
        if self.headers.get("Host") != f"{HOST}:{PORT}":
            self.send_error(403)
            return
        if self.path == "/healthz":
            self.reply(b"clash-config-provider-relay", "text/plain")
            return
        if self.path != PROVIDER_PATH:
            self.send_error(404)
            return

        try:
            request = Request(provider_url(), headers={"User-Agent": "mihomo"})
            with UPSTREAM.open(request, timeout=15) as upstream:
                if upstream.status != 200:
                    raise ValueError("unexpected status")
                data = upstream.read(MAX_BYTES + 1)
            if not data or len(data) > MAX_BYTES:
                raise ValueError("unexpected body size")
        except (OSError, ValueError, HTTPException):
            self.send_error(502, "ClaudeVPS upstream unavailable or invalid")
            return
        self.reply(data, "application/yaml")

    def reply(self, data, content_type):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    with ThreadingHTTPServer((HOST, PORT), ProviderHandler) as server:
        server.serve_forever()
