# Tany try-on service (FASHN VTON v1.5) for one NVIDIA GPU. Build from this folder:
#   docker build -t tany-tryon deploy/tryon
#   docker run --gpus all -p 8080:8080 -e TRYON_SECRET=... tany-tryon
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

RUN apt-get update && apt-get install -y --no-install-recommends git libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*

# FASHN pinned to one commit so a change upstream cannot slip in unseen. Update on purpose.
ARG FASHN_REF=main
RUN git clone https://github.com/fashn-AI/fashn-vton-1.5.git /opt/fashn && cd /opt/fashn && git checkout "$FASHN_REF" \
 && pip install --no-cache-dir -e . fastapi==0.115.* "uvicorn[standard]==0.32.*" python-multipart==0.0.*

WORKDIR /opt/fashn
# Weights (~2 GB) and the human parser (~244 MB) are baked in, so a new machine starts without downloading.
ENV HF_HOME=/opt/hf
RUN python scripts/download_weights.py --weights-dir /opt/fashn/weights \
 && python -c "from fashn_human_parser import FashnHumanParser; FashnHumanParser(device='cpu')"

COPY app.py /opt/fashn/tany_app.py

RUN useradd --system --uid 10001 tryon && chown -R tryon /opt/hf
USER tryon
ENV TRYON_WEIGHTS=/opt/fashn/weights TRYON_DEVICE=cuda
EXPOSE 8080
CMD ["uvicorn", "tany_app:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1"]
