# Generates the narration for on-screen text that nobody says out loud,
# so blind viewers hear it too.
# Usage: .venv-tts/Scripts/python scripts/narrate.py
# Fallback narration with Google's Greek voice (gTTS). The video uses
# ElevenLabs instead: see scripts/narrate-elevenlabs.mjs.
# refused most of these Greek sentences in Nov 2026. To switch to a
# better voice, keep the same file names in public/narration/.
import os
import subprocess

from gtts import gTTS

LINES = {
    "intro": ("Γνωρίστε τον Νίκο Αποστολίδη. Έχει ολική απώλεια όρασης και μας βοήθησε να δοκιμάσουμε το Compass στην πράξη.", "el"),
    "car-description": ("Παρκαρισμένο αυτοκίνητο, περίπου τρία μέτρα μπροστά, στο κέντρο και λίγο αριστερά.", "el"),
    "open-space": ("Μπροστά υπάρχει απόσταση, οπότε η εφαρμογή μένει σιωπηλή.", "el"),
    "compass": ("Compass.", "en"),
    "slogan": ("Άκου το επόμενό σου βήμα.", "el"),
}

for name, (text, lang) in LINES.items():
    raw = f"public/narration/{name}.raw.mp3"
    gTTS(text, lang=lang).save(raw)
    # Trim silence at both ends so the timing in the video is exact
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", raw, "-af",
         "silenceremove=start_periods=1:start_threshold=-45dB,"
         "areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
         f"public/narration/{name}.mp3"],
        check=True,
    )
    os.remove(raw)
    print(name, "ok")
