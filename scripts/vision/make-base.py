"""
Makes src/vision/base.json and public/vision/model-2.bin (only needed when src/types.json,
the catalogue photos or the model change). Runs on the owner's PC, never on the phone.

  python export-model.py <folder with open_clip_model.safetensors> vision.onnx
  python make-base.py    <the same folder> vision.onnx [<folder of product pictures>]

Product pictures are named <product id>.png, or <product id>~2.png for more of the same product. Only their looks (numbers) go in base.json: a
supplier's pictures are not ours to publish. Left out, the looks already there are kept.

A different model gives different numbers: raise VERSION, and the looks taught with the
old one are left alone and no longer used (src/learn.js).
Needs: numpy, pillow, onnxruntime, torch, open_clip_torch.
"""
import base64, glob, gzip, json, os, sys
import numpy as np, onnxruntime as ort, open_clip, torch
from PIL import Image, ImageEnhance, ImageFilter

VERSION, SIZE = 2, 256
folder, vision = sys.argv[1:3]
own = sys.argv[3] if len(sys.argv) > 3 else None
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TYPES = json.load(open(ROOT + "/src/types.json", encoding="utf8"))
PHOTO_TYPE = {"roll": "teflon", "tape": "instape", "coil": "wire", "plug": "rawl", "nails": "nail"}
SAY = ["a photo of %s.", "a close-up photo of %s.", "a photo of a hand holding %s.", "a photo of %s on a table."]
unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)

full = open_clip.create_model("PE-Core-S-16-384", pretrained=folder + "/open_clip_model.safetensors", force_image_size=SIZE).eval()
tok, eye = open_clip.get_tokenizer("PE-Core-S-16-384"), ort.InferenceSession(vision)
@torch.no_grad()
def words(phrases):
    lines = [s % p for p in phrases for s in SAY]
    e = np.concatenate([full.encode_text(tok(lines[i:i + 64])).numpy() for i in range(0, len(lines), 64)])
    return unit(unit(e).reshape(len(phrases), len(SAY), -1).mean(1))
def look(im):
    im = im.convert("RGBA"); bg = Image.new("RGBA", im.size, "white"); bg.alpha_composite(im); im = bg.convert("RGB")
    s = min(im.size); l, t = (im.width - s) // 2, (im.height - s) // 2
    x = np.asarray(im.crop((l, t, l + s, t + s)).resize((SIZE, SIZE), Image.BICUBIC), dtype="f") / 255
    return unit(eye.run(None, {"pixel_values": ((x - .5) / .5).transpose(2, 0, 1)[None]})[0][0])
rng = np.random.default_rng(1)
def counter(im):  # a rough stand-in for a photo taken at the counter
    a = np.asarray(im.convert("RGBA")).copy()
    if a[..., 3].min() == 255: a[..., 3] = np.where(a[..., :3].min(-1) > 238, 0, 255)
    im = Image.fromarray(a); s = int(max(im.size) * 1.7); k = rng.uniform(.6, 1.1)
    c = Image.new("RGBA", (s, s), tuple(int(x) for x in rng.integers(60, 200, 3)) + (255,))
    im = im.resize((int(im.width * k), int(im.height * k))).rotate(rng.uniform(-60, 60), expand=True)
    c.paste(im, ((s - im.width) // 2, (s - im.height) // 2), im)
    return ImageEnhance.Brightness(c.convert("RGB")).enhance(rng.uniform(.6, 1.3)).resize((400, 400)).filter(ImageFilter.GaussianBlur(rng.uniform(0, 1.5)))

files = sorted(glob.glob(ROOT + "/public/products/*.*g"))
kinds = [PHOTO_TYPE.get(n, n) for n in (os.path.basename(f).split(".")[0] for f in files)]
photos = [Image.open(f) for f in files]
clean = np.array([look(p) for p in photos]); mean = np.concatenate([clean, [look(counter(p)) for p in photos for _ in range(3)]]).mean(0)
OUT = ROOT + "/src/vision/base.json"
items = sorted(glob.glob(own + "/*.png")) if own else []
b64 = lambda b: base64.b64encode(b).decode()
small = lambda v: b64(np.round(v / abs(v).max(-1, keepdims=True) * 127).astype("int8").tobytes())
if items: kept = {"itemIds": [os.path.basename(f)[:-4].split("~")[0] for f in items], "items": small(unit(np.array([look(Image.open(f)) for f in items]) - mean))}
else: old = json.load(open(OUT)); kept = {k: old[k] for k in ("itemIds", "items") if k in old}
json.dump({"version": VERSION, "dim": clean.shape[1], "mean": b64(mean.astype("<f4").tobytes()),
           "types": [t["key"] for t in TYPES for _ in t["say"]], "text": small(words([p for t in TYPES for p in t["say"]])),
           "photoTypes": kinds, "photos": small(unit(clean - mean)), **kept}, open(OUT, "w"))
open(ROOT + f"/public/vision/model-{VERSION}.bin", "wb").write(gzip.compress(open(vision, "rb").read(), 9, mtime=0))
