#!/usr/bin/python3
"""Bench terminals on the Mac: the shared terminal of every bench app (core/ui/terminal, README.md there). Holds one shell
per terminal (a pty running Claude Code in the bench folder, or a plain shell) and serves it to the terminal's tab over a
WebSocket on 127.0.0.1:8766. Other devices reach it through `tailscale serve`. Standard library only (launchd runs it
with /usr/bin/python3). Which pages may connect: BENCH_TERM_ORIGINS (comma-separated, set in the launchd plist).

A terminal lives until its shell exits or this helper stops; closing the tab only detaches. Each terminal has its own
Claude Code session id (state file below), so one that was lost to a restart comes back with `claude --resume`."""
import asyncio, base64, fcntl, hashlib, json, os, pty, re, signal, struct, subprocess, termios, time, uuid
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

PORT = int(os.environ.get("BENCH_TERM_PORT", "8766"))
BENCH = Path(os.environ.get("BENCH_DIR") or Path(__file__).resolve().parents[3])
STATE = Path.home() / "Library/Application Support/bench-term/terms.json"
ORIGINS = set(filter(None, os.environ.get("BENCH_TERM_ORIGINS", "").split(",")))
DENY_IPS = set(filter(None, os.environ.get("BENCH_TERM_DENY", "").split(",")))  # e.g. a server whose agents must get no shell on the Mac
KEEP = 400_000          # bytes of output replayed to a tab that attaches
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$")
CONVO_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,60}$")
GUID = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

TERMS = {}              # id -> Term


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


def _state():
    try:
        return json.loads(STATE.read_text())
    except (OSError, ValueError):
        return {}


def _claude_session(tid):
    """(session id, whether Claude Code already has that session on disk)."""
    st = _state()
    sid = (st.get(tid) or {}).get("session")
    if not sid:
        sid = str(uuid.uuid4())
        st[tid] = {"session": sid, "created": time.strftime("%Y-%m-%d %H:%M")}
        STATE.parent.mkdir(parents=True, exist_ok=True)
        STATE.write_text(json.dumps(st, indent=1))
    proj = Path.home() / ".claude/projects" / re.sub(r"[^A-Za-z0-9]", "-", str(BENCH))
    return sid, (proj / f"{sid}.jsonl").exists()


class Term:
    def __init__(self, tid, convo, cols, rows, plain=False):
        self.id, self.buf, self.clients, self.alive, self.plain = tid, bytearray(), set(), True, plain
        self.typein, self.quiet = None, None  # '>>convo ' typed into Claude Code's input once it is idle, never sent: no tokens until the user presses Enter
        session, known = (None, False) if plain else _claude_session(tid)
        prompt = f">>{convo}" if convo else ""
        if plain:  # a plain shell: no Claude Code
            cmd = None
        elif known:
            cmd = f"claude --resume {session}"
        else:
            cmd = f"claude --session-id {session}"
            self.typein = (prompt + " ").encode() if prompt else None
        shell = os.environ.get("SHELL") or "/bin/zsh"
        env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "XPC_"))}
        env.update(TERM="xterm-256color", COLORTERM="truecolor", LANG=env.get("LANG") or "en_US.UTF-8", BENCH_TERM=tid, BENCH_NO_MENU="1")  # no bench picker in these shells
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            try:
                os.chdir(BENCH)
                # an interactive login shell so PATH is the terminal's own; when Claude Code quits, the shell stays
                os.execvpe(shell, [shell, "-l", "-i"] + (["-c", f"{cmd}; exec {shell} -l -i"] if cmd else []), env)
            finally:
                os._exit(127)
        self.resize(cols, rows)
        asyncio.get_event_loop().add_reader(self.fd, self._read)
        log("start", tid, "pid", self.pid, cmd)

    def resize(self, cols, rows):
        try:
            fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", max(2, min(rows, 500)), max(10, min(cols, 1000)), 0, 0))
        except OSError:
            pass

    def _read(self):
        try:
            data = os.read(self.fd, 65536)
        except OSError:
            data = b""
        if not data:
            return self.end()
        self.buf += data
        if self.typein:  # Claude Code is drawing: wait until it has been quiet 1.5 s, then type the topic without Enter
            if self.quiet:
                self.quiet.cancel()
            self.quiet = asyncio.get_event_loop().call_later(1.5, self._type_topic)
        if len(self.buf) > KEEP:
            del self.buf[:len(self.buf) - KEEP]
        for c in list(self.clients):
            c.send(2, data)

    def _type_topic(self):
        t, self.typein = self.typein, None
        if t and self.alive:
            self.write(t)

    def write(self, data):
        try:
            os.write(self.fd, data)
        except OSError:
            self.end()

    def end(self):
        if not self.alive:
            return
        self.alive = False
        asyncio.get_event_loop().remove_reader(self.fd)
        try:
            os.close(self.fd)
        except OSError:
            pass
        try:
            os.kill(self.pid, signal.SIGHUP)
        except OSError:
            pass
        try:
            os.waitpid(self.pid, os.WNOHANG)
        except OSError:
            pass
        TERMS.pop(self.id, None)
        log("end", self.id)
        for c in list(self.clients):
            c.send(1, json.dumps({"ended": True}).encode())
            c.close()


