FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ANNOTATOR_DATA_DIR=/data \
    ANNOTATOR_STATIC_DIR=/app/static \
    ANNOTATOR_PORT=8787

WORKDIR /app

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY app /app/app
COPY static /app/static

RUN mkdir -p /data/assets /data/snapshots /data/diff_cache /data/page_renders

EXPOSE 8787

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8787"]
