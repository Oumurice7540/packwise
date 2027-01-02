"""Run Packwise and the vision API on one loopback-only origin."""
import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from detector import Detector, PRODUCTS, read_image
from calibration import calibrate,corners
from geometry import analyze, example
import depth
import zxingcpp
import cv2
import numpy as np

Mode = Literal["detect","top","side","ar","l_bracket","barcode","board","depth"]

ROOT = Path(__file__).parent
LIMIT = 1_500_000


@asynccontextmanager
async def lifespan(app):
    app.state.detector = Detector()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        origin = request.headers.get("origin")
        fetch_site = request.headers.get("sec-fetch-site")
        base = str(request.base_url).rstrip("/")
        if (origin and origin != base) or (fetch_site and fetch_site not in ("same-origin", "none")):
            return JSONResponse(status_code=403, content={"detail": "僅限同源存取"})
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    return response


@app.get("/")
def page():
    return FileResponse(ROOT / "Packwise.html", headers={"Cache-Control": "no-store"})


@app.get("/board")
def board():
    return FileResponse(ROOT / "board.html")


@app.post("/api/calibrate")
def calibration(size: tuple[int,int], samples: list[list[tuple[float,float]]]):
    try:
        return calibrate(size,samples)
    except (ValueError,cv2.error) as e:
        raise HTTPException(400, str(e)) from e


@app.get("/markers")
def markers():
    return FileResponse(ROOT / "markers.html")


@app.get("/api/vision")
def info():
    return {"model": "YOLOX-S", "categories": list(PRODUCTS.values())}


@app.get("/api/barcode")
def barcode_image(code: str = "PW-001"):
    clean = "".join(ch for ch in code.strip() if 32 <= ord(ch) <= 126)[:64] or "PW-001"
    img = zxingcpp.write_barcode(zxingcpp.BarcodeFormat.Code128, clean, 480, 140)
    return Response(cv2.imencode(".png", np.asarray(img))[1].tobytes(), media_type="image/png")


@app.get("/api/sample")
def sample(mode: Mode="detect"):
    if mode=="depth":
        return FileResponse(ROOT / "tests" / "coffee.png")
    if mode=="barcode":
        code=zxingcpp.write_barcode(zxingcpp.BarcodeFormat.Code128,"PW-001",560,180)
        return Response(cv2.imencode(".png",np.asarray(code))[1].tobytes(), media_type="image/png")
    if mode != "detect":
        return Response(example(mode),media_type="image/png")
    return FileResponse(ROOT / "tests" / "coffee.png")


def in_box(hits, transform):
    """Retain detections whose centers project inside the calibrated rim."""
    inverse = np.linalg.inv(transform)
    visible = []
    for hit in hits:
        x,y,w,h = hit["box"]
        u,v,z = inverse @ [x+w/2,y+h/2,1]
        if z and 0 <= u/z <= 500 and 0 <= v/z <= 500:
            visible.append(hit)
    return visible


@app.post("/api/detect")
async def detect(request: Request, mode: Mode="detect"):
    origin = request.headers.get("origin")
    if origin and origin != str(request.base_url).rstrip("/"):
        raise HTTPException(403, "僅限同源存取")
    if request.headers.get("content-type") != "image/jpeg":
        raise HTTPException(415, "請使用 JPEG")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > LIMIT:
            raise HTTPException(413, "影像過大")
        data.extend(chunk)
    try:
        if mode=="depth":
            try:
                return await run_in_threadpool(lambda: depth.infer(read_image(data)))
            except (OSError,ImportError,RuntimeError) as e:
                raise HTTPException(503,"無法啟動深度模型，請檢查網路與 onnxruntime 安裝。") from e
        if mode=="board":
            return await run_in_threadpool(lambda: corners(read_image(data)))
        if mode=="barcode":
            codes=await run_in_threadpool(lambda: zxingcpp.read_barcodes(read_image(data)))
            return {"codes":list(dict.fromkeys(c.text.strip() for c in codes if 0<len(c.text.strip())<=64))}
        if mode != "detect":
            params=json.loads(request.headers.get("x-registration","null"))
            result = await run_in_threadpool(lambda: analyze(read_image(data),mode,params))
            if mode in ("ar", "l_bracket") and "transform" in result:
                if request.headers.get("x-aux"):
                    return result
                hits = await run_in_threadpool(request.app.state.detector.detect, data)
                result["visible"] = in_box(hits,result["transform"])
            return result
        detections = await run_in_threadpool(request.app.state.detector.detect, data)
    except (TypeError, KeyError, AttributeError, cv2.error, ValueError) as error:
        raise HTTPException(400, str(error)) from error
    return {"detections": detections}


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False)
