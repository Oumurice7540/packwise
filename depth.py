"""CPU relative inverse depth. Downloads weights only on explicit depth use."""
import base64
import hashlib
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from time import perf_counter
from urllib.request import urlopen

import cv2
import numpy as np

MODEL = Path(__file__).with_name("depth.onnx")
URL = "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx"
SHA = "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d"
_lock = Lock()
_session = None


def load():
    import onnxruntime as ort
    if not MODEL.is_file():
        max_bytes = 40_000_000
        with urlopen(URL, timeout=120) as response:
            buf = bytearray()
            while True:
                chunk = response.read(262_144)
                if not chunk:
                    break
                if len(buf) + len(chunk) > max_bytes:
                    raise ValueError("深度模型大小超出預期。")
                buf.extend(chunk)
            data = bytes(buf)
        if hashlib.sha256(data).hexdigest() != SHA:
            raise ValueError("深度模型下載校驗失敗。")
        tmp_path = None
        try:
            with NamedTemporaryFile(dir=MODEL.parent, suffix=".tmp", delete=False) as f:
                tmp_path = Path(f.name)
                f.write(data)
            tmp_path.replace(MODEL)
            tmp_path = None
        finally:
            if tmp_path is not None and tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
    elif hashlib.sha256(MODEL.read_bytes()).hexdigest() != SHA:
        raise ValueError("深度模型校驗失敗，請移除 depth.onnx 後重試。")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    # Pass raw bytes to avoid Windows non-ASCII file-path issues in native ONNX loaders.
    return ort.InferenceSession(MODEL.read_bytes(), options, providers=["CPUExecutionProvider"])


def infer(image):
    global _session
    h,w = image.shape[:2]
    # Dynamic ONNX shapes, multiples of ViT patch size.
    size = tuple(max(84, round(v/max(h,w)*20)*14) for v in (w,h))
    rgb = cv2.resize(image, size, interpolation=cv2.INTER_AREA)[:,:,::-1]
    pixels = (rgb/255. - [.485,.456,.406]) / [.229,.224,.225]
    tensor = np.ascontiguousarray(pixels.transpose(2,0,1)[None],np.float32)
    with _lock:
        if _session is None:
            _session = load()
        start = perf_counter()
        pred = _session.run(None,{_session.get_inputs()[0].name:tensor})[0][0]
        elapsed = round((perf_counter()-start)*1000)
    lo,hi = np.percentile(pred,[1,99])
    if not np.isfinite([lo,hi]).all() or hi-lo<1e-6:
        raise ValueError("深度變化不足，請調整場景。")
    # High values are nearer. No centimeters or inferred metric scale.
    relative = np.clip((pred-lo)/(hi-lo),0,1)
    near = (relative*255).round().astype('uint8')
    heat = cv2.applyColorMap(near, cv2.COLORMAP_INFERNO)
    encoded = cv2.imencode('.jpg',heat,[cv2.IMWRITE_JPEG_QUALITY,88])[1]
    return dict(width=size[0],height=size[1],ms=elapsed,units="relative",
                near=base64.b64encode(near).decode(),heat=base64.b64encode(encoded).decode())
