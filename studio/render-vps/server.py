#!/usr/bin/env python3
"""Authenticated, bounded one-job FFmpeg renderer for Next Update Studio."""
import json, os, re, secrets, shutil, subprocess, threading, time, math, hmac, struct, zlib, textwrap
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
    if m.get("style")=="ad": return verify_ad_manifest(m)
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

AD_COLORS={"update":"ff7857","defense":"ff454d","sport":"7bfc20","economy":"f5c644","tech":"168bff","alert":"ffe100"}
AD_NAMES={k:"NEXT "+k.upper() for k in AD_COLORS}

def verify_ad_manifest(m):
    if m.get("format")!="vertical" or m.get("duration") not in (10,15,20,30): raise ValueError("Invalid ad duration")
    ad=m.get("ad")
    if not isinstance(ad,dict) or ad.get("channel") not in AD_COLORS or ad.get("theme") not in ("cinematic","color","minimal"): raise ValueError("Invalid ad")
    scenes=m.get("scenes")
    if not isinstance(scenes,list) or len(scenes)!=2 or scenes[0].get("kind") not in ("image","video") or scenes[1].get("kind")!="image": raise ValueError("Invalid ad media")
    ad["scroll"]=ad.get("scroll") is True
    ad["reverse"]=ad.get("reverse") is True
    ad["cleanTelegram"]=ad.get("cleanTelegram") is not False
    for key,limit in (("hook",85),("feature",85),("cta",60),("link",70),("notice",120)):
        ad[key]=clean(ad.get(key),limit)
    m["title"]=AD_NAMES[ad["channel"]];m["audio"]=m.get("audio") is True
    return m

