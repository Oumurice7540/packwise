"""CPU inference for OpenCV Zoo YOLOX-S (COCO, 640x640)."""
import hashlib
import os
import threading
import urllib.request
from pathlib import Path
from tempfile import NamedTemporaryFile

# Limit the decoder before OpenCV is imported, even for tiny compressed files.
os.environ["OPENCV_IO_MAX_IMAGE_PIXELS"] = "2000000"
import cv2
import numpy as np

MODEL = Path(__file__).with_name("yolox.onnx")
URL = ("https://media.githubusercontent.com/media/opencv/opencv_zoo/main/"
       "models/object_detection_yolox/object_detection_yolox_2022nov.onnx")
CHECKSUM = "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063"
SIDE = 640
MIN_SCORE = 0.4

# COCO class indices. Omit people, animals, vehicles and background furniture.
PRODUCTS = {
    24: "背包", 25: "雨傘", 26: "手提包", 27: "領帶", 28: "行李箱",
    29: "飛盤", 32: "球", 35: "棒球手套", 39: "瓶子", 40: "高腳杯",
    41: "杯子", 42: "叉子", 43: "刀具", 44: "湯匙", 45: "碗",
    46: "香蕉", 47: "蘋果", 48: "三明治", 49: "柳橙", 50: "花椰菜",
    51: "紅蘿蔔", 52: "熱狗", 53: "披薩", 54: "甜甜圈", 55: "蛋糕",
    58: "盆栽", 63: "筆記型電腦", 64: "滑鼠", 65: "遙控器", 66: "鍵盤",
    67: "手機", 70: "烤麵包機", 73: "書籍", 74: "時鐘", 75: "花瓶",
    76: "剪刀", 77: "玩偶熊", 78: "吹風機", 79: "牙刷",
}


def ensure_model():
    if MODEL.exists():
        if hashlib.sha256(MODEL.read_bytes()).hexdigest() != CHECKSUM:
            raise RuntimeError("模型校驗失敗。請刪除 yolox.onnx 後重試。")
        return
    print("首次啟動，下載 OpenCV Zoo YOLOX-S（36 MB）…", flush=True)
    max_bytes = 40_000_000
    with urllib.request.urlopen(URL, timeout=90) as response:
        buf = bytearray()
        while True:
            chunk = response.read(262_144)
            if not chunk:
                break
            if len(buf) + len(chunk) > max_bytes:
                raise RuntimeError("下載的模型大小超出預期。")
            buf.extend(chunk)
        data = bytes(buf)
    if hashlib.sha256(data).hexdigest() != CHECKSUM:
        raise RuntimeError("下載的模型未通過校驗，請確認網路後重試。")
    tmp_path = None
    try:
        with NamedTemporaryFile(dir=MODEL.parent, suffix=".tmp", delete=False) as tmp:
            tmp_path = Path(tmp.name)
            tmp.write(data)
        tmp_path.replace(MODEL)
        tmp_path = None
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink(missing_ok=True)


def anchors():
    levels = []
    for stride in (8, 16, 32):
        side = SIDE // stride
        y, x = np.indices((side, side))
        levels.append(np.stack((x, y, np.full_like(x, stride)), axis=-1).reshape(-1, 3))
    return np.concatenate(levels).astype(np.float32)


GRID = anchors()


def decode(predictions, width, height, scale):
    labels = predictions[:, 5:].argmax(axis=1)
    scores = predictions[:, 4] * predictions[:, 5:].max(axis=1)
    valid = (scores >= MIN_SCORE) & np.isin(labels, list(PRODUCTS))
    if not valid.any():
        return []
    grid, rows = GRID[valid], predictions[valid]
    labels, scores = labels[valid], scores[valid]
    stride = grid[:, 2:] / scale
    centers = (rows[:, :2] + grid[:, :2]) * stride
    half = np.exp(rows[:, 2:4]) * stride / 2
    bounds = [width, height]
    lo = np.clip(centers - half, 0, bounds)
    hi = np.clip(centers + half, 0, bounds)
    boxes = np.hstack((lo, hi - lo))
    keep = cv2.dnn.NMSBoxesBatched(
        boxes.tolist(), scores.tolist(), labels.tolist(), MIN_SCORE, 0.5
    )
    return [
        dict(category=int(labels[i]), name=PRODUCTS[labels[i]],
             score=round(float(scores[i]), 3), box=boxes[i].round().astype(int).tolist())
        for i in keep if min(boxes[i, 2:]) >= 2
    ]


def read_image(jpeg):
    if not jpeg.startswith(b"\xff\xd8"):
        raise ValueError("請使用 JPEG")
    try:
        image = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8),
                             cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
    except cv2.error as error:
        raise ValueError("無法解碼影像") from error
    if image is None:
        raise ValueError("無法解碼影像")
    return image


class Detector:
    def __init__(self):
        ensure_model()
        cv2.setNumThreads(min(os.cpu_count() or 1, 4))
        self.net = cv2.dnn.readNetFromONNX(np.frombuffer(MODEL.read_bytes(), dtype=np.uint8))
        self.lock = threading.Lock()

    def detect(self, jpeg):
        image = read_image(jpeg)
        height, width = image.shape[:2]
        scale = SIDE / max(width, height)
        w, h = max(1, int(width * scale)), max(1, int(height * scale))
        padded = np.full((SIDE, SIDE, 3), 114, dtype=np.uint8)
        padded[:h, :w] = cv2.resize(image, (w, h))
        blob = cv2.dnn.blobFromImage(padded, swapRB=True)
        # OpenCV's network owns mutable input and output buffers.
        with self.lock:
            self.net.setInput(blob)
            output = self.net.forward()[0]
            return decode(output, width, height, scale)
