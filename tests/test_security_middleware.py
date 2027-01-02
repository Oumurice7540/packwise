import asyncio
import unittest

import server


async def _call_asgi(method: str, path: str, headers: dict[str, str], body: bytes = b""):
    raw_headers = [(k.lower().encode(), v.encode()) for k, v in headers.items()]
    raw_headers.append((b"host", b"127.0.0.1:8765"))
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": raw_headers,
        "client": ("127.0.0.1", 50000),
        "server": ("127.0.0.1", 8765),
    }
    sent = False

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.disconnect"}

    status = None
    resp_headers = {}
    resp_body = bytearray()

    async def send(message):
        nonlocal status
        if message["type"] == "http.response.start":
            status = message["status"]
            resp_headers.update({k.decode().lower(): v.decode() for k, v in message["headers"]})
        elif message["type"] == "http.response.body":
            resp_body.extend(message.get("body", b""))

    await server.app(scope, receive, send)
    return status, resp_headers, bytes(resp_body)


class SecurityMiddlewareTests(unittest.TestCase):
    def test_security_headers_on_root(self):
        status, headers, _ = asyncio.run(_call_asgi("GET", "/", {}))
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(headers.get("x-frame-options"), "DENY")
        self.assertEqual(headers.get("referrer-policy"), "no-referrer")

    def test_calibrate_blocks_cross_origin_and_cross_site(self):
        status1, _, _ = asyncio.run(
            _call_asgi("POST", "/api/calibrate", {"origin": "https://evil.example", "content-type": "application/json"}, b"{}")
        )
        self.assertEqual(status1, 403)
        status2, _, _ = asyncio.run(
            _call_asgi("POST", "/api/calibrate", {"sec-fetch-site": "cross-site", "content-type": "application/json"}, b"{}")
        )
        self.assertEqual(status2, 403)


if __name__ == "__main__":
    unittest.main()
