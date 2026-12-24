"""
Makes the camera's image model, small enough for a phone. Runs on the owner's PC.

  python export-model.py <folder with open_clip_model.safetensors> vision.onnx

Model: huggingface.co/timm/PE-Core-S-16-384 (Meta Perception Encoder, Apache-2.0: shop use is allowed).
Only the image half is kept, for 256 × 256 pictures, with 8-bit weights: 98 MB → 26 MB.
Needs: torch, open_clip_torch, timm, onnx, onnxruntime.
"""
import os, sys, tempfile
import onnx, open_clip, torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process

folder, out = sys.argv[1:3]
model = open_clip.create_model("PE-Core-S-16-384", pretrained=folder + "/open_clip_model.safetensors", force_image_size=256).eval()

class Eye(torch.nn.Module):
    def __init__(self): super().__init__(); self.eye = model.visual
    def forward(self, pixel_values): return self.eye(pixel_values)

tmp = tempfile.mkdtemp(); full, ready = tmp + "/full.onnx", tmp + "/ready.onnx"
torch.onnx.export(Eye().eval(), (torch.randn(1, 3, 256, 256),), full, input_names=["pixel_values"], output_names=["image_embeds"], opset_version=17, dynamo=False)
quant_pre_process(full, ready, skip_symbolic_shape=True)
quantize_dynamic(ready, out, weight_type=QuantType.QUInt8, per_channel=True, op_types_to_quantize=["MatMul", "Gemm"])

# The export repeats the same table in every layer: keep one copy
m = onnx.load(out); first, same, keep, nodes = {}, {}, [], []
for n in m.graph.node:
    if n.op_type == "Constant" and n.attribute[0].name == "value": t = n.attribute[0].t; t.name = n.output[0]; m.graph.initializer.append(t)
    else: nodes.append(n)
for t in m.graph.initializer:
    k = (t.data_type, tuple(t.dims), onnx.numpy_helper.to_array(t).tobytes())
    if k in first: same[t.name] = first[k]
    else: first[k] = t.name; keep.append(t)
for n in nodes:
    for i, name in enumerate(n.input): n.input[i] = same.get(name, name)
keep, nodes = [onnx.TensorProto.FromString(t.SerializeToString()) for t in keep], [onnx.NodeProto.FromString(n.SerializeToString()) for n in nodes]
del m.graph.initializer[:]; del m.graph.node[:]; m.graph.initializer.extend(keep); m.graph.node.extend(nodes)
onnx.save(m, out); print(f"{os.path.getsize(out) / 1e6:.1f} MB")
