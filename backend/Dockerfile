FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# qpdf: password tools (Debian package, Apache-2.0). Installed without recommended packages.
RUN apt-get update \
 && apt-get install -y --no-install-recommends qpdf \
 && rm -rf /var/lib/apt/lists/* \
 && qpdf --version
RUN useradd --system --uid 10001 --no-create-home opentools
WORKDIR /app
COPY requirements.txt .
# The pip cache lives in a BuildKit cache mount, not in the image layer, so rebuilds reuse downloaded wheels.
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
COPY app ./app
ENV OPENTOOLS_ENV=production OPENTOOLS_TEMP_DIR=/jobs
USER 10001
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health').status==200 else 1)"
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