class Client:
    def __init__(self, writer):
        self.w = writer

    def send(self, op, data):
        n = len(data)
        head = bytes([0x80 | op]) + (bytes([n]) if n < 126 else b"\x7e" + struct.pack(">H", n) if n < 65536 else b"\x7f" + struct.pack(">Q", n))
        try:
            self.w.write(head + data)
        except Exception:
            pass

    def close(self):
        try:
            self.send(8, b"")
            self.w.close()
        except Exception:
            pass


async def _frame(r):
    b = await r.readexactly(2)
    fin, op, n = b[0] & 0x80, b[0] & 0x0F, b[1] & 0x7F
    if n == 126:
        n = struct.unpack(">H", await r.readexactly(2))[0]
    elif n == 127:
        n = struct.unpack(">Q", await r.readexactly(8))[0]
    if n > 40_000_000:  # a pasted retina screenshot, base64, fits
        raise ValueError("frame too large")
    mask = await r.readexactly(4) if b[1] & 0x80 else None
    data = await r.readexactly(n)
    if mask:
        data = bytes(c ^ mask[i & 3] for i, c in enumerate(data)) if n < 512 else \
            (int.from_bytes(data, "little") ^ int.from_bytes((mask * (n // 4 + 1))[:n], "little")).to_bytes(n, "little")
    return fin, op, data


def _reply(w, code, text, ctype="text/plain", origin=None):
    body = text.encode()
    cors = f"Access-Control-Allow-Origin: {origin}\r\nAccess-Control-Allow-Private-Network: true\r\nVary: Origin\r\n" if origin else ""
    w.write(f"HTTP/1.1 {code}\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n{cors}Connection: close\r\n\r\n".encode() + body)
    w.close()


ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]|[\x00-\x08\x0b-\x1f]")


def _transcript(session):
    """(ts, who, text) of each typed message and answer in a Claude Code session; tool calls and results left out."""
    proj = Path.home() / ".claude/projects" / re.sub(r"[^A-Za-z0-9]", "-", str(BENCH))
    try:
        lines = (proj / f"{session}.jsonl").read_text(errors="replace").splitlines()
    except OSError:
        return []
    out = []
    for ln in lines:
        try:
            d = json.loads(ln)
        except ValueError:
            continue
        if d.get("type") not in ("user", "assistant") or d.get("isMeta"):
            continue
        c = (d.get("message") or {}).get("content")
        txt = c if isinstance(c, str) else " ".join(x.get("text", "") for x in c or [] if isinstance(x, dict) and x.get("type") == "text")
        txt = " ".join(txt.split())
        if txt and not txt.startswith("<"):
            out.append((d.get("timestamp", ""), "you" if d["type"] == "user" else "Claude", txt))
    return out


def search(q):
    """Bench Filter → Terminals: each terminal whose transcript (Claude Code) or screen (shell) holds all the words of q."""
    words = [w.lower() for w in re.findall(r"[\w#@.-]+", q)][:8]
    if not words or len(q.strip()) < 2:
        return []
    st, out = _state(), []
    for tid in set(st) | set(TERMS):
        t = TERMS.get(tid)
        msgs = _transcript(st[tid]["session"]) if (st.get(tid) or {}).get("session") else []
        if t and t.plain:
            msgs += [("", "screen", ln) for ln in (" ".join(ln.split()) for ln in ANSI.sub("", t.buf.decode("utf-8", "replace")).splitlines()) if ln]
        hits = [m for m in msgs if all(w in m[2].lower() for w in words)]
        if not hits:
            continue
        ts, who, txt = hits[-1]
        i = txt.lower().find(words[0])
        snip = txt[max(0, i - 60):i + 200]
        for w in sorted(set(words), key=len, reverse=True):
            snip = re.sub(re.escape(w), lambda m: "\x02" + m.group(0) + "\x03", snip, flags=re.I)
        out.append({"id": tid, "n": len(hits), "ts": ts or (st.get(tid) or {}).get("created", ""), "who": who, "snippet": snip, "live": bool(t and t.alive)})
    return out


def _q(p):
    """A path as typed into a shell: quoted only when it needs it."""
    return p if re.fullmatch(r"[A-Za-z0-9_@%+=:,./~-]+", p) else "'" + p.replace("'", "'\\''") + "'"


PASTES = Path.home() / ".cache" / "bench-term" / "pastes"


def _pasted(text, bracketed):
    """Text as a terminal pastes it: bracketed when the program asked for it, so Claude Code attaches an image path."""
    return (f"\x1b[200~{text}\x1b[201~" if bracketed else text).encode()


def save_image(b64, ext):
    """Write a pasted clipboard image to the Mac; keep the last 200."""
    ext = ext if ext in ("png", "jpg", "jpeg", "gif", "webp") else "png"
    try:
        data = base64.b64decode(b64, validate=True)
    except (ValueError, TypeError):
        return None
    PASTES.mkdir(parents=True, exist_ok=True)
    for old in sorted(PASTES.iterdir(), key=lambda f: f.stat().st_mtime)[:-199]:
        old.unlink(missing_ok=True)
    f = PASTES / f"paste-{time.strftime('%y%m%d-%H%M%S')}-{os.getpid() % 1000}{int(time.time() * 1000) % 1000:03d}.{ext}"
    f.write_bytes(data)
    return str(f)


def resolve_drop(items):
    """Full paths of files and folders dropped on a terminal tab. The browser gives only name, size, date and whether it
    is a folder, so Spotlight finds the item: exact name (+ size for a file), then the closest modification date."""
    out = []
    for it in items[:50]:
        name = str(it.get("name") or "")
        if not name or "/" in name or len(name) > 255:
            continue
        esc = name.replace("\\", "\\\\").replace('"', '\\"').replace("*", "\\*")
        qry = f'kMDItemFSName == "{esc}"' + (' && kMDItemContentType == "public.folder"' if it.get("dir") else f' && kMDItemFSSize == {int(it.get("size") or 0)}')
        try:
            found = subprocess.run(["/usr/bin/mdfind", "-onlyin", str(Path.home()), qry], capture_output=True, text=True, timeout=8).stdout.split("\n")
        except (OSError, subprocess.SubprocessError):
            found = []
        found = [f for f in found if f and Path(f).name == name]
        if not found:
            continue
        want = float(it.get("mtime") or 0) / 1000
        def score(f):
            try:
                d = abs(os.stat(f).st_mtime - want) if want else 0
            except OSError:
                d = 1e12
            return (d > 2, d, len(f))
        out.append(min(found, key=score))
    return out


async def handle(r, w):
    try:
        head = (await asyncio.wait_for(r.readuntil(b"\r\n\r\n"), 10)).decode("latin1").split("\r\n")
        url = urlsplit(head[0].split(" ")[1])
        h = {k.strip().lower(): v.strip() for k, v in (line.split(":", 1) for line in head[1:] if ":" in line)}
    except Exception:
        return w.close()
    q = {k: v[0] for k, v in parse_qs(url.query).items()}
    peer = (h.get("x-forwarded-for") or "").split(",")[0].strip()
    if h.get("origin") not in ORIGINS or peer in DENY_IPS:
        log("refused", h.get("origin"), peer)
        return _reply(w, "403 Forbidden", "not allowed")
    if url.path == "/search":  # Filter → Terminals; OPTIONS = the browser's local-network preflight
        if head[0].startswith("OPTIONS"):
            return _reply(w, "204 No Content", "", origin=h.get("origin"))
        res = await asyncio.get_event_loop().run_in_executor(None, search, q.get("q", ""))
        return _reply(w, "200 OK", json.dumps({"results": res}), "application/json", h.get("origin"))
    if url.path == "/paths":  # Shift+drop from Finder into a chat or any text box (droppath.js): full paths of the dropped items
        if head[0].startswith("OPTIONS"):
            return _reply(w, "204 No Content", "", origin=h.get("origin"))
        try:
            items = json.loads(q.get("items") or "[]")
        except ValueError:
            items = []
        paths = await asyncio.get_event_loop().run_in_executor(None, resolve_drop, items if isinstance(items, list) else [])
        return _reply(w, "200 OK", json.dumps({"paths": paths, "typed": " ".join(_q(p) for p in paths)}), "application/json", h.get("origin"))
    tid, convo = q.get("id", ""), q.get("convo", "")
    if url.path != "/pty" or "websocket" not in h.get("upgrade", "").lower() or not ID_RE.match(tid) or (convo and not CONVO_RE.match(convo)):
        return _reply(w, "400 Bad Request", "bad request")
    accept = base64.b64encode(hashlib.sha1(h.get("sec-websocket-key", "").encode() + GUID).digest()).decode()
    w.write(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n".encode())
    try:
        cols, rows = int(q.get("cols", 100)), int(q.get("rows", 30))
    except ValueError:
        cols, rows = 100, 30
    c = Client(w)
    t = TERMS.get(tid)
    try:
        if not t:
            t = TERMS[tid] = Term(tid, convo, cols, rows, plain=q.get("shell") == "1")
        else:
            t.resize(cols, rows)
            if t.buf:
                c.send(2, bytes(t.buf))
        t.clients.add(c)
        part = b""
        while True:
            fin, op, data = await _frame(r)
            if op == 8:
                break
            if op == 9:
                c.send(10, data)
                continue
            if op in (0, 1, 2):
                part += data
                if not fin:
                    continue
                data, part = part, b""
                if data[:1] == b"\x00":          # control message: \0 + JSON
                    m = json.loads(data[1:].decode())
                    if "resize" in m:
                        t.resize(int(m["resize"][0]), int(m["resize"][1]))
                    elif "drop" in m and t.alive:  # files dragged onto the tab: type their paths, like Terminal and Cursor
                        paths = await asyncio.get_event_loop().run_in_executor(None, resolve_drop, list(m["drop"] or []))
                        if paths:
                            t.write(_pasted(" ".join(_q(x) for x in paths) + " ", m.get("bp")))
                        c.send(1, json.dumps({"dropped": len(paths), "asked": len(m["drop"] or [])}).encode())
                    elif "image" in m and t.alive:  # an image pasted from the clipboard: saved on the Mac, its path pasted in
                        path = save_image(m["image"], m.get("ext"))
                        if path:
                            t.write(_pasted(_q(path) + " ", m.get("bp")))
                elif t.alive:
                    t.write(data)
    except (asyncio.IncompleteReadError, ConnectionError, ValueError, OSError):
        pass
    except Exception as e:
        log("error", tid, repr(e))
    finally:
        if t:
            t.clients.discard(c)
        c.close()


async def main():
    signal.signal(signal.SIGCHLD, signal.SIG_DFL)
    srv = await asyncio.start_server(handle, "127.0.0.1", PORT)
    log("listening on 127.0.0.1:%d, bench %s" % (PORT, BENCH))
    async with srv:
        await srv.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
