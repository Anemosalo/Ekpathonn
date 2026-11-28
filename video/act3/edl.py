"""Act 3 edit decision list. Source times in seconds of the original clips (IMG_1198 / IMG_1199).
Film times (t0, t1, t) are seconds from the start of Act 3 and are derived from the segment layout below.
duck: (src_from, src_to[, level]) lowers the camera audio in that window (default level 0.12).

Cut 3 (the team's own pick, in their order): first obstacle (1198) -> cat (1198) -> wall centre-right (1199)
-> turned away from it (1199) -> ledge centre-left, then "on my left" (1199) -> "proof of concept" (1198) last.
Every line where he names a direction is in.
"""
import os
AUDIO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "ios", "Compass", "Audio")

SEGMENTS = [
    # 1a. 1198: "tell me when you hear the first obstacle" ... he stops: "Τώρα" ... "Ναι, ακούω"
    dict(clip=1198, **{"in": 29.4, "out": 36.85}, crop_y=330),
    # 1a'. (pause after "Τώρα" trimmed) "Ακούτε κάτι τώρα δηλαδή;" - "Ναι, ακούω"
    dict(clip=1198, **{"in": 38.8, "out": 41.4}, crop_y=330),
    # 1b. 1198: "Κέντρο και λίγο αριστερά μου" - "σωστά" - "Ωραία, τέλεια"
    dict(clip=1198, **{"in": 42.25, "out": 47.93}, crop_y=330),
    # 2. 1198: the cat. Only Nikos at 1:00.9-1:01.85 is heard ("Πιάνει και τη γάτα, παιδιά")
    dict(clip=1198, **{"in": 59.3, "out": 62.02}, crop_y=330, duck=[(59.3, 60.87, 0.0)]),
    # 3. 1199: wall, centre-right, confirmed
    dict(clip=1199, **{"in": 6.3, "out": 15.97}, crop_y=300),
    # 4. 1199: turned to avoid it, confirmed
    dict(clip=1199, **{"in": 22.4, "out": 27.3}, crop_y=300),
    # 5a. 1199: faint hum, centre-left (the ledge) - "Ακριβώς"
    dict(clip=1199, **{"in": 37.7, "out": 43.3}, crop_y=330),
    # 5b. 1199: "...είναι κάπου στα αριστερά μου" - "στα αριστερά σας υπάρχει ένα πεζούλι" ("Αλλά" muted)
    dict(clip=1199, **{"in": 47.0, "out": 52.6}, crop_y=330, duck=[(47.0, 47.70, 0.0)]),
    # 6. 1198: "Proof of concept, φίλε. Μια χαρά είναι." (cut before "Δουλεύει, δεν δουλεύει...")
    dict(clip=1198, **{"in": 79.9, "out": 82.9}, crop_y=330, duck=[(82.0, 82.9, 0.0)]),
]

def _starts():
    s, t = [], 0.0
    for g in SEGMENTS:
        s.append(t); t += g["out"] - g["in"]
    return s
S = _starts()
def ft(seg, src):            # film time of a source time inside a segment
    return S[seg] + src - SEGMENTS[seg]["in"]

NAME_CARD = dict(name="Νίκος Αποστολίδης", role="tests Compass Lite on the ΕΚΠΑ campus", t0=0.5, t1=4.6)

