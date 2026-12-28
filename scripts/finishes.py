"""Bake the kit's finishes from CC0 photographs (ambientCG, Poly Haven): colour, normal and occlusion-roughness-metal at 1024.

    python3 -I scripts/finishes.py .kit/finishes        # needs Pillow and numpy

`tone` moves the average colour to a linear RGB. `grey` first takes the colour out, for finishes that parts tint themselves.
`flat` (0..1) removes large blotches, so that a finish can repeat over a wall. `rough` and `metal` set or scale the response.
"""
import hashlib, io, json, multiprocessing, pathlib, sys, urllib.request, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageFile

ImageFile.MAXBLOCK = 1 << 24

F = {
    # name: (photograph, options). A name with a capital is from ambientCG, any other from Poly Haven.
    "paint": ("green_metal_rust", dict(grey=1, tone=(.78, .78, .78), flat=.5, metal=0, rough=1.1)),
    "zinc": ("Metal041A", dict(grey=.6, tone=(.46, .47, .48), rough=1.25)),
    "steel": ("Metal059C", dict(tone=(.30, .29, .27), rough=1.1)),
    "iron": ("Metal061C", dict(tone=(.095, .098, .10), rough=1.2)),
    "chrome": ("Metal049C", dict(tone=(.56, .56, .57), rough=.7)),
    "rubber": ("Rubber004", dict(grey=1, tone=(.030, .029, .028))),
    "timber": ("Wood059", dict(gain=.95)),
    "timber-grey": ("Wood089", dict(grey=.35, gain=.8)),
    "timber-dark": ("Wood062", dict(gain=.7)),
    "concrete": ("Concrete025", dict(gain=.62, grey=.3)),
    "cloth": ("Fabric061", dict(grey=1, tone=(.70, .69, .66))),
    "plastic": ("Plastic018A", dict(grey=1, tone=(.80, .80, .80))),
    "leather": ("Leather033B", dict(gain=.8)),
    "copper": ("Metal057C", dict(tone=(.52, .19, .085), rough=1.1)),
    "rope": ("Rope001", dict(gain=.75)),
    # What decay lays on: rust, and what the wind or the water brings.
    "rust": ("rust_coarse_01", dict(tone=(.17, .066, .026), flat=.35, metal=0)),
    "sand": ("Ground033", dict(tone=(.43, .255, .128), flat=.6)),
    "snow": ("Snow006", dict(tone=(.80, .83, .88), flat=.7)),
    "salt": ("Ground101", dict(tone=(.74, .71, .66), flat=.6)),
    "moss": ("Moss002", dict(gain=.55, tone=(.050, .072, .020))),
    # Grounds
    "hardpan": ("mud_cracked_dry_03", dict(tone=(.33, .19, .098), flat=.5)),
    "gravel": ("gravelly_sand", dict(tone=(.30, .175, .092), flat=.5)),
    "saltpan": ("mud_cracked_dry_riverbed_002", dict(grey=.75, tone=(.66, .63, .59), flat=.4)),
    "ripples": ("Ground055S", dict(tone=(.44, .265, .135), flat=.7)),
    "asphalt": ("worn_asphalt", dict(gain=1.1)),
}
SIZE = 1024
cache = pathlib.Path(".kit/photographs")
agent = {"User-Agent": "asset-kit"}

def fetch(name, url):
    cache.mkdir(parents=True, exist_ok=True)
    path = cache / name
    if not path.exists():
        path.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers=agent), timeout=120).read())
    return path.read_bytes()

def pixels(data):
    return np.asarray(Image.open(io.BytesIO(data)).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)).astype(np.float32) / 255

def photograph(name):
    if name[0].isupper():
        data = fetch(f"{name}.zip", f"https://ambientcg.com/get?file={name}_1K-JPG.zip")
        archive, maps = zipfile.ZipFile(io.BytesIO(data)), {}
        for entry in archive.namelist():
            for kind in ("Color", "NormalGL", "Roughness", "Metalness", "AmbientOcclusion"):
                if entry.endswith(f"_{kind}.jpg"):
                    maps[kind] = pixels(archive.read(entry))
        return maps, hashlib.sha256(data).hexdigest()
    index = json.loads(fetch(f"{name}.json", f"https://api.polyhaven.com/files/{name}"))
    read = lambda kind: fetch(f"{name}-{kind}.jpg", index[kind]["1k"]["jpg"]["url"])
    colour, normal, arm = read("Diffuse"), read("nor_gl"), read("arm")
    packed = pixels(arm)
    one = lambda c: np.repeat(packed[..., c:c + 1], 3, 2)
    return {"Color": pixels(colour), "NormalGL": pixels(normal), "AmbientOcclusion": one(0), "Roughness": one(1), "Metalness": one(2)}, hashlib.sha256(colour + normal + arm).hexdigest()

def blur(a, sigma):
    # Wraps round, as the photograph does.
    f = np.fft.fftfreq(SIZE)[:, None] ** 2 + np.fft.rfftfreq(SIZE)[None] ** 2
    k = np.exp(-2 * (np.pi * sigma) ** 2 * f)
    return np.stack([np.fft.irfft2(np.fft.rfft2(a[..., c]) * k, (SIZE, SIZE)) for c in range(a.shape[-1])], -1)

def bake(name, o):
    maps, digest = photograph(name)
    colour, one = maps["Color"] ** 2.2, np.ones((SIZE, SIZE), np.float32)
    rough = maps["Roughness"][..., 0] if "Roughness" in maps else one * .7
    metal = maps["Metalness"][..., 0] if "Metalness" in maps else one * 0
    shade = maps["AmbientOcclusion"][..., 0] if "AmbientOcclusion" in maps else one
    if "grey" in o:
        grey = (colour * np.array([.25, .6, .15], np.float32)).sum(-1, keepdims=True)
        colour = colour * (1 - o["grey"]) + grey * o["grey"]
    if "flat" in o:
        low = blur(colour, 90)
        colour = colour * (low.mean((0, 1)) / np.maximum(low, 1e-3)) ** o["flat"]
    if "tone" in o:
        colour = colour * (np.array(o["tone"], np.float32) / colour.mean((0, 1)))
    colour = np.clip(colour * o.get("gain", 1), 0, 1)
    if "metal" in o:
        metal = one * o["metal"]
    return colour ** (1 / 2.2), maps["NormalGL"], np.stack([shade, np.clip(rough * o.get("rough", 1), .05, 1), metal], -1), digest

def save(p, path, quality):
    Image.fromarray((np.clip(p, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=quality, subsampling=0, optimize=True)

out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
def make(item):
    name, (source, options) = item
    colour, normal, orm, digest = bake(source, options)
    save(colour, out / f"{name}-color.jpg", 86)
    save(normal, out / f"{name}-normal.jpg", 88)
    save(orm, out / f"{name}-orm.jpg", 82)
    return {"name": name, "photograph": source, "from": "ambientCG" if source[0].isupper() else "Poly Haven", "sha256": digest, "mean": [round(float(v), 4) for v in (colour ** 2.2).mean((0, 1))]}

# Three at a time: each holds some 200 MB. Name finishes after the folder to bake only those.
only = sys.argv[2:]
with ProcessPoolExecutor(3, mp_context=multiprocessing.get_context("fork")) as pool:
    made = list(pool.map(make, [f for f in F.items() if not only or f[0] in only]))
listed = {f["name"]: f for f in (json.loads((out / "finishes.json").read_text()) if (out / "finishes.json").exists() else [])} | {f["name"]: f for f in made}
(out / "finishes.json").write_text(json.dumps([listed[name] for name in F], indent=1))
print(len(made), "finishes")
