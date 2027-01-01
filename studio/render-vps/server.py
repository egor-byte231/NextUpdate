#!/usr/bin/env python3
"""Authenticated, bounded one-job FFmpeg renderer for Next Update Studio."""
import json, os, re, secrets, shutil, subprocess, threading, time, math, hmac
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

ROOT = Path(os.environ.get("RENDER_DIR", "/var/lib/nextupdate-render"))
TOKEN = os.environ.get("RENDER_TOKEN", "")
PORT = int(os.environ.get("RENDER_PORT", "8787"))
MAX_ASSET = 100 * 1024 * 1024
MAX_TOTAL = 450 * 1024 * 1024
MAX_SECONDS = 180
THREADS = max(1, min(2, int(os.environ.get("RENDER_THREADS", "1"))))
LOCK = threading.RLock()
ID = re.compile(r"[a-f0-9]{32}")
SLOT = re.compile(r"(?:[0-9]|1[0-5]|audio)")
JOBS = {}

def bounded(v, lo, hi):
    v=float(v)
    if not math.isfinite(v) or not lo <= v <= hi: raise ValueError("Invalid duration")
    return v

def clean(v, n=1800):
    return str(v or "")[:n].replace("\\","／").replace("{","(").replace("}",")").replace("\r"," ").replace("\n"," ")

def verify_manifest(m):
    if not isinstance(m,dict): raise ValueError("Invalid project")
    if m.get("quality") not in (720,1080) or m.get("fps") not in (30,60): raise ValueError("Invalid quality")
    if m.get("style","dynamic") not in ("classic","dynamic"): raise ValueError("Invalid style")
    if m.get("format") not in ("wide","vertical"): raise ValueError("Invalid format")
    duration=bounded(m["duration"],.5,MAX_SECONDS)
    scenes=m["scenes"]; captions=m.get("captions",[])
    if not isinstance(scenes,list) or not 1<=len(scenes)<=16 or not isinstance(captions,list) or len(captions)>200: raise ValueError("Invalid scenes")
    total=0
    for s in scenes:
        s["duration"]=bounded(s["duration"],.08,MAX_SECONDS); total+=s["duration"]
        if s.get("kind") not in ("image","video","none"): raise ValueError("Invalid media")
        s["start"]=bounded(s.get("start",0),0,86400)
        if s.get("end") is not None: s["end"]=bounded(s["end"],s["start"]+.02,86400)
        s["text"]=clean(s.get("text"),160)
    if abs(total-duration)>.05: raise ValueError("Scene durations do not match")
    for c in captions:
        c["start"]=bounded(c["start"],0,duration);c["end"]=bounded(c["end"],c["start"],duration);c["text"]=clean(c.get("text"),240)
    m["title"]=clean(m.get("title"),160);m["audio"]=m.get("audio") is True
    return m

def job_path(j): return ROOT/j["id"]
def save(j):
    p=job_path(j); tmp=p/"state.tmp"; tmp.write_text(json.dumps({k:v for k,v in j.items() if k!="process"},ensure_ascii=False));tmp.replace(p/"state.json")
def update(j, **fields):
    with LOCK: j.update(fields);save(j)
def prune():
    now=time.time()
    for jid,j in list(JOBS.items()):
        if j["status"] in ("done","error","uploading") and now-j["created"]>(1800 if j["status"]=="uploading" else 86400):
            shutil.rmtree(job_path(j),ignore_errors=True);JOBS.pop(jid,None)
def ass_time(t):
    cs=max(0,round(t*100));return f"{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}"
def event(start,end,style,text):
    return f"Dialogue: 0,{ass_time(start)},{ass_time(end)},{style},,0,0,0,,{text}\n"
def ass_file(path,m,s,offset,w,h):
    size=round(min(w,h)*.053); margin=round(w*.065); d=s["duration"];classic=m.get("style")=="classic";title_y=round(h*(.52 if h>w else .72)) if classic else round(h*.08)
    header=f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Brand,DejaVu Sans,{round(size*.58)},&H00FFFFFF,&H00FFFFFF,&H00141619,&H00000000,-1,0,0,0,100,100,0,0,1,2,1,7,{margin},{margin},{round(h*.03)},1
