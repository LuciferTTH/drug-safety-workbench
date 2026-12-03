"""Serve the local prototype. A configured Notion connection reads one data source."""

import argparse
import getpass
from http.client import HTTPSConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
from urllib.parse import urlencode, urlsplit
from uuid import UUID
import warnings


DIST = Path(__file__).resolve().parent / "docs"
NOTION_VERSION = "2026-12-01"
FIELDS = (
    "子项目", "子项目编号", "父项目编号", "状态", "负责人", "目标日期",
    "实质进展", "下一步", "验收或阻塞依据", "预期交付物",
)
REQUIRED_FIELDS = FIELDS[:3]
FILE_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
}
MAX_API_BYTES = 5_000_000
MAX_ROWS = 500


class NotionError(Exception):
    pass


def read_property(prop):
    kind = prop.get("type")
    value = prop.get(kind)
    if kind in ("title", "rich_text"):
        return "".join(part.get("plain_text", "") for part in value or [])
    if kind in ("status", "select"):
        return (value or {}).get("name", "")
    if kind == "people":
        return "、".join(person["name"] for person in value or [] if person.get("name"))
    if kind == "date":
        return (value or {}).get("start", "")[:10]
    return ""


def query_page(source_id, token, cursor):
    parameters = urlencode([("filter_properties", name) for name in FIELDS])
    path = f"/v1/data_sources/{source_id}/query?{parameters}"
    payload = {"result_type": "page", "page_size": 100}
    if cursor:
        payload["start_cursor"] = cursor
    headers = {
        "Authorization": f"Bearer {token}",
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
    }
    connection = HTTPSConnection("api.notion.com", timeout=12)
    try:
        connection.request("POST", path, json.dumps(payload).encode("utf-8"), headers)
        response = connection.getresponse()
        messages = {
            401: "Notion 访问令牌无效或已失效。",
            403: "Notion 连接需要读取内容的权限。",
            404: "未找到数据源。请检查数据源 ID，以及所在数据库是否已授权给连接。",
            429: "Notion 暂时限制读取频率，请稍后重试。",
        }
        if response.status != 200:
            raise NotionError(messages.get(response.status, f"Notion 暂时无法读取（HTTP {response.status}）。"))
        raw = response.read(MAX_API_BYTES + 1)
        if len(raw) > MAX_API_BYTES:
            raise NotionError("返回的项目字段过长。请在 Notion 中缩小此数据源的范围。")
        return json.loads(raw)
    except (OSError, HTTPException, ValueError) as error:
        raise NotionError("与 Notion 的连接中断或响应无法读取，请重试。") from error
    finally:
        connection.close()


def read_source(source_id, token):
    rows = []
    cursor = None
    visited = set()
    for _ in range(20):
        listing = query_page(source_id, token, cursor)
        if not isinstance(listing, dict) or not isinstance(listing.get("results"), list):
            raise NotionError("Notion 返回的数据格式异常。")
        for page in listing["results"]:
            if page.get("object") != "page" or page.get("in_trash") or page.get("archived"):
                continue
            properties = page.get("properties", {})
            if not all(name in properties for name in REQUIRED_FIELDS):
                raise NotionError("请在 Notion 中保留「子项目」「子项目编号」「父项目编号」三列。")
            rows.append({
                name: read_property(properties[name]) for name in FIELDS if name in properties
            })
            if len(rows) > MAX_ROWS:
                raise NotionError("数据源超过 500 条子项目，请按研究部分拆分。")
        if not listing.get("has_more"):
            return rows
        cursor = listing.get("next_cursor")
        if not isinstance(cursor, str) or not cursor or cursor in visited:
            break
        visited.add(cursor)
    raise NotionError("Notion 分页没有完整返回。请缩小数据源范围后重试。")


class PreviewHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        address = self.server.server_address[1]
        hosts = {f"127.0.0.1:{address}", f"localhost:{address}"}
        if self.headers.get("Host") not in hosts:
            self.send_error(400)
            return
        path = urlsplit(self.path).path
        if path == "/api/notion/items":
            self.read_notion()
            return
        if path == "/":
            path = "/index.html"
        if not re.fullmatch(r"/[a-z0-9-]+\.(html|css|js)", path):
            self.send_error(404)
            return
        file = DIST / path[1:]
        if not file.is_file():
            self.send_error(404)
            return
        self.send_bytes(200, FILE_TYPES[file.suffix], file.read_bytes())

    def read_notion(self):
        if self.headers.get("X-Research-Workspace") != "1" or self.headers.get("Sec-Fetch-Site") not in (None, "same-origin"):
            self.send_json(403, {"error": "请从本地工作台发起读取。"})
            return
        if not self.server.source_id:
            self.send_json(503, {"error": "本地预览尚未配置 Notion 数据源。可以先选择 CSV 文件导入。"})
            return
        try:
            rows = read_source(self.server.source_id, self.server.notion_token)
            self.send_json(200, {"rows": rows})
        except NotionError as error:
            self.send_json(502, {"error": str(error)})
        except (AttributeError, KeyError, TypeError):
            self.send_json(502, {"error": "Notion 返回的属性格式异常。请检查数据源列的类型。"})

    def send_json(self, status, data):
        self.send_bytes(status, "application/json; charset=utf-8", json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def send_bytes(self, status, content_type, content):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765, help="Local browser port")
    parser.add_argument("--notion-source", type=UUID, help="Notion data source ID for the optional read-only connection")
    args = parser.parse_args()
    token = ""
    if args.notion_source:
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            try:
                token = getpass.getpass("Notion token: ").strip()
            except getpass.GetPassWarning:
                parser.error("Open an interactive terminal that supports hidden input for the Notion token.")
        if not token or re.search(r"\s", token):
            parser.error("Enter a valid Notion token.")
    with ThreadingHTTPServer(("127.0.0.1", args.port), PreviewHandler) as server:
        server.source_id = args.notion_source
        server.notion_token = token
        print(f"Local URL: http://127.0.0.1:{server.server_address[1]}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
