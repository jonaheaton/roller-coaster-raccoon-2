FROM python:3.12-slim
RUN pip install --no-cache-dir websockets==15.*
COPY relay.py /app/relay.py
EXPOSE 8787
CMD ["python3", "/app/relay.py", "--port", "8787"]
