import time
from dataclasses import dataclass, field


@dataclass
class BufferedSign:
    text: str
    confidence: float = 0.0
    timestamp: float = field(default_factory=time.time)


class SignContextManager:
    """Buffers sign detections so AI is called by phrase, not by video frame."""

    def __init__(self, pause_seconds: float = 2.6, repeat_window_seconds: float = 0.8):
        self.pause_seconds = pause_seconds
        self.repeat_window_seconds = repeat_window_seconds
        self._buffers: dict[str, list[BufferedSign]] = {}

    def add_detection(self, session_id: str, text: str, confidence: float = 0.0) -> dict:
        clean = " ".join(text.strip().split())
        if not clean:
            return {"ready": False, "phrase": "", "buffer": []}

        buffer = self._buffers.setdefault(session_id, [])
        now = time.time()
        if buffer and buffer[-1].text.upper() == clean.upper() and now - buffer[-1].timestamp < self.repeat_window_seconds:
            return {"ready": False, "phrase": self.get_phrase(session_id), "buffer": [item.text for item in buffer]}

        buffer.append(BufferedSign(text=clean, confidence=confidence, timestamp=now))
        return {"ready": False, "phrase": self.get_phrase(session_id), "buffer": [item.text for item in buffer]}

    def should_flush(self, session_id: str) -> bool:
        buffer = self._buffers.get(session_id, [])
        if not buffer:
            return False
        return time.time() - buffer[-1].timestamp >= self.pause_seconds

    def get_phrase(self, session_id: str) -> str:
        return " ".join(item.text for item in self._buffers.get(session_id, []))

    def flush(self, session_id: str) -> str:
        phrase = self.get_phrase(session_id)
        self._buffers[session_id] = []
        return phrase

