# Act 3: Nikos tests Compass Lite

These scripts build the Act 3 section of the film: the split screen, the subtitles, the hazard sounds and the live map.

| File | What |
|---|---|
| `edl.py` | The cuts (source times in IMG_1198 / IMG_1199), subtitles, sound events and audio ducking |
| `scenes.py` | The hand-made floor plans and Nikos's pose for each clip. **This is what to replace with real app data** (see `../README.md`, Next steps) |
| `radar.py` | Draws the top-down live map: the phone's 60° / 9-slice cone, ray-cast sensor dots and the distance readout |
| `hazard_sound.py` | The app's hazard synth (`VoiceSynth.swift` + `SoundConfig.swift`) translated into numpy |
| `render_act3.py` | Puts everything together → `out/act3.mp4` (1920×1080, 60 fps) |

**The source footage isn't in the repo.** The two 4K clips of Nikos are on the edit Mac. `render_act3.py` expects 1080×1920 60 fps proxies in `proxy/p_1198.mov` and `proxy/p_1199.mov`. Make them from the originals with:

```
ffmpeg -i IMG_1198.MOV -vf scale=1080:1920,fps=60 -c:v libx264 -crf 16 -c:a pcm_s16le -ar 48000 proxy/p_1198.mov
```

Run it with Python 3 and numpy, scipy, opencv-python and pillow: `python render_act3.py`. Set `PREVIEW=12.0,30.5` to render stills only.
