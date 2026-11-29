# Narration sources

Original Eleni clips (ElevenLabs, Eleven v3), silence-trimmed and loudness-normalized.
The video uses 1.3x faster copies in public/narration/:

    for n in intro car-description open-space compass slogan; do ffmpeg -y -i scripts/narration-src/$n.mp3 -af atempo=1.3 public/narration/$n.mp3; done