def png_write(path,w,h,rows,gray=False,rgba=False):
    def chunk(name,data): return struct.pack(">I",len(data))+name+data+struct.pack(">I",zlib.crc32(name+data)&0xffffffff)
    head=struct.pack(">IIBBBBB",w,h,8,6 if rgba else 0 if gray else 2,0,0,0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",head)+chunk(b"IDAT",zlib.compress(b"".join(b"\0"+row for row in rows),6))+chunk(b"IEND",b""))

def ad_assets(p,ad,pw,ph):
    rgb=tuple(int(AD_COLORS[ad["channel"]][i:i+2],16) for i in (0,2,4))
    theme=ad["theme"]; bw,bh=540,960
    rows=[]
    # Same radial glow and tilted elliptical rings as the canvas preview.
    base=tuple(round((11,14,22)[i]*.94+rgb[i]*.06) for i in range(3));outer=tuple(round((8,10,16)[i]*.80+rgb[i]*.20) for i in range(3));a0=.886 if theme=="color" else .42;a1=.447 if theme=="color" else .15
    sn,cs=math.sin(.37),math.cos(.37)
    for y in range(bh):
        row=bytearray()
        for x in range(bw):
            if theme=="minimal":row.extend((8,9,12));continue
            dx=x-270;dy=y-360
            t=max(0,min(1,(-200*dy+math.sqrt((200*dy)**2+4*(620**2-100**2)*(dx*dx+dy*dy)))/(2*(620**2-100**2))))
            if t<.42:
                a=a0+(a1-a0)*t/.42;c=[base[i]*(1-a)+rgb[i]*a for i in range(3)]
            else:
                q=(t-.42)/.58;c=[(base[i]*(1-a1)+rgb[i]*a1)*(1-q)+outer[i]*q for i in range(3)]
            rx=dx*cs-(y-475)*sn;ry=dx*sn+(y-475)*cs
            ring=0
            for i in range(4):
                ax=190+75*i;ay=230+80*i
                dist=abs(math.sqrt((rx/ax)**2+(ry/ay)**2)-1)*min(ax,ay)
                ring=max(ring,max(0,1.05-dist)*.065)
            row.extend(max(0,min(255,round(c[i]*(1-ring)+rgb[i]*ring))) for i in range(3))
        rows.append(row)
    png_write(p/"adbg.png",bw,bh,rows)
    def coverage(x,y,margin,r):
        dx=max(0,margin+r-x,x-(pw-1-margin-r));dy=max(0,margin+r-y,y-(ph-1-margin-r))
        return max(0,min(1,r+.5-math.hypot(dx,dy)))
    def metal(x):
        stops=[(0,(110,116,127)),(.045,(37,40,49)),(.5,(21,23,26)),(.94,(56,61,71)),(1,(164,168,174))]
        for (a,c),(b,e) in zip(stops,stops[1:]):
            if x<=b:
                f=(x-a)/(b-a);return tuple(round(c[i]*(1-f)+e[i]*f) for i in range(3))
        return stops[-1][1]
    scale=pw/340;rim=4*scale;border=round(10*scale/2)*2;radius=43*scale
    mask=[];case=[];metals=[metal(x/max(1,pw-1)) for x in range(pw)]
    for y in range(ph):
        mr=bytearray();cr=bytearray()
        for x in range(pw):
            outer_cov=coverage(x,y,0,radius);inner=coverage(x,y,rim,39*scale);screen=coverage(x,y,border,33*scale)
            c=tuple(round(metals[x][i]*(1-inner)+(8,9,12)[i]*inner) for i in range(3))
            mr.append(round(255*outer_cov));cr.extend((*c,round(255*(1-screen))))
        mask.append(mr);case.append(cr)
    png_write(p/"admask.png",pw,ph,mask,True)
    png_write(p/"adcase.png",pw,ph,case,rgba=True)

def ad_perspective(w,h,pw,ph,fps,d):
    # The same projection and easing equations as drawPhone() in ad-studio.js.
    # A transparent padded plane prevents clipping while the phone turns.
    bw=round(w*.84/2)*2;bh=round(h*.75/2)*2;px=(bw-pw)//2;py=(bh-ph)//2
    k=w/540
    setup=(f"st(0,clip(on/{d*fps},0,1));"
           "st(1,clip(ld(0)/0.13,0,1));st(1,ld(1)*ld(1)*(3-2*ld(1)));"
           "st(2,clip((ld(0)-0.2)/0.30,0,1));st(2,ld(2)*ld(2)*(3-2*ld(2)));"
           "st(3,clip((ld(0)-0.72)/0.14,0,1));st(3,ld(3)*ld(3)*(3-2*ld(3)));"
           "st(4,-0.68+0.9*ld(1)+sin(ld(0)*8)*0.16);"
           "st(5,-0.13+0.22*ld(2)-0.1*ld(3));"
           f"st(6,{k}*(455+113*ld(1))*(1-0.41*ld(3)));")
    opts=[]
    for i,(x,y) in enumerate(((0,0),(bw,0),(0,bh),(bw,bh))):
        nx=(x-px)/pw-.5;ny=(y-py)/ph-.5
        common=setup+f"st(7,2.7/(2.7-sin(ld(4))*({nx:.10f})));st(8,({nx:.10f})*ld(6)*0.5*cos(ld(4))*ld(7));st(9,({ny:.10f})*ld(6)*ld(7));"
        opts.extend((f"x{i}='{common}{bw/2}+ld(8)*cos(ld(5))-ld(9)*sin(ld(5))'",f"y{i}='{common}{bh/2}+ld(8)*sin(ld(5))+ld(9)*cos(ld(5))'"))
    proj=f"pad={bw}:{bh}:{px}:{py}:color=black@0,format=yuva444p,perspective="+":".join(opts)+":sense=destination:eval=frame:interpolation=linear"
    q=f"clip(t/{d}/0.13,0,1)";intro=f"({q})*({q})*(3-2*({q}))";q2=f"clip((t/{d}-0.72)/0.14,0,1)";outro=f"({q2})*({q2})*(3-2*({q2}))"
    ox=f"(W-w)/2+{24*k}*sin(t/{d}*5)"
    oy=f"{500*k}-h/2+{18*k}*sin(t/{d}*5)*({intro})-{93*k}*({outro})"
    return proj,ox,oy

def ad_ass(path,m,w,h):
    ad=m["ad"]; d=m["duration"];accent=AD_COLORS[ad["channel"]];blue,green,red=accent[4:6],accent[2:4],accent[0:2];col="&H00"+blue+green+red
    head=f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 2
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Brand,Liberation Sans,{round(w*.038)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,1,0,8,24,24,0,1
Style: Head,Liberation Sans,{round(w*.072)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,8,24,24,0,1
Style: CTA,Liberation Sans,{round(w*.065)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,1,0,8,24,24,0,1
Style: Link,Liberation Sans,{round(w*.038)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,1,0,8,24,24,0,1
Style: Badge,DejaVu Sans,{round(w*.049)},&H00111111,&H00111111,{col},&H00000000,-1,0,0,0,100,100,0,0,3,13,0,5,24,24,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    def txt(begin,end,style,y,value,wrap=21,fade_in=250,fade_out=250):
        value=r"\N".join(textwrap.wrap(value,wrap,break_long_words=True,break_on_hyphens=False))
        return event(begin,end,style,rf"{{\pos({w//2},{round(h*y)})\fad({fade_in},{fade_out})}}"+value)
    head+=txt(0,d,"Brand",.05,m["title"],40,0,0)
    head+=txt(0,d*.30,"Head",.105,ad["hook"],21,0,round(d*60))
    head+=txt(d*.30,d*.74,"Head",.103,ad["feature"],21,round(d*60),round(d*60))
    head+=txt(d*.14,d*.74,"Link",.875,ad["notice"],44)
    head+=txt(d*.76,d,"CTA",.56,ad["cta"],22)
    head+=txt(d*.81,d,"Badge",.75,"Telegram")
    if ad["link"]: head+=txt(d*.82,d,"Link",.825,ad["link"],40)
    path.write_text(head,encoding="utf-8")

def ad_image_input(name,fps,codec):
    return ["-protocol_whitelist","file,pipe","-f","image2","-c:v",codec,"-loop","1","-framerate",str(fps),"-i",name]

def ad_codec(path):
    with path.open("rb") as f: magic=f.read(16)
    if magic.startswith(b"\xff\xd8"): return "mjpeg"
    if magic.startswith(b"\x89PNG"): return "png"
    if magic.startswith(b"RIFF") and magic[8:12]==b"WEBP": return "webp"
    raise ValueError("Підтримуються PNG, JPEG і WebP")

def ad_shift(a,b,w,h):
    lo=round(h*.16);hi=round(h*.83);maxd=round((hi-lo)*.53)
    x0=round(w*.10);x1=round(w*.82)
    def cost(d):
        start=max(lo,lo-d);end=min(hi,hi-d);total=detail=n=0
        for y in range(start,end-1,4):
            i=(y+d)*w;j=y*w
            for x in range(x0,x1-1,4):
                av=a[i+x];bv=b[j+x];ae=av-a[i+x+1];be=bv-b[j+x+1]
                total+=2*abs(av-bv)+abs(ae-be);detail+=abs(ae)+abs(be);n+=1
        return (total/(2*n),detail/n) if n else (math.inf,0)
    stationary,_=cost(0)
    if stationary<1.6:return "still",0
    values=[(cost(d)[0],d) for d in range(-maxd,maxd+1)]
    e,d=min(values)
    if abs(d)<2:return "still",0
    rival=min(v for v,k in values if abs(k-d)>2)
    if cost(d)[1]<1 or e>13 or e>stationary*.78 or e>rival*.94:return "uncertain",0
    return "move",d

def ad_refine(a,b,w,h,top,bottom,d,spread):
    # Subpixel estimate on a small sample of the original-resolution RGB image.
    stride=w*3
    def cost(shift):
        start=max(top,top-shift);end=min(h-bottom,h-bottom-shift)
        if end-start<100:return math.inf
        total=n=0
        for y in range(start,end,13):
            i=(y+shift)*stride;j=y*stride
            for x in range(w//9,w*82//100,13):
                k=x*3+1;total+=abs(a[i+k]-b[j+k]);n+=1
        return total/max(n,1)
    return min(range(d-spread,d+spread+1),key=cost)

def ad_clean_telegram(body,w,h,top,bottom,first,threshold=48):
    """Remove small bright frozen particles only in the chat wallpaper margins.
    The actual posts, photos, share arrows and composer controls are retained."""
    stride=w*3;bh=len(body)//stride;out=bytearray(body);mask=bytearray(w*bh)
    # Telegram text/media bubbles occupy the center-left. Never edit that area.
    left=round(w*.04);right=round(w*.84)
    columns=(*range(left),*range(right,w))
    for y in range(bh):
        base=y*stride;line=y*w
        for x in columns:
            i=base+x*3;r,g,b=out[i:i+3]
            if min(r,g,b)>=threshold and max(r,g,b)-min(r,g,b)<=47:
                mask[line+x]=1
    removed=0
    for y in range(bh):
        for x in columns:
            start=y*w+x
            if mask[start]!=1:continue
            mask[start]=2;queue=[start];a=0;minx=maxx=x;miny=maxy=y;peak=0
            while a<len(queue):
                q=queue[a];a+=1;yy,xx=divmod(q,w);i=q*3
                minx=min(minx,xx);maxx=max(maxx,xx);miny=min(miny,yy);maxy=max(maxy,yy);peak=max(peak,min(out[i:i+3]))
                for ny in range(max(0,yy-1),min(bh,yy+2)):
                    for nx in range(max(0,xx-1),min(w,xx+2)):
                        n=ny*w+nx
                        if mask[n]==1:mask[n]=2;queue.append(n)
            # Ignore larger artwork, icons and edges of media cards.
            if len(queue)>105 or maxx-minx>11 or maxy-miny>11 or peak<72:continue
            # Estimate the local dark wallpaper from the component's perimeter.
            samples=[]
            for yy in range(max(0,miny-2),min(bh,maxy+3)):
                for xx in range(max(0,minx-2),min(w,maxx+3)):
                    if not (xx<left or xx>=right):continue
                    n=yy*w+xx
                    if mask[n]:continue
                    rgb=out[n*3:n*3+3]
                    if max(rgb)<80:samples.append(rgb)
            if len(samples)<3:continue
            color=bytes(sorted(c[k] for c in samples)[len(samples)//2] for k in range(3))
            if max(color)>48:continue
            # Remove the anti-aliased particle fringe as well as its bright core.
            affected=set(queue)
            for q in queue:
                yy,xx=divmod(q,w)
                for ny in range(max(0,yy-1),min(bh,yy+2)):
                    for nx in range(max(0,xx-1),min(w,xx+2)):
                        if nx<left or nx>=right:
                            n=ny*w+nx
                            if not mask[n] and min(out[n*3:n*3+3])>max(color)+8:affected.add(n)
            for n in affected:out[n*3:n*3+3]=color
            removed+=1
    # Keep the actual composer from the upload, but erase text showing through
    # the translucent system navigation area. Keep the original gesture bar.
    footer=bytearray(first[(h-bottom)*stride:]);start=max(0,round(h*.969)-(h-bottom))
    bg=bytes((15,23,34))
    for y in range(start,bottom):
        row=y*stride
        original=footer[row:row+stride]
        center=range(round(w*.25),round(w*.75))
        white=sum(1 for x in center if min(original[x*3:x*3+3])>=125)
        gesture=white>round(w*.23) and (h-bottom+y)>=round(h*.977)
        footer[row:row+stride]=bg*w
        if gesture:
            for x in center:
                i=x*3
                if min(original[i:i+3])>=100:footer[row+i:row+i+3]=original[i:i+3]
    return bytes(out),bytes(footer),removed

def build_ad_scroll(j):
    p=job_path(j)
    # Whitelist the same local-only media formats as the video renderer.
    probe=json.loads(subprocess.check_output(["ffprobe","-v","error","-protocol_whitelist","file,pipe","-format_whitelist","mov,matroska,webm,ogg","-select_streams","v:0","-show_entries","stream=width,height:format=duration","-of","json","asset0"],cwd=p,timeout=25))
    v=probe["streams"][0];ratio=v["height"]/v["width"]
    if not 1.3<=ratio<=2.7:raise ValueError("Для плавного гортання потрібний вертикальний запис екрана")
    seconds=min(24,float(probe["format"].get("duration",24)))
    if not math.isfinite(seconds) or seconds<=.4:raise ValueError("Запис екрана надто короткий")
    w=420;h=round(w*ratio/2)*2;gw=96;gh=round(gw*ratio/2)*2
    clean_telegram=j["manifest"]["ad"].get("cleanTelegram",True)
    top=round(h*.115);bottom=round(h*(.083 if clean_telegram else .09));body=h-top-bottom;stride=w*3;rgbsize=stride*h;gray_size=gw*gh
    safe_top=top+round(h*.045);safe_bottom=h-bottom-round(h*.075)
    ff(j,[*video_input(0,0),"-filter_complex",f"[0:v]trim=duration={seconds:.4f},fps=5,scale={w}:{h},split=2[a][b];[a]format=rgb24[rgb];[b]scale={gw}:{gh},format=gray[gray]","-map","[rgb]","-an","-c:v","rawvideo","-threads","1","-f","rawvideo","scroll-rgb.raw","-map","[gray]","-an","-c:v","rawvideo","-threads","1","-f","rawvideo","scroll-gray.raw"],"Декодування запису екрана на VPS",seconds,3,23)
    count=min((p/"scroll-rgb.raw").stat().st_size//rgbsize,(p/"scroll-gray.raw").stat().st_size//gray_size,121)
    if count<3:raise ValueError("Запис екрана має замало кадрів")
    update(j,stage="Відновлення плавного гортання",percent=27)
    best=None;rows=None;ref=None;direction=0;moves=0;bad=0;travel=0
    def finish_segment():
        nonlocal best
        if rows is not None and (best is None or travel>best[0]):
            leading=first if direction>=0 else ref_rgb;trailing=ref_rgb if direction>=0 else first
            full=leading[top*stride:safe_top*stride]+bytes(rows)+trailing[safe_bottom*stride:(h-bottom)*stride]
            best=(travel,moves,direction,first,full)
    with (p/"scroll-rgb.raw").open("rb") as rf,(p/"scroll-gray.raw").open("rb") as gf:
        for i in range(count):
            if j.get("cancel"):raise RuntimeError("Скасовано")
            rgb=rf.read(rgbsize);gray=gf.read(gray_size)
            if ref is None:
                first=rgb;rows=bytearray(rgb[safe_top*stride:safe_bottom*stride]);ref=gray;ref_rgb=rgb;direction=moves=bad=travel=0
                continue
            result,delta=ad_shift(ref,gray,gw,gh)
            if result=="move":
                shift=ad_refine(ref_rgb,rgb,w,h,safe_top,h-safe_bottom,round(delta*h/gh),max(3,round(h/gh)))
                sign=1 if shift>0 else -1
                if shift and (not direction or sign==direction) and abs(shift)<body*.8 and travel+abs(shift)+body<=12000:
                    direction=sign;n=abs(shift)
                    if sign>0:rows.extend(rgb[(safe_bottom-n)*stride:safe_bottom*stride])
                    else:rows=bytearray(rgb[safe_top*stride:(safe_top+n)*stride])+rows
                    travel+=n;moves+=1;ref=gray;ref_rgb=rgb;bad=0
                else:bad+=1
            elif result=="uncertain":bad+=1
            else:bad=0
            if bad>=4:
                finish_segment();ref=None
            if i%5==0:update(j,stage="Відновлення плавного гортання",percent=27+round(10*i/count))
        finish_segment()
    if not best or best[0]<body*.12 or best[1]<2:raise ValueError("Не вдалося знайти достатньо послідовного руху. Вимкни плавне гортання або додай довгий скриншот.")
    travel,moves,direction,first,bodybytes=best
    footer=first[(h-bottom)*stride:];removed=0
    if clean_telegram:
        update(j,stage="Прибирання застиглих ефектів Telegram",percent=37)
        bodybytes,footer,removed=ad_clean_telegram(bodybytes,w,h,top,bottom,first)
        bodybytes,footer,extra=ad_clean_telegram(bodybytes,w,h,top,bottom,first,72);removed+=extra
    data=first[:top*stride]+bodybytes+footer
    fullh=h+travel
    png_write(p/"ad-scroll.png",w,fullh,[data[i*stride:(i+1)*stride] for i in range(fullh)])
    for name in ("scroll-gray.raw","scroll-rgb.raw"):(p/name).unlink(missing_ok=True)
    update(j,stage="Гортання відновлено",percent=38,scrollFrames=moves,scrollTravel=travel,cleanedParticles=removed)
    return {"width":w,"height":fullh,"viewport":h,"top":top,"bottom":bottom,"reverse":direction<0}

def render_ad(j):
    p=job_path(j);m=j["manifest"];ad=m["ad"];w=m["quality"];h=w*16//9;fps=m["fps"];d=m["duration"];target=d*fps
    pw=round(w*284/540/2)*2;ph=pw*2;border=round(pw*10/340/2)*2;sw=pw-2*border;sh=ph-2*border
    scroll_meta=build_ad_scroll(j) if ad["scroll"] and m["scenes"][0]["kind"]=="video" else None
    start_percent=40 if scroll_meta else 5
    update(j,stage="Підготовка рекламної анімації",percent=start_percent)
    ad_assets(p,ad,pw,ph);ad_ass(p/"ad.ass",m,w,h)
    inputs=ad_image_input("adbg.png",fps,"png")
    if scroll_meta: inputs+=["-protocol_whitelist","file,pipe","-f","image2","-c:v","png","-framerate",str(fps),"-i","ad-scroll.png"]
    elif m["scenes"][0]["kind"]=="video": inputs+=["-stream_loop","-1",*video_input(0,0)]
    else: inputs+=ad_image_input("asset0",fps,ad_codec(p/"asset0"))
    inputs+=ad_image_input("admask.png",fps,"png")
    inputs+=ad_image_input("asset1",fps,ad_codec(p/"asset1"))
    inputs+=ad_image_input("adcase.png",fps,"png")
    if m["audio"]: inputs+=["-protocol_whitelist","file,pipe","-f","wav","-i","assetaudio"]
    if ad["scroll"]:
        pos=f"min(max((t-{d*.015:.5f})/{d*.76:.5f},0),1)"
        # Ease in/out without pausing midway.
        pos=f"if(lt({pos},0.1),({pos})*({pos})/0.18,if(gt({pos},0.9),1-(1-({pos}))*(1-({pos}))/0.18,(({pos})-0.05)/0.9))"
        if scroll_meta:
            if scroll_meta["reverse"]:pos=f"1-({pos})"
            srcw=scroll_meta["width"];srch=scroll_meta["height"]
            top=scroll_meta["top"];bottom=scroll_meta["bottom"];body=srch-top-bottom
            viewport=scroll_meta["viewport"];th=round(sh*top/viewport/2)*2;bh=round(sh*bottom/viewport/2)*2;mid=sh-th-bh
            scaled=max(mid,round(body*sw/srcw/2)*2)
            loop=f"loop=loop=-1:size=1:start=0,setpts=N/({fps}*TB)"
            sc=f"[1:v]split=3[header][body][footer];[header]crop={srcw}:{top}:0:0:exact=1,scale={sw}:{th},{loop}[head];[body]crop={srcw}:{body}:0:{top}:exact=1,scale={sw}:{scaled},{loop},crop={sw}:{mid}:0:'(ih-oh)*({pos})'[feed];[footer]crop={srcw}:{bottom}:0:{srch-bottom}:exact=1,scale={sw}:{bh},{loop}[foot];[head][feed][foot]vstack=inputs=3"
        else:
            if ad["reverse"]:pos=f"1-({pos})"
            sc=f"[1:v]fps={fps},scale={sw}:-2,pad={sw}:max(ih\\,{sh}):0:0:color=0x141619,crop={sw}:{sh}:0:'(ih-oh)*({pos})'"
    else: sc=f"[1:v]fps={fps},scale={sw}:{sh}:force_original_aspect_ratio=increase,crop={sw}:{sh}"
    logo=round(w*.511/2)*2
    proj,ox,oy=ad_perspective(w,h,pw,ph,fps,d)
    filters=[
      f"[0:v]scale={w}:{h},setsar=1,format=yuv420p[bg]",
      f"{sc},setsar=1,pad={pw}:{ph}:{border}:{border}:color=0x08090c,format=rgba[front]",
      f"[4:v]format=rgba[case];[front][case]overlay=format=rgb,format=rgba[framed]",
      f"[2:v]scale={pw}:{ph},format=gray[mask]",
      f"[framed][mask]alphamerge,format=rgba,{proj},fade=t=out:st={d*.70:.3f}:d={d*.20:.3f}:alpha=1,split=2[phone][shadowraw]",
      f"[shadowraw]format=rgba,colorchannelmixer=rr=0:gg=0:bb=0:aa=0.46,gblur=sigma={round(w*.019)}[shadow]",
      f"[bg][shadow]overlay=x='{ox}+{round(w*.006)}':y='{oy}+{round(w*.028)}':eval=frame:enable='lt(t,{d*.90:.3f})'[shadowed]",
      f"[shadowed][phone]overlay=x='{ox}':y='{oy}':eval=frame:enable='lt(t,{d*.90:.3f})'[base]",
      f"[3:v]scale={logo}:{logo},format=rgba,fade=t=in:st={d*.74:.3f}:d={d*.10:.3f}:alpha=1[brand]",
      f"[base][brand]overlay=x=(W-w)/2:y={round(h*.215)}:enable='gte(t,{d*.74:.3f})',ass=ad.ass,format=yuv420p[out]"
    ]
    args=[*inputs,"-filter_complex",";".join(filters),"-map","[out]"]
    if m["audio"]: args+=["-map","5:a:0","-af","apad","-c:a","aac","-b:a","160k"]
    else: args+=["-an"]
    ff(j,[*args,"-frames:v",str(target),"-t",str(d),"-c:v","libx264","-preset","veryfast","-crf","20","-threads",str(THREADS),"-pix_fmt","yuv420p","-movflags","+faststart","result.mp4"],"Реклама · рендеринг на VPS",d,start_percent,97-start_percent)
    probe=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json","result.mp4"],cwd=p,timeout=20))
    stream=next(x for x in probe["streams"] if x["codec_type"]=="video")
    n=int(stream.get("nb_frames",0));actual=float(probe["format"]["duration"]);rate=stream["avg_frame_rate"].split("/")
    if n!=target or abs(actual-d)>.2 or int(rate[0])/int(rate[1])!=fps: raise RuntimeError("Некоректна тривалість або FPS реклами")
    if m["audio"] and not any(x["codec_type"]=="audio" for x in probe["streams"]): raise RuntimeError("Немає аудіо")
    update(j,status="done",stage="Готово",percent=100,frames=n,duration=actual,size=(p/"result.mp4").stat().st_size)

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
        p=job_path(j);m=j["manifest"];
        if m.get("style")=="ad": return render_ad(j)
        q=m["quality"];fps=m["fps"];w,h=(q*16//9,q) if m["format"]=="wide" else (q,q*16//9);w-=w%2;h-=h%2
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
        if action=="health" and self.command=="GET": return self.reply(200,{"ready":True,"motionFix":True,"ads":True,"adServerScroll":True,"adPerspective":True,"adCleanTelegram":True,"active":any(j["status"] in ("rendering","uploading") for j in JOBS.values())})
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

