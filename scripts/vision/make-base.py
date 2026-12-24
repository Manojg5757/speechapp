"""
Makes src/vision/base.json and public/vision/model-1.bin (only needed when src/types.json,
the catalogue photos or the model change). Runs on the owner's PC, never on the phone.

  python slim-model.py model_quantized.onnx vision.onnx     # keep only the image half
  python make-base.py  <folder with model_quantized.onnx + tokenizer.json> vision.onnx

Model: huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX (MIT, Microsoft).
Needs: numpy, pillow, onnxruntime, tokenizers.
"""
import base64, glob, gzip, json, os, sys
import numpy as np, onnxruntime as ort
from PIL import Image, ImageEnhance, ImageFilter
from tokenizers import Tokenizer

folder, vision = sys.argv[1:3]
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TYPES = json.load(open(ROOT + "/src/types.json", encoding="utf8")); KEYS = [t["key"] for t in TYPES]
PHOTO_TYPE = {"roll": "teflon", "tape": "instape", "coil": "wire", "plug": "rawl", "nails": "nail"}
SAY = ["a photo of %s.", "a close-up photo of %s.", "%s on a white background.", "a photo of %s in a hardware shop."]
unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)

full, eye = ort.InferenceSession(folder + "/model_quantized.onnx"), ort.InferenceSession(vision)
tok = Tokenizer.from_file(folder + "/tokenizer.json")
def words(lines):
    ids = [tok.encode(s).ids for s in lines]; n = max(map(len, ids))
    return unit(full.run(["text_embeds"], {
        "input_ids": np.array([x + [49407] * (n - len(x)) for x in ids], "int64"),
        "attention_mask": np.array([[1] * len(x) + [0] * (n - len(x)) for x in ids], "int64"),
        "pixel_values": np.zeros((1, 3, 224, 224), "f")})[0])
MEAN, STD = np.array([0.48145466, 0.4578275, 0.40821073]), np.array([0.26862954, 0.26130258, 0.27577711])
def look(im):
    im = im.convert("RGBA"); bg = Image.new("RGBA", im.size, "white"); bg.alpha_composite(im); im = bg.convert("RGB")
    s = 224 / min(im.size); w, h = round(im.width * s), round(im.height * s); l, t = (w - 224) // 2, (h - 224) // 2
    x = np.asarray(im.resize((w, h), Image.BICUBIC).crop((l, t, l + 224, t + 224))) / 255
    return unit(eye.run(None, {"pixel_values": ((x - MEAN) / STD).transpose(2, 0, 1)[None].astype("f")})[0][0])
rng = np.random.default_rng(1)
def counter(im):  # a rough stand-in for a photo taken at the counter
    a = np.asarray(im.convert("RGBA")).copy()
    if a[..., 3].min() == 255: a[..., 3] = np.where(a[..., :3].min(-1) > 238, 0, 255)
    im = Image.fromarray(a); s = int(max(im.size) * 1.7); k = rng.uniform(.6, 1.1)
    c = Image.new("RGBA", (s, s), tuple(int(x) for x in rng.integers(60, 200, 3)) + (255,))
    im = im.resize((int(im.width * k), int(im.height * k))).rotate(rng.uniform(-60, 60), expand=True)
    c.paste(im, ((s - im.width) // 2, (s - im.height) // 2), im)
    return ImageEnhance.Brightness(c.convert("RGB")).enhance(rng.uniform(.6, 1.3)).resize((400, 400)).filter(ImageFilter.GaussianBlur(rng.uniform(0, 1.5)))

text = unit(np.array([words([p % s for s in t["say"] for p in SAY]).mean(0) for t in TYPES]))
files = sorted(glob.glob(ROOT + "/public/products/*.*g"))
kinds = [PHOTO_TYPE.get(n, n) for n in (os.path.basename(f).split(".")[0] for f in files)]
photos = [Image.open(f) for f in files]
clean = np.array([look(p) for p in photos]); every = np.concatenate([clean, [look(counter(p)) for p in photos for _ in range(5)]])
mean = every.mean(0); s = every @ text.T; off = s.mean(0); b64 = lambda b: base64.b64encode(b).decode()
small = lambda v: b64(np.round(v / abs(v).max(-1, keepdims=True) * 127).astype("int8").tobytes())
json.dump({"dim": 512, "mean": b64(mean.astype("<f4").tobytes()), "types": KEYS, "text": small(text), "offset": [round(float(o), 4) for o in off],
           "sd": round(float((s - off).std()), 4), "photoTypes": kinds, "photos": small(unit(clean - mean))}, open(ROOT + "/src/vision/base.json", "w"))
open(ROOT + "/public/vision/model-1.bin", "wb").write(gzip.compress(open(vision, "rb").read(), 9, mtime=0))
