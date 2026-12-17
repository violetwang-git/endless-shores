#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TerraTrace 3D 地球旅行足迹 — 本地多线程静态预览服务器
默认监听: http://127.0.0.1:8080
"""
import argparse
import functools
import http.server
import mimetypes
import os
import sys
import webbrowser
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("application/geo+json", ".geojson")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/svg+xml", ".svg")


class TerraTraceHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-cache, must-revalidate")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stdout.write(f"[TerraTrace] {self.address_string()} - {fmt % args}\n")
        sys.stdout.flush()


def main():
    parser = argparse.ArgumentParser(description="TerraTrace Local Preview Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address")
    parser.add_argument("--port", type=int, default=8765, help="Preferred bind port")
    parser.add_argument("--open", action="store_true", help="Open browser automatically")
    args = parser.parse_args()

    os.chdir(ROOT_DIR)
    handler = functools.partial(TerraTraceHandler, directory=str(ROOT_DIR))

    server = None
    bound_port = args.port
    for candidate in range(args.port, args.port + 35):
        try:
            server = http.server.ThreadingHTTPServer((args.host, candidate), handler)
            bound_port = candidate
            break
        except OSError:
            continue

    if server is None:
        server = http.server.ThreadingHTTPServer((args.host, 0), handler)
        bound_port = server.server_address[1]

    url = f"http://{args.host}:{bound_port}"
    print("=" * 56)
    print(f"  TerraTrace 3D 地球足迹服务已启动: {url}")
    print(f"  项目根目录: {ROOT_DIR}")
    print("  按 Ctrl+C 停止服务")
    print("=" * 56)
    sys.stdout.flush()

    if args.open:
        try:
            webbrowser.open(url)
        except Exception:
            pass

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n正在关闭服务...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
