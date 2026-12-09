"""Report local Hermes Agent status to the Perch desktop agent webhook."""

from __future__ import annotations

import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

PUSH_URL = "http://127.0.0.1:8765/api/push/hermes?ttl=60"
LOCK_PORT = 47891
POLL_SECONDS = 15


def acquire_single_instance_lock() -> socket.socket | None:
    """Bind a dedicated localhost port so only one instance runs."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        sock.bind(("127.0.0.1", LOCK_PORT))
        sock.listen(1)
        return sock
    except OSError:
        sock.close()
        return None


def _clean_yaml_scalar(raw: str) -> str:
    val = raw.strip()
    if not val:
        return ""
    if val[0] in ('"', "'") and len(val) >= 2:
        quote = val[0]
        end = val.find(quote, 1)
        if end != -1:
            return val[1:end].strip()
    if "#" in val:
        val = val.split("#", 1)[0].strip()
    return val.strip("\"' ")


def read_hermes_model_config() -> tuple[str, str]:
    """Read only model.default and model.provider from %LOCALAPPDATA%\\hermes\\config.yaml."""
    local_app_data = os.environ.get("LOCALAPPDATA", "")
    if not local_app_data:
        return "", ""
    cfg_path = Path(local_app_data) / "hermes" / "config.yaml"
    model_name = ""
    provider = ""
    try:
        in_model = False
        child_indent: int | None = None
        with cfg_path.open("r", encoding="utf-8", errors="replace") as fh:
            for raw_line in fh:
                line = raw_line.rstrip("\r\n")
                stripped = line.lstrip(" ")
                if not stripped or stripped.startswith("#"):
                    continue
                indent = len(line) - len(stripped)
                if not in_model:
                    if indent == 0 and stripped.split("#", 1)[0].strip() == "model:":
                        in_model = True
                    continue
                if indent == 0:
                    break
                if child_indent is None:
                    child_indent = indent
                if indent != child_indent:
                    continue
                if ":" not in stripped:
                    continue
                key, value = stripped.split(":", 1)
                key = key.strip()
                if key == "default":
                    model_name = _clean_yaml_scalar(value)
                elif key == "provider":
                    provider = _clean_yaml_scalar(value)
    except OSError:
        return "", ""
    return model_name, provider


def detect_hermes_state() -> str:
    """Return 'working', 'running', or 'off' based on active Windows processes."""
    ps_cmd = (
        "Get-CimInstance Win32_Process | "
        "Select-Object Name,CommandLine | "
        "ConvertTo-Json -Compress"
    )
    creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_cmd],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=10,
            creationflags=creation_flags,
        )
        if res.returncode != 0 or not res.stdout.strip():
            return "off"
        parsed = json.loads(res.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        return "off"

    procs = [parsed] if isinstance(parsed, dict) else parsed if isinstance(parsed, list) else []
    has_exe = False
    for proc in procs:
        if not isinstance(proc, dict):
            continue
        cmd = str(proc.get("CommandLine") or "").lower()
        name = str(proc.get("Name") or "").lower()
        if "hermes" in cmd and " chat" in cmd:
            return "working"
        if name == "hermes.exe":
            has_exe = True
    return "running" if has_exe else "off"


def push_status(state: str, model: str, provider: str) -> None:
    """Send status JSON to the local Perch agent webhook, failing silently if offline."""
    payload = json.dumps({"state": state, "model": model, "provider": provider}).encode("utf-8")
    req = urllib.request.Request(
        PUSH_URL,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5):
            pass
    except (urllib.error.URLError, OSError, ValueError):
        pass


def main() -> int:
    lock_sock = acquire_single_instance_lock()
    if lock_sock is None:
        return 0
    try:
        while True:
            state = detect_hermes_state()
            model, provider = read_hermes_model_config()
            push_status(state, model, provider)
            time.sleep(POLL_SECONDS)
    except KeyboardInterrupt:
        return 0
    finally:
        lock_sock.close()


if __name__ == "__main__":
    sys.exit(main())
