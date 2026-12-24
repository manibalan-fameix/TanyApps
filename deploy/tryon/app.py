"""Tany try-on service: one HTTP endpoint around FASHN VTON v1.5.

A shopper's photo and a garment photo go in, one picture of the shopper wearing the garment comes out. Nothing is written to disk
and nothing is logged about the pictures: the shopper's photo lives in memory for the length of one request.

Only the Tany app calls this, with the shared secret in TRYON_SECRET. One GPU runs one picture at a time; a short queue waits,
and anything past it is told to try again (503) so a burst cannot pile up minutes of work.

Environment:
  TRYON_SECRET      required, the bearer token the Tany app sends
  TRYON_WEIGHTS     folder of FASHN weights (default ./weights)
  TRYON_DEVICE      cuda | mps | cpu (default: cuda if present, else mps, else cpu)
  TRYON_MAX_QUEUE   pictures allowed to wait behind the one running (default 4)
  TRYON_STEPS       diffusion steps when the caller does not say (default 30; 20 is faster, 50 finer)
"""

from __future__ import annotations

import asyncio
import hmac
import io
import logging
import os
import time
from contextlib import asynccontextmanager

import torch
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from PIL import Image, ImageOps, UnidentifiedImageError

log = logging.getLogger("tryon")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

SECRET = os.environ.get("TRYON_SECRET", "")
WEIGHTS = os.environ.get("TRYON_WEIGHTS", "./weights")
MAX_QUEUE = int(os.environ.get("TRYON_MAX_QUEUE", "4"))
DEFAULT_STEPS = int(os.environ.get("TRYON_STEPS", "30"))
MAX_UPLOAD = 8 * 1024 * 1024  # bytes per photo
MAX_SIDE = 1280  # longer side kept; the model works at 576x864 anyway
CATEGORIES = {"tops", "bottoms", "one-pieces"}
PHOTO_TYPES = {"model", "flat-lay"}

Image.MAX_IMAGE_PIXELS = 40_000_000  # refuse decompression bombs


def pick_device() -> str:
    wanted = os.environ.get("TRYON_DEVICE")
    if wanted:
        return wanted
    if torch.cuda.is_available():
        return "cuda"
    if torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def allow_apple_gpu() -> None:
    """Development on a Mac: Apple's GPU has no float64, which FASHN's rotary position code asks for. Same maths in float32."""
    from einops import rearrange
    from fashn_vton import tryon_mmdit

    def rope(pos: torch.Tensor, dim: int, theta: int) -> torch.Tensor:
        assert dim % 2 == 0
        scale = torch.arange(0, dim, 2, dtype=torch.float32, device=pos.device) / dim
        omega = 1.0 / (theta**scale)
        out = torch.einsum("...n,d->...nd", pos.float(), omega)
        out = torch.stack([torch.cos(out), -torch.sin(out), torch.sin(out), torch.cos(out)], dim=-1)
        return rearrange(out, "b n d (i j) -> b n d i j", i=2, j=2).float()

    tryon_mmdit.rope = rope


state: dict = {"pipeline": None, "device": None, "waiting": 0}
gpu = asyncio.Lock()


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not SECRET:
        raise RuntimeError("Set TRYON_SECRET before starting the try-on service.")
    from fashn_vton import TryOnPipeline  # heavy import, after the secret check

    device = pick_device()
    if device == "mps":
        allow_apple_gpu()
    started = time.monotonic()
    pipeline = TryOnPipeline(weights_dir=WEIGHTS, device=device)
    if device == "mps":
        # FASHN only picks bfloat16 on NVIDIA. On a Mac full precision needs more memory than an 8 GB machine has.
        pipeline.inference_dtype = torch.bfloat16
        pipeline.tryon_model.to(dtype=torch.bfloat16)
        torch.mps.empty_cache()
    state["pipeline"] = pipeline
    state["device"] = device
    log.info("model ready on %s in %.1fs", device, time.monotonic() - started)
    yield


app = FastAPI(title="Tany try-on", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


def check_secret(authorization: str | None) -> None:
    given = (authorization or "").removeprefix("Bearer ").strip()
    if not SECRET or not hmac.compare_digest(given.encode(), SECRET.encode()):
        raise HTTPException(status_code=401, detail="Not allowed")


async def read_photo(upload: UploadFile, what: str) -> Image.Image:
    data = await upload.read(MAX_UPLOAD + 1)
    if not data:
        raise HTTPException(status_code=400, detail=f"The {what} photo is missing.")
    if len(data) > MAX_UPLOAD:
        raise HTTPException(status_code=413, detail=f"The {what} photo is too large.")
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)  # phone photos are often stored sideways
        img = img.convert("RGB")  # also drops EXIF, location included
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(status_code=415, detail=f"The {what} file is not a photo we can use.") from None
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    return img


@app.get("/health")
async def health() -> dict:
    return {"ok": state["pipeline"] is not None, "device": state["device"], "busy": gpu.locked(), "waiting": state["waiting"]}


@app.post("/tryon")
async def tryon(
    person: UploadFile = File(...),
    garment: UploadFile = File(...),
    category: str = Form(...),
    garment_photo_type: str = Form("model"),
    steps: int = Form(0),
    authorization: str | None = Header(default=None),
):
    check_secret(authorization)
    if category not in CATEGORIES:
        raise HTTPException(status_code=400, detail="category must be tops, bottoms or one-pieces")
    if garment_photo_type not in PHOTO_TYPES:
        raise HTTPException(status_code=400, detail="garment_photo_type must be model or flat-lay")
    steps = steps if 10 <= steps <= 50 else DEFAULT_STEPS

    person_img = await read_photo(person, "person")
    garment_img = await read_photo(garment, "garment")

    if state["waiting"] >= MAX_QUEUE:
        return JSONResponse({"detail": "Busy, try again in a minute."}, status_code=503, headers={"Retry-After": "30"})
    state["waiting"] += 1
    try:
        await gpu.acquire()
    finally:
        state["waiting"] -= 1
    try:
        started = time.monotonic()
        result = await run_in_threadpool(
            state["pipeline"],
            person_image=person_img,
            garment_image=garment_img,
            category=category,
            garment_photo_type=garment_photo_type,
            num_samples=1,
            num_timesteps=steps,
        )
        took = time.monotonic() - started
    finally:
        gpu.release()
    # Only timing and settings are logged, never anything about the pictures.
    log.info("tryon %s %s steps=%d took=%.1fs", category, garment_photo_type, steps, took)

    out = io.BytesIO()
    result.images[0].save(out, format="JPEG", quality=90)
    return Response(content=out.getvalue(), media_type="image/jpeg", headers={"Cache-Control": "no-store", "X-Tryon-Seconds": f"{took:.1f}"})
