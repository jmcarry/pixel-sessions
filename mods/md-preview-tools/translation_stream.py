"""Read OpenAI Chat Completions events and forward text to one local view."""
from contextlib import contextmanager
import http.client
import json
import socket
import time

MAX_RESPONSE = 1024 * 1024


def text_content(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(part["text"] for part in content if isinstance(part, dict)
                       and part.get("type") == "text" and isinstance(part.get("text"), str))
    return ""


def events(response):
    """Read complete SSE events without buffering the entire HTTP response."""
    remaining = MAX_RESPONSE
    lines = []
    while True:
        line = response.readline(remaining + 1)
        if len(line) > remaining:
            raise ValueError("The response exceeded 1 MiB. Select a shorter passage.")
        remaining -= len(line)
        if line.startswith(b"data:"):
            lines.append(line[5:].strip())
        elif not line.strip() and lines:
            yield b"\n".join(lines)
            lines = []
        if not line:
            break


def read_stream(response, publish=None):
    chunks = []
    pending = []
    last = 0
    finished = False
    reason = None
    try:
        for event in events(response):
            if event == b"[DONE]":
                finished = True
                break
            packet = json.loads(event)
            if not isinstance(packet, dict) or "error" in packet:
                break
            for choice in packet.get("choices") or []:
                if choice.get("index", 0) != 0:
                    continue
                delta = choice.get("delta") or choice.get("message") or {}
                text = text_content(delta.get("content"))
                if text:
                    chunks.append(text)
                    if publish:
                        pending.append(text)
                        now = time.monotonic()
                        if now - last >= 0.08:
                            publish("".join(pending))
                            pending.clear()
                            last = now
                if choice.get("finish_reason"):
                    reason = choice["finish_reason"]
                    finished = True
    except (ValueError, TypeError, AttributeError, OSError, http.client.HTTPException):
        if not chunks:
            raise ValueError("Translation stream interrupted. Retry or disable streaming in Settings.") from None
    text = "".join(chunks).strip()
    if not text:
        raise ValueError("No translation in the response. Check the model or disable streaming.")
    return {"text": text, "truncated": reason == "length", "interrupted": not finished}


@contextmanager
def updates(pipe, enabled):
    """Publish the ephemeral port before the request pipe opens.

    The nonce comes from the private FIFO. Only translated deltas go over
    loopback. The normal helper output is authoritative if the view disconnects.
    """
    if not enabled:
        yield None
        return
    port = pipe.with_suffix(".port")
    with socket.socket() as listener:
        try:
            listener.bind(("127.0.0.1", 0))
            listener.listen(1)
            listener.settimeout(1.5)
            port.write_text(str(listener.getsockname()[1]), encoding="ascii")
        except OSError:
            yield None
            return
        try:
            yield listener
        finally:
            port.unlink(missing_ok=True)


def connect_view(listener, nonce):
    if not listener or not nonce:
        return None
    client = None
    try:
        client, _ = listener.accept()
        client.settimeout(0.5)
        expected = nonce.encode("ascii")
        if client.recv(len(expected), socket.MSG_WAITALL) == expected:
            return client
    except OSError:
        pass
    finally:
        listener.close()
    if client:
        client.close()
    return None


def publish_delta(client, text):
    if client.fileno() < 0:
        return
    try:
        # ASCII JSON may be split between reads, even within a Unicode escape.
        client.sendall((json.dumps(text, ensure_ascii=True) + "\n").encode("ascii"))
    except OSError:
        client.close()