# who: "Nikos", "team" or "" (speaker not confirmed)
SUBS = [
    dict(t0=ft(0, 29.5),  t1=ft(0, 32.4),  who="team",  el="Θέλω να μου πείτε πότε ακούσετε το πρώτο εμπόδιο.", en="Tell me when you hear the first obstacle."),
    dict(t0=ft(0, 33.4),  t1=ft(0, 35.0),  who="team",  el="Όπως πηγαίνετε, έτσι ευθεία.", en="Just keep walking straight."),
    dict(t0=ft(0, 35.95), t1=ft(0, 37.1),  who="Nikos", el="Τώρα.", en="Now."),
    dict(t0=ft(1, 39.4),  t1=ft(1, 40.7),  who="team",  el="Ακούτε κάτι τώρα δηλαδή;", en="You hear something now?"),
    dict(t0=ft(1, 40.7),  t1=ft(0, 41.4),  who="Nikos", el="Ναι, ακούω.", en="Yes, I hear it."),
    dict(t0=ft(2, 42.3),  t1=ft(2, 43.6),  who="team",  el="Άμα πάτε προς…", en="If you head towards…"),
    dict(t0=ft(2, 43.6),  t1=ft(2, 44.3),  who="Nikos", el="Κέντρο και λίγο αριστερά μου.", en="Centre, a bit to my left."),
    dict(t0=ft(2, 44.3),  t1=ft(2, 46.4),  who="team",  el="Κέντρο και λίγο αριστερά, σωστά.", en="Centre, a bit left. Correct."),
    dict(t0=ft(2, 47.1),  t1=ft(2, 47.93), who="team",  el="Ωραία, τέλεια.", en="Great, perfect."),
    dict(t0=ft(3, 60.9),  t1=ft(3, 62.02), who="Nikos", el="Πιάνει και τη γάτα, παιδιά!", en="It picks up the cat too, guys!"),
    dict(t0=ft(4, 6.5),   t1=ft(4, 7.85),  who="Nikos", el="Τώρα άκουσα έναν ήχο.", en="I just heard a sound."),
    dict(t0=ft(4, 7.85),  t1=ft(4, 9.9),   who="team",  el="Τι ακούτε;", en="What do you hear?"),
    dict(t0=ft(4, 10.2),  t1=ft(4, 11.5),  who="Nikos", el="Κέντρο και δεξιά.", en="Centre and right."),
    dict(t0=ft(4, 11.5),  t1=ft(4, 15.97), who="team",  el="Κέντρο και δεξιά, σωστά. Βρίσκεται ένας τοίχος.", en="Centre and right, correct. There's a wall."),
    dict(t0=ft(5, 22.6),  t1=ft(5, 24.46), who="Nikos", el="Έστρεψα για να αποφύγω τον τοίχο.", en="I turned to avoid the wall."),
    dict(t0=ft(5, 24.46), t1=ft(5, 25.82), who="team",  el="Τον ακούσατε τον τοίχο, άρα;", en="So you heard the wall?"),
    dict(t0=ft(5, 25.82), t1=ft(5, 27.3),  who="team",  el="Τέλεια, τέλεια.", en="Perfect, perfect."),
    dict(t0=ft(6, 37.94), t1=ft(6, 41.94), who="Nikos", el="Τώρα ακούω έναν ελάχιστο βόμβο, κέντρο και αριστερά μου.", en="Now I hear a faint hum, centre and to my left."),
    dict(t0=ft(6, 41.85), t1=ft(6, 43.3),  who="team",  el="Ακριβώς, είναι αυτό το…", en="Exactly, it's this…"),
    dict(t0=ft(7, 47.78), t1=ft(7, 49.24), who="Nikos", el="Είναι κάπου στα αριστερά μου.", en="It's somewhere to my left."),
    dict(t0=ft(7, 49.24), t1=ft(7, 52.6),  who="team",  el="Ακριβώς, στα αριστερά σας υπάρχει ένα πεζούλι.", en="Exactly, there's a ledge on your left."),
    dict(t0=ft(8, 80.24), t1=ft(8, 82.9),  who="Nikos", el="Proof of concept, φίλε. Μια χαρά είναι.", en="Proof of concept, my friend. It's great."),
]

# Dial markers: angle 0 = straight ahead, + = right. rad = fraction of the dial radius.
MARKERS = [
    dict(type="object", label="obstacle", t0=ft(0, 35.9), t1=ft(0, 36.85), ang0=-12, rad=0.55, fout=0),
    dict(type="object", label="obstacle", t0=ft(1, 38.8), t1=ft(1, 41.4), ang0=-12, rad=0.55, fin=0, fout=0),
    dict(type="object", label="obstacle", t0=ft(2, 42.25), t1=ft(2, 47.93), ang0=-12, rad=0.5, fin=0),
    dict(type="object", label="cat", t0=ft(3, 59.35), t1=ft(3, 62.02), ang0=-8, rad=0.5),
    dict(type="wall", label="wall", t0=ft(4, 6.3) + 0.15, t1=ft(4, 15.97), ang0=28, rad=0.66, fout=0),
    dict(type="wall", label="wall", t0=ft(5, 22.4), t1=ft(5, 25.4), ang0=28, ang1=95, move_dur=2.0, rad=0.66, fin=0),
    dict(type="wall", label="ledge", t0=ft(6, 37.75), t1=ft(6, 43.3), ang0=-28, rad=0.6, fout=0),
    dict(type="wall", label="ledge", t0=ft(7, 47.0), t1=ft(7, 52.3), ang0=-28, ang1=-62, move_dur=1.6, rad=0.6, fin=0),
]
SILENCE = []

# Hazard sounds (same synth as the app). near: 0 far (2.6 m) .. 1 close (0.4 m). pan: -1 left .. +1 right
SOUNDS = [
    dict(type="object", t0=ft(0, 35.6), t1=ft(0, 36.85), near0=.35, near1=.42, pan0=-.2, pan1=-.2, tail=False),
    dict(type="object", t0=ft(1, 38.8), t1=ft(1, 41.4), near0=.42, near1=.5, pan0=-.2, pan1=-.2, attack=False, tail=False),
    dict(type="object", attack=False, t0=ft(2, 42.25), t1=ft(2, 47.6), near0=.5, near1=.55, pan0=-.2, pan1=-.2),
    dict(type="object", t0=ft(3, 59.3), t1=ft(3, 62.2), near0=.45, near1=.7, pan0=-.1, pan1=-.1),
    dict(type="wall", t0=ft(4, 6.3), t1=ft(4, 15.97) + 0.05, near0=.45, near1=.6, pan0=.45, pan1=.45),
    dict(type="wall", t0=ft(5, 22.4), t1=ft(5, 24.6), near0=.5, near1=.25, pan0=.6, pan1=1.0),
    dict(type="wall", t0=ft(6, 37.7), t1=ft(6, 43.3) + 0.05, near0=.3, near1=.4, pan0=-.4, pan1=-.4, level_db=-30),
    dict(type="wall", t0=ft(7, 47.0), t1=ft(7, 50.2), near0=.4, near1=.45, pan0=-.6, pan1=-.85, level_db=-29),
]
CALLOUTS = []
