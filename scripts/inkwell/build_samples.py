"""Builds Inkwell's instrument samples into public/sounds/inkwell/.

  python3 scripts/inkwell/build_samples.py

Every source is CC0:
- VSCO 2 Community Edition (Versilian Studios, CC0), https://github.com/sgossner/VSCO-2-CE
- single hits found through Openverse, hosted by Freesound (CC0 previews)

Each file has its leading silence cut, is trimmed to a length that suits the
instrument, faded out, peak-normalised and encoded as mp3. The script also writes
manifest.json (which file plays which note) and CREDITS.md. The page loads only
the instruments of the kit in use.
"""
import json, os, re, subprocess, sys, tempfile, urllib.parse, urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../..")
OUT = os.path.join(ROOT, "public/sounds/inkwell")
VSCO = "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/"
FREESOUND = "https://cdn.freesound.org/previews/"


def piano_files():
    # Upright Piano: file n plays key 21 + 2n (MappingChart.txt). Every 4th
    # semitone from A2 to C#6 is plenty for Tone.Sampler to fill in between.
    names = ["A", "A#", "B", "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#"]
    out = {}
    for n in range(12, 34, 2):
        midi = 21 + 2 * n
        out[f"{names[(midi - 21) % 12]}{(midi - 12) // 12}"] = f"Keys/Upright Piano/Player_dyn1_rr1_{n:03d}.wav"
    return out


def notes(folder, pattern, names):
    return {name: folder + pattern.format(name) for name in names}


