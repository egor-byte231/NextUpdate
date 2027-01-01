"""Private localhost-only Mova-TTS bridge for Next Update Studio."""
import hmac
import json
import multiprocessing as mp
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
STATE_LOCK = threading.RLock()
CTX = mp.get_context("spawn")
worker = channel = active_job = None
status = "idle"

class Cancelled(Exception):
    pass

def model_worker(pipe):
    engine = voice = None
    try:
        while True:
            text = pipe.recv()
            try:
                if engine is None:
                    pipe.send(("state", "loading"))
                    from mova_tts import MovaTTS, preset
                    engine = MovaTTS(device="cpu", quant="Q4_K_M", threads=min(4, os.cpu_count() or 2))
                    voice = preset("mykyta")
                pipe.send(("state", "generating"))
                audio = engine.synthesize(text, voice)
                with tempfile.TemporaryDirectory() as root:
                    path = Path(root) / "clip.wav"
                    engine.save(audio, str(path))
                    if path.stat().st_size > MAX_WAV:
                        raise ValueError("Audio too large")
                    pipe.send(("wav", path.read_bytes()))
            except Exception as e:
                pipe.send(("error", type(e).__name__))
                engine = voice = None
    except (EOFError, BrokenPipeError, OSError, KeyboardInterrupt):
        pass
    finally:
        pipe.close()

def stop_worker():
    global worker, channel
    with STATE_LOCK:
        p, ch = worker, channel
        worker = channel = None
    if p is not None:
        if p.is_alive():
            p.terminate()
            p.join(2)
            if p.is_alive():
                p.kill()
                p.join(2)
        else:
            p.join()
        if p.is_alive():
            raise RuntimeError("Worker could not be stopped")
        p.close()
    if ch is not None:
        ch.close()

def render(text, job):
    global worker, channel, status
    with STATE_LOCK:
        if job["cancel"].is_set():
            raise Cancelled()
        if worker is None or not worker.is_alive():
            stop_worker()
            parent, child = CTX.Pipe()
            p = CTX.Process(target=model_worker, args=(child,), daemon=True)
            try:
                p.start()
            except Exception:
                parent.close()
                raise
            finally:
                child.close()
            worker, channel = p, parent
            status = "loading"
        channel.send(text)
        p, ch = worker, channel
    try:
        while True:
            if job["cancel"].is_set():
                raise Cancelled()
            if ch.poll(.2):
                typ, data = ch.recv()
                if job["cancel"].is_set():
                    raise Cancelled()
                if typ == "state":
                    with STATE_LOCK:
                        if not job["cancel"].is_set():
                            status = data
                elif typ == "wav":
                    return data
                else:
                    print("Помилка Mova-TTS:", data, flush=True)
                    raise RuntimeError("Model error")
            if not p.is_alive():
                raise RuntimeError("Model process stopped")
    except (EOFError, OSError):
        if job["cancel"].is_set():
            raise Cancelled()
        raise

def cancel_active():
    global status
    with STATE_LOCK:
        job = active_job
        if job is None:
            return False, True
        job["cancel"].set()
        status = "cancelling"
        # Kill the separate model process, never the HTTP bridge.
        if worker is not None and worker.is_alive():
            worker.terminate()
    return True, job["done"].wait(8)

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
        if not self.trusted() or self.path not in ("/health", "/speak", "/cancel"):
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
        self.json(200, {"model":"Mova-TTS", "voice":"mykyta", "state":status, "supports_cancel":True})

    def do_POST(self):
        global status, active_job
        if not self.auth():
            self.json(403, {"error":"Перевір код підключення."})
            return
        if self.path == "/cancel":
            requested, stopped = cancel_active()
            self.json(200 if stopped else 202, {"cancelled":requested and stopped, "state":"idle" if stopped else "cancelling"}); return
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
        with STATE_LOCK:
            if not LOCK.acquire(blocking=False):
                self.json(429, {"error":"Модель зайнята. Дочекайся завершення або скасуй завдання."}); return
            job = {"cancel":threading.Event(), "done":threading.Event()}
            active_job = job
        try:
            wav=render(text.strip(), job)
            if job["cancel"].is_set():
                raise Cancelled()
            self.send(200,wav,"audio/wav")
        except Exception as e:
            if job["cancel"].is_set() or isinstance(e, Cancelled):
                self.json(409, {"error":"Озвучення скасовано."})
            else:
                print("Помилка Mova-TTS:", type(e).__name__, flush=True)
                self.json(502, {"error":"Модель не створила озвучення. Перевір стан Termux, доступ до NeuCodec і вільну пам’ять."})
            stop_worker()
        finally:
            # Discard loaded model if a cancellation arrived while WAV was being sent.
            with STATE_LOCK:
                if job["cancel"].is_set():
                    stop_worker()
                status="ready" if worker is not None and worker.is_alive() else "idle"
                active_job = None
                LOCK.release()
                job["done"].set()

if __name__ == "__main__":
    print("Next Update — Микита (локально, 127.0.0.1:8765)", flush=True)
    print("Код підключення (введи тільки в Next Update Studio):", TOKEN, flush=True)
    print("Перший запит завантажить модель. Не закривай Termux.", flush=True)
    with ThreadingHTTPServer((HOST, PORT), Handler) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            cancel_active()
            stop_worker()