Style: Title,DejaVu Sans,{round(size*.82)},&H00FFFFFF,&H00FFFFFF,&H00141619,&H00000000,-1,0,0,0,100,100,0,0,1,3,1,7,{margin},{margin},{title_y},1
Style: Caption,DejaVu Sans,{size},&H00FFFFFF,&H00FFFFFF,&H15101418,&H00101418,-1,0,0,0,100,100,0,0,3,5,0,2,{margin},{margin},{round(h*.095 if classic else h*.23 if h>w else h*.13)},1
Style: Graphic,DejaVu Sans,{round(size*1.12)},&H00FFFFFF,&H00FFFFFF,&H00141619,&H00000000,-1,0,0,0,100,100,0,0,1,2,1,4,{margin},{margin},0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    out=header+event(0,d,"Brand",r"{\c&H5779FF&}■{\c&HFFFFFF&}  NEXT UPDATE")
    if offset<.03: out+=event(0,d if classic else min(3,d),"Title",r"{\fad(250,300)}"+m["title"])
    elif s["kind"]!="none": out+=event(0,d if classic else min(2.6,d),"Title",r"{\fad(250,300)}"+" ".join(s["text"].split()[:8]))
    if s["kind"]=="none": out+=event(0,d,"Graphic",r"{\fad(250,250)}"+s["text"])
    for c in m.get("captions",[]):
        a,b=c["start"],c["end"]; words=c["text"].split()
        if not words or b<=offset or a>=offset+d: continue
        weights=[max(3,len(word))+(3 if word[-1:] in ",.!?…" else 0) for word in words]; total=sum(weights); acc=0
        for i,word in enumerate(words):
            start=a+(b-a)*acc/total;acc+=weights[i];end=a+(b-a)*acc/total
            t0=max(0,start-offset);t1=min(d,end-offset)
            if t1<=t0: continue
            group=range(i//5*5,min(len(words),i//5*5+5))
            text=" ".join((r"{\c&H729BFF&}"+words[k]+r"{\c&HFFFFFF&}") if i==k else words[k] for k in group)
            out+=event(t0,t1,"Caption",text)
    path.write_text(out,encoding="utf-8")

def ff(j, args, phase, seconds=0, base=0, weight=0):
    # No shell, external URL or arbitrary filter input. Work in a private job dir.
    if j.get("cancel"): raise RuntimeError("Скасовано")
    command=["ffmpeg","-hide_banner","-nostdin","-loglevel","error","-y","-threads",str(THREADS),"-filter_threads",str(THREADS),"-filter_complex_threads","1","-progress","pipe:1",*args]
    p=subprocess.Popen(command,cwd=job_path(j),stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
    with LOCK: j["process"]=p
    try:
        for line in p.stdout:
            if j.get("cancel"): p.terminate();break
            if line.startswith("out_time_us=") and seconds:
                try: progress=min(1,max(0,int(line.split("=")[1])/1e6/seconds));update(j,stage=phase,percent=max(j.get("percent",0),round(base+weight*progress,1)))
                except ValueError: pass
        if p.wait(timeout=30)!=0 or j.get("cancel"): raise RuntimeError("FFmpeg не завершив обробку")
    finally:
        if p.poll() is None: p.kill();p.wait()
        p.stdout.close()
        with LOCK: j.pop("process",None)

def video_input(i,start):
    return ["-protocol_whitelist","file,pipe","-format_whitelist","mov,matroska,webm,ogg","-ss",f"{start:.6f}","-i",f"asset{i}"]

def frame_count(p,name):
    # Only probe files created locally by our encoder, not arbitrary uploaded media.
    try:
        return int(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=nb_frames","-of","default=nw=1:nk=1",name],cwd=p,timeout=20).strip())
    except (ValueError,subprocess.CalledProcessError):
        return 0

def moving_clip(j,i,s,seconds,w,area,fps,base):
    """Prepare a bounded, forward-only interval when the source ends before the scene."""
    p=job_path(j); name=f"motion{i}.mp4"
    available=min(seconds,s["end"]-s["start"]) if s.get("end") is not None else seconds
    filters=[f"trim=duration={available:.6f}","setpts=PTS-STARTPTS",
             f"scale={w}:{area}:force_original_aspect_ratio=increase",f"crop={w}:{area}",
             "setsar=1",f"fps={fps}","format=yuv420p"]
    ff(j,[*video_input(i,s["start"]),"-map","0:v:0","-an","-vf",",".join(filters),
          "-frames:v",str(max(1,math.ceil(available*fps))),"-c:v","libx264","-preset","ultrafast",
          "-crf","17","-threads",str(THREADS),name],f"Підготовка короткого відео {i+1}",available,base,0)
    n=frame_count(p,name)
    if n<2: raise RuntimeError(f"Кадр {i+1}: вибраний відеофрагмент надто короткий. Обери інший.")
    speed=max(.8,min(1,n/fps/seconds))
    return ["-stream_loop","-1","-i",name],[f"setpts=(PTS-STARTPTS)/{speed:.9f}"],name

def render(j):
    try:
        p=job_path(j);m=j["manifest"];q=m["quality"];fps=m["fps"];w,h=(q*16//9,q) if m["format"]=="wide" else (q,q*16//9);w-=w%2;h-=h%2
        offset=0; baseframes=0; target=round(m["duration"]*fps)
        for i,s in enumerate(m["scenes"]):
            frames=max(1,(target if i==len(m["scenes"])-1 else round((offset+s["duration"])*fps))-baseframes)
            seconds=frames/fps; scene={**s,"duration":seconds}
            ass_file(p/f"scene{i}.ass",m,scene,baseframes/fps,w,h)
            if s["kind"]=="none": inputs=["-f","lavfi","-i",f"color=c=0x202a35:s={w}x{h}:r={fps}"]
            elif s["kind"]=="image":
                with (p/f"asset{i}").open("rb") as f: magic=f.read(16)
                codec="mjpeg" if magic.startswith(b"\xff\xd8") else "png" if magic.startswith(b"\x89PNG") else "webp" if magic.startswith(b"RIFF") and magic[8:12]==b"WEBP" else ""
                if not codec: raise ValueError("Непідтримуване фото")
                inputs=["-protocol_whitelist","file,pipe","-f","image2","-c:v",codec,"-loop","1","-framerate",str(fps),"-i",f"asset{i}"]
            else: inputs=video_input(i,s["start"])
            area=round(h*(.51 if h>w else .70)/2)*2 if m.get("style")=="classic" and s["kind"]!="none" else h
            base=5+85*baseframes/target;weight=85*frames/target;phase=f"Рендеринг кадру {i+1}/{len(m['scenes'])}"
            scale=[f"scale={w}:{area}:force_original_aspect_ratio=increase",f"crop={w}:{area}","setsar=1"]
            tail=[f"pad={w}:{h}:0:0:color=0x141619",f"fps={fps}","format=yuv420p"]
            if i>0: tail.append("fade=t=in:st=0:d="+str(min(.22,seconds/3)))
            if i<len(m["scenes"])-1: tail.append(f"fade=t=out:st={max(0,seconds-.22):.5f}:d={min(.22,seconds/3):.5f}")
            tail.append(f"ass=scene{i}.ass")
            output=f"part{i}.mp4"
            def encode(source,filters):
                ff(j,[*source,"-map","0:v:0","-an","-vf",",".join(filters+tail),"-frames:v",str(frames),
                      "-c:v","libx264","-preset","veryfast","-crf","20","-threads",str(THREADS),"-pix_fmt","yuv420p",output],phase,seconds,base,weight)
            clip=None
            short=s["kind"]=="video" and s.get("end") is not None and s["end"]-s["start"]<seconds
            if not short:
                filters=[]
                if s["kind"]=="video":
                    if s.get("end") is not None: filters.append(f'trim=duration={min(seconds,s["end"]-s["start"]):.6f}')
                    filters.append("setpts=PTS-STARTPTS")
                encode(inputs,filters+scale)
                short=s["kind"]=="video" and frame_count(p,output)<frames
            if short:
                # The browser may have selected an interval shorter than narration.
                # Never extend a video by cloning its final frame. Reuse the verified moving interval.
                inputs,filters,clip=moving_clip(j,i,s,seconds,w,area,fps,base)
                encode(inputs,filters)
            if frame_count(p,output)!=frames: raise RuntimeError(f"Кадр {i+1}: некоректна кількість кадрів")
            if clip: (p/clip).unlink(missing_ok=True)
            offset+=s["duration"];baseframes+=frames
        (p/"concat.txt").write_text("".join(f"file 'part{i}.mp4'\n" for i in range(len(m["scenes"]))))
        update(j,stage="Об’єднання фрагментів",percent=92)
        args=["-f","concat","-safe","1","-i","concat.txt"]
        if m["audio"]: args+=["-protocol_whitelist","file,pipe","-f","wav","-i","assetaudio","-map","0:v:0","-map","1:a:0","-af","apad","-c:a","aac","-b:a","192k"]
        else: args+=["-map","0:v:0","-an"]
        ff(j,[*args,"-c:v","copy","-t",str(target/fps),"-movflags","+faststart","result.mp4"],"Створення MP4",target/fps,92,6)
        probe=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json","result.mp4"],cwd=p,timeout=20))
        stream=next(x for x in probe["streams"] if x["codec_type"]=="video")
        n=int(stream.get("nb_frames",0));actual=float(probe["format"]["duration"]);rate=stream["avg_frame_rate"].split("/")
        if n!=target or abs(actual-target/fps)>.2 or int(rate[0])/int(rate[1])!=fps: raise RuntimeError("Некоректна тривалість або FPS")
        if m["audio"] and not any(x["codec_type"]=="audio" for x in probe["streams"]): raise RuntimeError("Немає аудіо")
        update(j,status="done",stage="Готово",percent=100,frames=n,duration=actual,size=(p/"result.mp4").stat().st_size)
    except Exception as e:
        update(j,status="error",stage="Рендеринг зупинено",error=str(e)[:200],percent=0)
    finally:
        # Keep only final result and state; release disk and never retain user media indefinitely.
        for f in job_path(j).iterdir():
            if f.name not in ("result.mp4","state.json") or f.name=="result.mp4" and j["status"]!="done": f.unlink(missing_ok=True)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def reply(self,status,data):
        body=json.dumps(data,ensure_ascii=False).encode();self.send_response(status);self.send_header("Content-Type","application/json; charset=utf-8");self.send_header("Content-Length",str(len(body)));self.send_header("Cache-Control","no-store");self.end_headers();self.wfile.write(body)
    def auth(self):
        return len(TOKEN)>=24 and hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+TOKEN)
    def handle_action(self):
        if not self.auth(): return self.reply(403,{"error":"Unauthorized"})
        p=urlparse(self.path);q=parse_qs(p.query);action=p.path.strip("/");jid=q.get("id",[""])[0]
        if action=="health" and self.command=="GET": return self.reply(200,{"ready":True,"motionFix":True,"active":any(j["status"] in ("rendering","uploading") for j in JOBS.values())})
        if action=="create" and self.command=="POST":
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=65536: return self.reply(413,{"error":"Invalid manifest length"})
            m=verify_manifest(json.loads(self.rfile.read(n)))
            with LOCK:
                prune()
                if any(j["status"] in ("rendering","uploading") for j in JOBS.values()): return self.reply(409,{"error":"На сервері вже є активний монтаж"})
                if shutil.disk_usage(ROOT).free<1024**3: return self.reply(507,{"error":"Недостатньо місця на VPS"})
                jid=secrets.token_hex(16);j={"id":jid,"created":time.time(),"status":"uploading","stage":"Завантаження матеріалів","percent":0,"manifest":m}
                job_path(j).mkdir(mode=0o700);JOBS[jid]=j;save(j)
            return self.reply(201,{"id":jid})
        if not ID.fullmatch(jid) or jid not in JOBS: return self.reply(404,{"error":"Монтаж не знайдено"})
        j=JOBS[jid];folder=job_path(j)
        if action=="status" and self.command=="GET": return self.reply(200,{k:v for k,v in j.items() if k not in ("process","manifest")})
        if action=="upload" and self.command=="PUT":
            slot=q.get("slot",[""])[0];n=int(self.headers.get("Content-Length","0"))
            if not SLOT.fullmatch(slot) or not 0<n<=MAX_ASSET: return self.reply(413,{"error":"Недопустимий файл"})
            if slot=="audio" and not j["manifest"]["audio"] or slot!="audio" and (int(slot)>=len(j["manifest"]["scenes"]) or j["manifest"]["scenes"][int(slot)]["kind"]=="none"): return self.reply(400,{"error":"Недопустимий файл"})
            with LOCK:
                if j["status"]!="uploading": return self.reply(409,{"error":"Монтаж уже запущено"})
                dest=folder/("asset"+slot);tmp=folder/("upload-"+slot)
                if sum(f.stat().st_size for f in folder.glob("asset*") if f!=dest)+n>MAX_TOTAL: return self.reply(413,{"error":"Матеріали завеликі"})
                remaining=n
                try:
                    with tmp.open("wb") as f:
                        while remaining:
                            chunk=self.rfile.read(min(remaining,65536))
                            if not chunk: raise ValueError("Incomplete upload")
                            f.write(chunk);remaining-=len(chunk)
                    tmp.replace(dest)
                finally: tmp.unlink(missing_ok=True)
            return self.reply(200,{"ok":True})
        if action=="start" and self.command=="POST":
            with LOCK:
                if j["status"]!="uploading": return self.reply(409,{"error":"Монтаж уже запущено"})
                required=[str(i) for i,s in enumerate(j["manifest"]["scenes"]) if s["kind"]!="none"]+(["audio"] if j["manifest"]["audio"] else [])
                if any(not (folder/("asset"+slot)).is_file() for slot in required): return self.reply(400,{"error":"Не всі файли завантажено"})
                update(j,status="rendering",stage="Підготовка FFmpeg",percent=3);threading.Thread(target=render,args=(j,),daemon=True).start()
            return self.reply(202,{"ok":True})
        if action=="cancel" and self.command=="POST":
            with LOCK:
                if j["status"]=="uploading":
                    update(j,status="error",stage="Скасовано",error="Скасовано")
                    for f in folder.glob("asset*"): f.unlink(missing_ok=True)
                elif j["status"]=="rendering":
                    j["cancel"]=True
                    if j.get("process"): j["process"].terminate()
            return self.reply(200,{"ok":True})
        if action=="download" and self.command=="GET" and j["status"]=="done":
            file=folder/"result.mp4";self.send_response(200);self.send_header("Content-Type","video/mp4");self.send_header("Content-Disposition",'attachment; filename="next-update.mp4"');self.send_header("Content-Length",str(file.stat().st_size));self.end_headers()
            with file.open("rb") as f: shutil.copyfileobj(f,self.wfile,65536)
            return
        return self.reply(404,{"error":"Недоступно"})
    def dispatch(self):
        try: self.connection.settimeout(120);self.handle_action()
        except (BrokenPipeError,ConnectionResetError): pass
        except (ValueError,TypeError,KeyError,OverflowError): self.reply(400,{"error":"Invalid request"})
        except Exception: self.reply(500,{"error":"Помилка сервера"})
    do_GET=do_POST=do_PUT=dispatch

if __name__=="__main__":
    if len(TOKEN)<24: raise SystemExit("Set RENDER_TOKEN (24+ characters)")
    ROOT.mkdir(mode=0o700,parents=True,exist_ok=True)
    for p in ROOT.glob("*/state.json"):
        try:
            j=json.loads(p.read_text())
            if not ID.fullmatch(j["id"]) or p.parent.name!=j["id"]: continue
            if j["status"] in ("rendering","uploading"): j["status"]="error";j["error"]="Сервер перезапущено";save(j)
            JOBS[j["id"]]=j
        except Exception: pass
    prune()
    def maintenance():
        while True:
            time.sleep(600)
            with LOCK: prune()
    threading.Thread(target=maintenance,daemon=True).start()
    ThreadingHTTPServer(("127.0.0.1",PORT),Handler).serve_forever()
