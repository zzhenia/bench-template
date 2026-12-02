"""The chat of every bench app, server side: relays the page's calls to Bench, where the conversations live.

    import sys; sys.path.insert(0, str(<bench root> / "core" / "ui" / "chat"))
    import relay
    app.include_router(relay.router(sid="<Bench job>", name="<app>", agent="<default agent>", convo="<convo topic>"))

The app's page then frames /chat (its sidebar), or loads /core-ui/chat/chat.js + chat.css itself (page=False).
Routes: /chat, /core-ui/<module>/<file>, /chat-ava/<who>.png, /api/study-chat/*, /api/jira/sprints,
/api/chat-toggl, /api/term-urls. Bench is reached on the box without a login: BENCH_URL (default 127.0.0.1:8003).
The terminal page is Bench's own (BENCH_TERM_PAGE, its address seen from the browser), so the Mac helper
answers it.
"""
import asyncio
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, Response

HERE = Path(__file__).resolve().parent
CORE_UI = HERE.parent
BENCH = os.environ.get("BENCH_URL", "http://127.0.0.1:8003")
TERM_PAGE = os.environ.get("BENCH_TERM_PAGE", "")
# Bench checks the ids itself; this only keeps the relay to the chat's own calls
PATH = re.compile(r"^(|rev|img|file|thread|img/[0-9a-f]{12}\.(png|jpe?g|gif|webp)|[a-z][a-z0-9]{2,20}(/send|/seen|/msg/[A-Za-z0-9]{1,20})?)$")
# The bench's agents as the chat draws them: {"avatars": [who has a picture in Bench], "emoji": {who: "🦊"},
# "alias": {"Old name": "agent"}} (config/chat.json, the bench's own)
LOOK = HERE.parents[2] / "config" / "chat.json"


def _bench(method, path, body=None, ctype="application/json"):
    req = urllib.request.Request(BENCH + path, data=body, method=method, headers={"Content-Type": ctype})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return Response(content=r.read(), status_code=r.status, media_type=(r.headers.get("content-type") or "application/json").split(";")[0],
                            headers={"Cache-Control": r.headers.get("cache-control") or "no-cache"})
    except urllib.error.HTTPError as e:
        return Response(content=e.read(), status_code=e.code, media_type=(e.headers.get("content-type") or "application/json").split(";")[0])
    except Exception as e:  # noqa: BLE001  (Bench down)
        return Response(content=json.dumps({"detail": f"Bench chat unreachable: {e}"}), status_code=502, media_type="application/json")


async def _off(*a):
    return await asyncio.get_event_loop().run_in_executor(None, _bench, *a)


def router(sid, main="main", name="", agent="", convo="", all=True, page=True, toggl=True, term=TERM_PAGE):
    """sid: Bench job whose conversations show; main: its Main conversation; all: list every conversation of the job.
    page=False: the app draws the panel itself (no /chat, /core-ui, /api/term-urls). toggl=False: the app has its own clock.
    term: Bench's address as the browser sees it; its /term page is what a terminal in the sidebar frames."""
    r = APIRouter()
    try:
        look = json.loads(LOOK.read_text())
    except (OSError, ValueError):
        look = {}
    cfg = {**look, "sid": sid, "main": main, "name": name, "agent": agent, "convo": convo, "all": all, "term": term.rstrip("/")}

    @r.api_route("/api/study-chat/{rest:path}", methods=["GET", "POST", "PUT", "DELETE"])
    async def chat_relay(rest: str, request: Request):
        if not PATH.match(rest):
            raise HTTPException(404, "not a chat path")
        body = await request.body() if request.method in ("POST", "PUT") else None
        qs = "?name=" + urllib.parse.quote(request.query_params.get("name", ""), safe="") if rest == "file" else ""
        return await _off(request.method, f"/api/chat/{sid}" + ("/" + rest if rest else "") + qs, body, request.headers.get("content-type", "application/json"))

    @r.get("/api/jira/sprints")
    async def chat_sprints():
        return await _off("GET", "/api/jira/sprints")

    @r.get("/chat-ava/{who}.png")
    async def chat_ava(who: str):
        if not re.fullmatch(r"[a-z]{2,20}", who):
            raise HTTPException(404)
        return await _off("GET", "/me.png" if who == "me" else f"/ava/{who}.png")

    if toggl:
        @r.post("/api/chat-toggl")
        async def chat_toggl():
            """The panel's clock: Bench starts the Toggl entry named after its job."""
            return await _off("POST", "/api/toggl/start", json.dumps({"study": sid}).encode())

    if page:
        @r.get("/chat")
        def chat_page():
            html = (HERE / "chat.html").read_text(encoding="utf-8").replace("/*CONFIG*/{}", json.dumps(cfg))
            return HTMLResponse(html, headers={"Cache-Control": "no-cache"})

        @r.get("/core-ui/{mod}/{fname}")
        def core_ui(mod: str, fname: str):
            p = (CORE_UI / mod / fname).resolve()
            if not p.is_file() or p.parent.parent != CORE_UI or p.suffix not in (".js", ".css"):
                raise HTTPException(404)
            return FileResponse(p, headers={"Cache-Control": "no-cache"})

        @r.get("/api/term-urls")
        async def term_urls():
            return await _off("GET", "/api/term-urls")

    return r
