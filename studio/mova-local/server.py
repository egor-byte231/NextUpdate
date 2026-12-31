"""Private localhost-only Mova-TTS bridge for Next Update Studio."""
import hmac
import json
import os
from pathlib import Path
import secrets
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ORIGIN = "https://nextupdate-studio.pages.dev"
HOST = "127.0.0.1"
PORT = 8765
MAX_BODY = 8192
MAX_WAV = 12 * 1024 * 1024
CONFIG = Path.home() / ".config" / "nextupdate-mova"
CONFIG.mkdir(parents=True, exist_ok=True, mode=0o700)
TOKEN_FILE = CONFIG / "token"
if not TOKEN_FILE.exists():
    fd = os.open(TOKEN_FILE, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(secrets.token_urlsafe(32))
TOKEN = TOKEN_FILE.read_text().strip()
if len(TOKEN) < 32:
    raise RuntimeError("Invalid pairing token. Remove ~/.config/nextupdate-mova/token and restart.")
os.chmod(TOKEN_FILE, 0o600)
LOCK = threading.Lock()
engine = voice = None
status = "idle"

def render(text):
    global engine, voice, status
    if engine is None:
        status = "loading"
        from mova_tts import MovaTTS, preset
        engine = MovaTTS(device="cpu", quant="Q4_K_M", threads=min(4, os.cpu_count() or 2))
        voice = preset("mykyta")
    status = "generating"
    audio = engine.synthesize(text, voice)
    with tempfile.TemporaryDirectory() as root:
        path = Path(root) / "clip.wav"
        engine.save(audio, str(path))
        if path.stat().st_size > MAX_WAV:
            raise ValueError("Audio too large")
        return path.read_bytes()

class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # Do not log request content, tokens, or narration.
        pass

    def trusted(self):
        return self.headers.get("Origin") == ORIGIN and self.headers.get("Host") == f"{HOST}:{PORT}"

    def auth(self):
        return self.trusted() and hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + TOKEN)

    def send(self, code, body=b"", content_type="application/json"):
        self.send_response(code)
        if self.trusted():
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body:
            try: self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError): pass

    def json(self, code, data):
        self.send(code, json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def do_OPTIONS(self):
        if not self.trusted() or self.path not in ("/health", "/speak"):
            self.json(403, {"error":"Forbidden"})
            return
        self.send(204)

    def do_GET(self):
        if not self.auth():
            self.json(403, {"error":"Перевір код підключення."})
            return
        if self.path != "/health":
            self.json(404, {"error":"Not found"})
            return
        self.json(200, {"model":"Mova-TTS", "voice":"mykyta", "state":status})

    def do_POST(self):
        global status, engine, voice
        if not self.auth():
            self.json(403, {"error":"Перевір код підключення."})
            return
        if self.path != "/speak" or self.headers.get("Content-Type","").split(";")[0] != "application/json":
            self.json(400, {"error":"Invalid request"})
            return
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0 < n <= MAX_BODY:
                self.json(413, {"error":"Завеликий текст."}); return
            data=json.loads(self.rfile.read(n))
            text=data.get("text")
            if not isinstance(text,str) or not text.strip() or len(text)>350:
                self.json(400, {"error":"Потрібен один фрагмент до 350 символів."}); return
        except (ValueError,TypeError,AttributeError):
            self.json(400, {"error":"Некоректний запит."}); return
        if not LOCK.acquire(blocking=False):
            self.json(429, {"error":"Модель зайнята. Дочекайся завершення."}); return
        try:
            wav=render(text.strip())
            self.send(200,wav,"audio/wav")
        except Exception as e:
            # Print the error class only; do not reveal token, paths, or text in API.
            print("Помилка Mova-TTS:", type(e).__name__, flush=True)
            if engine is not None and voice is None:
                engine = None
            self.json(502, {"error":"Модель не створила озвучення. Перевір стан Termux, доступ до NeuCodec і вільну пам’ять."})
        finally:
            status="ready" if engine is not None and voice is not None else "idle"
            LOCK.release()

if __name__ == "__main__":
    print("Next Update — Микита (локально, 127.0.0.1:8765)", flush=True)
    print("Код підключення (введи тільки в Next Update Studio):", TOKEN, flush=True)
    print("Перший запит завантажить модель. Не закривай Termux.", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