# id: (kind, source, length s, stereo, {note or index: path}, credit)
# kind "pitched" is played by Tone.Sampler; "hits" are one-shots picked round-robin.
INSTRUMENTS = {
    "piano": ("pitched", "vsco", 5, True, piano_files(), "Upright Piano"),
    "strings": ("pitched", "vsco", 6, True, notes("Strings/Violin Section/susVib/", "VlnEns_susVib_{}_v1.wav",
                ["G2", "B2", "D3", "F#3", "A3", "C4", "E4", "G4", "B4", "D5"]), "Violin Section, sustain"),
    "cello": ("pitched", "vsco", 6, True, notes("Strings/Cello Section/susvib/", "susvib_{}_v1_1.wav",
              ["C1", "E1", "G1", "B1", "D2", "F2", "A2", "C3", "E3", "G3"]), "Cello Section, sustain"),
    "harp": ("pitched", "vsco", 4, True, notes("Strings/Harp/", "KSHarp_{}_mf.wav",
             ["D2", "F2", "A2", "C3", "E3", "G3", "B3", "D4", "F4", "A4", "C5", "E5", "G5"]), "Harp"),
    "glock": ("pitched", "vsco", 3.5, False, notes("Percussion/Glock/", "glock_medium_{}.wav",
              ["G4", "C5", "G5", "C6", "G6"]), "Glockenspiel"),
    "marimba": ("pitched", "vsco", 2.5, False, notes("Percussion/Marimba/", "Marimba_hit_Outrigger_{}_loud_01.wav",
                ["C2", "G2", "B2", "F3", "C4", "G4", "B4", "F5", "C6"]), "Marimba"),
    "flute": ("pitched", "vsco", 3, False, notes("Woodwinds/Flute/susNV/", "LDFlute_susNV_{}_v1_1.wav",
              ["C4", "E4", "A4", "C5", "E5", "A5", "C6"]), "Flute, sustain"),
    "pizz": ("pitched", "vsco", 1.5, False, notes("Strings/Violin Section/Pizz/", "VlnEns_Pizz_{}_v2_rr1.wav",
             ["G2", "B2", "D3", "F#3", "A3", "C4", "E4", "B4", "D5"]), "Violin Section, pizzicato"),
    "upright": ("pitched", "vsco", 2.5, False, notes("Strings/Solo Contrabass/Pizz/", "BKCtbss_Pizz_{}_v1_rr1.wav",
                ["E0", "G0", "C1", "E1", "G#1", "C#2", "E2", "G#2", "B2"]), "Solo Contrabass, pizzicato"),
    "kalimba": ("pitched", "freesound", 3, False, {
        "G3": "441/441142_2007100-hq.mp3", "A3": "441/441136_2007100-hq.mp3", "B3": "441/441134_2007100-hq.mp3",
        "D4": "441/441140_2007100-hq.mp3", "E4": "441/441138_2007100-hq.mp3", "G4": "441/441141_2007100-hq.mp3",
        "A4": "441/441135_2007100-hq.mp3", "B4": "441/441133_2007100-hq.mp3", "D5": "441/441139_2007100-hq.mp3",
        "E5": "441/441137_2007100-hq.mp3", "G5": "441/441143_2007100-hq.mp3",
    }, "Kalimba notes by nemaavla"),
    "bells": ("hits", "vsco", 6, True, {i: f"Miscellania Raw/Misc 2/NepaleseBells/fx1_short_r{i:02d}_main.wav" for i in (1, 2, 3, 5, 6, 9)},
              "Nepalese Bells"),
    "timpani": ("hits", "vsco", 3, False, {
        1: "Percussion/Timpani/Timpani1_Hit_v3_rr1_Sum.wav", 2: "Percussion/Timpani/Timpani1_Hit_v3_rr2_Sum.wav",
        3: "Percussion/Timpani/Timpani2_Hit_v3_rr1_Sum.wav",
    }, "Timpani"),
    "congas": ("hits", "vsco", 1.2, False, {
        1: "VSCO 1 Percussion/drums/other/ethnic/congo/open/ethnicLowOpen_hit_f_1.wav",
        2: "VSCO 1 Percussion/drums/other/ethnic/congo/open/ethnicLowOpen_hit_mp_1.wav",
        3: "VSCO 1 Percussion/drums/other/ethnic/congo/muted/ethnicLow_hit_f_1.wav",
        4: "VSCO 1 Percussion/drums/other/ethnic/congo/open/ethnicHighOpen_hit_f_1.wav",
    }, "Ethnic drum (conga), open and muted"),
    "bongos": ("hits", "vsco", 0.8, False, {
        1: "VSCO 1 Percussion/drums/other/Bongos/HighBongo1.wav", 2: "VSCO 1 Percussion/drums/other/Bongos/LowBongo1.wav",
        3: "VSCO 1 Percussion/drums/other/Bongos/HighBongo2.wav", 4: "VSCO 1 Percussion/drums/other/Bongos/LowBongo2.wav",
    }, "Bongos"),
    "logdrum": ("hits", "vsco", 1, False, {
        1: "VSCO 1 Percussion/varWood/log_drum/slitdrum0_ff_1.wav", 2: "VSCO 1 Percussion/varWood/log_drum/slitdrum1_ff_1.wav",
        3: "VSCO 1 Percussion/varWood/log_drum/slitdrum0_mp_1.wav", 4: "VSCO 1 Percussion/varWood/log_drum/slitdrum1_mp_1.wav",
    }, "Log drum"),
    "shaker": ("hits", "vsco", 0.5, False, {i: f"VSCO 1 Percussion/varWood/Camo's Shaker/shake{i}.wav" for i in (1, 2, 3, 4)},
               "Camo's Shaker"),
    "kick": ("hits", "freesound", 0.8, False, {1: "503/503795_9637845-hq.mp3", 2: "503/503776_9637845-hq.mp3"},
             "\"fat lo-fi kick\" and \"lo-fi kick 2\" by neezen."),
    "brush": ("hits", "freesound", 1, False, {1: "614/614387_5819399-hq.mp3", 2: "614/614386_5819399-hq.mp3",
              3: "44/44864_177850-hq.mp3"}, "\"SNARE_brushes1/2\" by jannevse, \"sidestick2\" by stomachache"),
    "hat": ("hits", "freesound", 0.5, False, {1: "509/509966_8033171-hq.mp3", 2: "509/509963_8033171-hq.mp3",
            3: "509/509969_8033171-hq.mp3", 4: "509/509967_8033171-hq.mp3"}, "\"Hi-Hat Closed\" 1, 3, 5, 7 (Freesound user 8033171)"),
    "vinyl": ("loop", "freesound", 16, True, {1: "696/696069_11636259-hq.mp3"}, "\"Vinyl Crackle\" (Freesound user 11636259)"),
}


