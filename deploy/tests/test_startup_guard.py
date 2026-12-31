import configparser
import json
import shlex
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from deploy.verify_static_assets import audit_http, audit_tree


class StartupGuardSecurityTests(TestCase):
    def test_proxy_headers_are_restricted_to_loopback_checks(self):
        with self.assertRaises(ValueError):
            audit_http(Path("."), [], "https://example.com", proxy_host="e187.tw")
        with self.assertRaises(ValueError):
            audit_http(Path("."), [], "http://127.0.0.1", proxy_host="bad\r\nheader")

    def test_loopback_check_sends_expected_proxy_headers_and_verifies_content(self):
        seen = {}
        body = b"body {}"

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                seen.update(dict(self.headers))
                self.send_response(200)
                self.send_header("Content-Type", "text/css")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with TemporaryDirectory() as folder:
                (Path(folder) / "asset.css").write_bytes(body)
                failures = audit_http(
                    Path(folder),
                    ["asset.css"],
                    f"http://127.0.0.1:{server.server_port}",
                    proxy_host="e187.tw",
                )
            self.assertFalse(failures)
            self.assertEqual(seen["Host"], "e187.tw")
            self.assertEqual(seen["X-Forwarded-Proto"], "https")
        finally:
            server.shutdown()
            server.server_close()
            thread.join()

    def test_service_runs_guard_unprivileged_with_isolated_system_python(self):
        unit = Path(__file__).resolve().parents[1] / "systemd/semi-e187-backend.service"
        config = configparser.ConfigParser(interpolation=None)
        config.read(unit, encoding="utf-8")
        service = config["Service"]
        self.assertEqual(service["User"], "deploy")
        command = shlex.split(service["ExecStartPre"])
        self.assertEqual(command[:3], ["/usr/bin/python3", "-I", "-S"])
        self.assertEqual(
            command[3], "/usr/local/libexec/semi-e187/verify_static_assets.py"
        )
        self.assertNotIn("--reader", command)
        self.assertNotIn("+", service["ExecStartPre"])

    def test_reader_check_uses_absolute_tools_and_isolated_python(self):
        with TemporaryDirectory() as folder:
            with patch(
                "deploy.verify_static_assets.subprocess.run",
                return_value=SimpleNamespace(returncode=0, stdout="[]"),
            ) as run:
                _, failures, _ = audit_tree(folder, reader="www-data")
            self.assertFalse(failures)
            command = run.call_args.args[0]
            self.assertEqual(command[0], "/usr/sbin/runuser")
            python = command.index("/usr/bin/python3")
            self.assertEqual(command[python + 1 : python + 4], ["-I", "-S", "-c"])
            self.assertEqual(
                json.loads(run.call_args.kwargs["input"]), [[folder, True]]
            )
