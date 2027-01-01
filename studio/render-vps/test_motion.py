"""Regression tests for short source windows and continuous output."""
import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location("renderer",Path(__file__).with_name("server.py"))
renderer=importlib.util.module_from_spec(spec)
spec.loader.exec_module(renderer)

class MovingScenes(unittest.TestCase):
    def run_scene(self, fps, end, source_duration, quality=720, audio=False):
        with tempfile.TemporaryDirectory() as tmp:
            renderer.ROOT=Path(tmp)
            jid="a"*32
            folder=renderer.ROOT/jid
            folder.mkdir()
            subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","testsrc2=size=480x640:rate=30",
                            "-t",str(source_duration),"-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-f","mp4",str(folder/"asset0")],check=True)
            if audio:
                subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","sine=frequency=440:sample_rate=48000","-t","3","-f","wav",str(folder/"assetaudio")],check=True)
            scene=dict(kind="video",duration=3,start=.2,end=end,text="")
            manifest=renderer.verify_manifest(dict(quality=quality,fps=fps,format="vertical",style="dynamic",duration=3,scenes=[scene],captions=[],audio=audio,title="Test"))
            job=dict(id=jid,manifest=manifest,status="rendering")
            renderer.render(job)
            self.assertEqual(job["status"],"done",job)
            self.assertEqual(job["frames"],3*fps)
            # Inspect the image, away from title/brand. No unchanged tail.
            result=subprocess.run(["ffmpeg","-hide_banner","-i",str(folder/"result.mp4"),"-an","-vf",
                "crop=iw:ih/2:0:ih/4,scale=180:-1,freezedetect=n=-48dB:d=0.25","-f","null","-"],capture_output=True,text=True,check=True)
            self.assertNotIn("freeze_start",result.stderr)
    def test_short_verified_window_60fps(self):
        self.run_scene(60,1.2,5)
    def test_short_file_unbounded_30fps(self):
        self.run_scene(30,None,1.1)
    def test_slightly_short_window_30fps(self):
        self.run_scene(30,2.85,4)
    def test_1080p60_with_audio(self):
        self.run_scene(60,1.2,5,quality=1080,audio=True)
    def test_full_length_direct(self):
        self.run_scene(30,4.0,5)
if __name__=="__main__":
    unittest.main()
