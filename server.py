"""Run Packwise and the vision API on one loopback-only origin."""
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from detector import Detector, PRODUCTS, read_image
from geometry import analyze, example

Mode = Literal["detect","top","side","ar"]

ROOT = Path(__file__).parent
LIMIT = 1_500_000


@asynccontextmanager
async def lifespan(app):
    app.state.detector = Detector()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.get("/")
def page():
    return FileResponse(ROOT / "Packwise.html", headers={"Cache-Control": "no-store"})


@app.get("/markers")
def markers():
    return FileResponse(ROOT / "markers.html")


@app.get("/api/vision")
def info():
    return {"model": "YOLOX-S", "categories": list(PRODUCTS.values())}


@app.get("/api/sample")
def sample(mode: Mode="detect"):
    if mode != "detect":
        return Response(example(mode),media_type="image/png")
    return FileResponse(ROOT / "tests" / "coffee.png")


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
        if mode != "detect":
            return await run_in_threadpool(lambda: analyze(read_image(data),mode))
        detections = await run_in_threadpool(request.app.state.detector.detect, data)
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    return {"detections": detections}


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False)