def run(*args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def peak(path):
    err = subprocess.run(["ffmpeg", "-i", path, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = re.search(r"max_volume: (-?[\d.]+) dB", err)
    return float(m.group(1)) if m else 0.0


def fetch(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": "inkwell-sample-builder"})
    with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
        f.write(r.read())


def build(inst_id, kind, source, length, stereo, files, tmp):
    folder = os.path.join(OUT, inst_id)
    os.makedirs(folder, exist_ok=True)
    entries = {}
    for key, path in files.items():
        url = (VSCO + urllib.parse.quote(path)) if source == "vsco" else FREESOUND + path
        raw = os.path.join(tmp, "raw" + os.path.splitext(path)[1])
        fetch(url, raw)
        name = str(key).replace("#", "s")
        out = os.path.join(folder, f"{name}.mp3")
        fade = max(0.05, length * (0.08 if kind == "loop" else 0.3))
        trim = "" if kind == "loop" else "silenceremove=start_periods=1:start_threshold=-55dB,"
        cut = os.path.join(tmp, "cut.wav")
        run("ffmpeg", "-y", "-i", raw, "-af", f"{trim}atrim=0:{length},afade=t=out:st={length - fade}:d={fade}",
            "-ac", "2" if stereo else "1", "-ar", "44100", cut)
        gain = -1.0 - peak(cut)
        run("ffmpeg", "-y", "-i", cut, "-af", f"volume={gain}dB", "-c:a", "libmp3lame",
            "-b:a", "128k" if stereo else "96k", out)
        if os.path.getsize(out) < 2000 and kind != "hits":
            sys.exit(f"{out} came out empty: is the source silent?")
        entries[str(key)] = f"{inst_id}/{name}.mp3"
        print(f"  {inst_id}/{name}.mp3  {os.path.getsize(out) // 1024} KB")
    return entries


def main():
    only = set(sys.argv[1:])
    os.makedirs(OUT, exist_ok=True)
    manifest_path = os.path.join(OUT, "manifest.json")
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {}
    with tempfile.TemporaryDirectory() as tmp:
        for inst_id, (kind, source, length, stereo, files, _) in INSTRUMENTS.items():
            if only and inst_id not in only:
                continue
            print(inst_id)
            entries = build(inst_id, kind, source, length, stereo, files, tmp)
            manifest[inst_id] = {"kind": kind, "files": entries if kind == "pitched" else list(entries.values())}
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=1)

    lines = ["# Inkwell samples", "", "Built by `scripts/inkwell/build_samples.py`. Every sample is CC0 (public domain).", "",
             "- **VSCO 2 Community Edition** by Versilian Studios (CC0): https://github.com/sgossner/VSCO-2-CE",
             "- **Freesound** recordings found through Openverse, each CC0", "",
             "| Folder | Instrument | Source |", "| --- | --- | --- |"]
    for inst_id, (kind, source, _, _, files, credit) in INSTRUMENTS.items():
        where = "VSCO 2 CE" if source == "vsco" else "Freesound, " + ", ".join(
            "https://freesound.org/s/" + p.split("/")[1].split("_")[0] + "/" for p in files.values())
        lines.append(f"| `{inst_id}` | {credit} | {where} |")
    with open(os.path.join(OUT, "CREDITS.md"), "w") as f:
        f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
