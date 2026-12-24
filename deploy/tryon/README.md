# Try-on service (prepared, not provisioned)

Virtual try-on for clothing shops: a customer's photo and a product photo go in, a picture of the customer wearing it comes out.
It runs [FASHN VTON v1.5](https://github.com/fashn-AI/fashn-vton-1.5) behind one endpoint (`app.py`). The Tany app calls it from
`/api/t/try-on` with a shared secret; customers never reach it directly. Nothing here creates paid resources: a person chooses
the host.

## Licence: read before real customers use it

- FASHN VTON v1.5 (the try-on model, the pose model DWPose and the detector YOLOX) is **Apache-2.0**, so commercial use is allowed.
- FASHN's **human parser** (`fashn-human-parser`), which the pipeline always runs, uses the **NVIDIA SegFormer licence**:
  "non-commercially means for research or evaluation purposes only". Testing and demos are fine. Before shops' customers use
  it, either get written permission from FASHN or swap the parser for one licensed for commercial use.

## Privacy

- The customer's photo lives only in memory for one request: never written to disk, never logged. Only the timing and the
  settings are logged.
- The Tany app does not store the photo or the result either; the result lives in the customer's browser tab.

## Run it

**On a GPU machine (Docker):**

```
docker build -t tany-tryon deploy/tryon
docker run --gpus all -p 8080:8080 -e TRYON_SECRET=<long random> tany-tryon
curl localhost:8080/health
```

**On a Mac (development only, slow):** see "Local test" below.

Then in the Tany app set `TRYON_URL` (for example `https://tryon.example.in`) and `TRYON_SECRET`. Put the service behind HTTPS
(Caddy or a Cloudflare Tunnel); it should not be open to the internet without one.

## Endpoint

- `GET /health`: `{ ok, device, busy, waiting }`
- `POST /tryon` (multipart, `Authorization: Bearer <TRYON_SECRET>`): `person` and `garment` photos (8 MB each at most),
  `category` = `tops` | `bottoms` | `one-pieces`, optional `garment_photo_type` = `model` | `flat-lay`, optional `steps` (10 to 50).
  Returns a JPEG at 576x864. One picture at a time per GPU; past 4 waiting it answers 503 so the app says "busy, try again".

## GPU and cost (E2E Networks, India, checked 2026-12-22, excl. GST)

The model needs about 8 GB of GPU memory, so any card E2E lists will do.

| GPU | Memory | Per hour | Always on (720 h) |
|---|---|---|---|
| T4 | 16 GB | Rs 30 | about Rs 21,600 a month |
| L4 | 24 GB | Rs 49 | about Rs 35,280 a month |

- Billing is per minute; Delhi NCR and Chennai; no spot prices for T4 or L4.
- **TIR model endpoints** can scale to zero ("set active workers to zero") from an indicative Rs 49/hour while a worker runs. That
  suits a trial: no traffic, no bill, but the first picture after an idle spell waits for the model to load.
- FASHN quotes about 5 s a picture on an H100; a T4 or L4 is slower (measure before sizing). At, say, 15 s a picture an L4 makes
  about 240 pictures an hour, so roughly Rs 0.20 a picture when busy. Idle time is what costs money.

Suggested path: try a TIR endpoint scaling to zero with a custom container (this Dockerfile) on an L4; move to an always-on VM only
if shops use it all day.

## Local test (Mac, Apple GPU)

```
cd ~/tany-tryon/fashn-vton-1.5 && source .venv/bin/activate
TRYON_SECRET=dev TRYON_DEVICE=mps TRYON_STEPS=20 uvicorn --app-dir /Users/vishnu01/tany/deploy/tryon app:app --port 8090
```

and in the Tany app's `.env.local`: `TRYON_URL=http://localhost:8090`, `TRYON_SECRET=dev`.
