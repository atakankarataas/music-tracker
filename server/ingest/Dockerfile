FROM python:3.13-slim
WORKDIR /app
RUN pip install --no-cache-dir psycopg2-binary==2.9.13 requests==2.34.2
COPY ingest/ ingest/
COPY db/migrations/ db/migrations/
USER nobody
ENV PYTHONDONTWRITEBYTECODE=1
