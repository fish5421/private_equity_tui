#!/usr/bin/env python3
"""parse_codex_jsonl.py

Reads Codex CLI JSONL events from stdin (`codex exec --json`) and:
- Prints a compact, human-readable stream to stdout
- Continuously updates a state JSON file for the TUI

The Codex JSONL schema evolves; this parser is defensive and only relies on
commonly documented fields.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def atomic_write_json(path: str, payload: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def safe_get(d: Any, *keys: str, default: Any = None) -> Any:
    cur = d
    for k in keys:
        if not isinstance(cur, dict) or k not in cur:
            return default
        cur = cur[k]
    return cur


@dataclass
class RecentItem:
    ts: str
    kind: str
    summary: str

    def to_dict(self) -> Dict[str, str]:
        return {"ts": self.ts, "kind": self.kind, "summary": self.summary}


class State:
    def __init__(self, iteration: int, max_iterations: int, final_path: str):
        model = os.environ.get("CODEX_MODEL") or os.environ.get("MODEL") or None
        self.payload: Dict[str, Any] = {
            "status": "running",
            "iteration": iteration,
            "max_iterations": max_iterations,
            "updated_at": now_iso(),
            "model": model,
            "thread_id": None,
            "turn": 0,
            "usage": {
                "input_tokens": 0,
                "cached_input_tokens": 0,
                "output_tokens": 0,
                "total_tokens": 0,
            },
            "counts": {
                "command_execution": 0,
                "file_change": 0,
                "web_search": 0,
                "agent_message": 0,
                "other": 0,
            },
            "recent": [],
            "final_message_path": final_path,
        }

    def add_recent(self, kind: str, summary: str, limit: int = 12) -> None:
        rec = RecentItem(ts=now_iso(), kind=kind, summary=summary)
        recent: List[Dict[str, str]] = self.payload.get("recent", [])
        recent.append(rec.to_dict())
        self.payload["recent"] = recent[-limit:]

    def bump(self, counter: str) -> None:
        counts = self.payload.setdefault("counts", {})
        counts[counter] = int(counts.get(counter, 0)) + 1

    def set_usage(self, usage: Dict[str, Any]) -> None:
        u = self.payload.setdefault("usage", {})
        for k in ("input_tokens", "cached_input_tokens", "output_tokens"):
            if k in usage and isinstance(usage[k], int):
                u[k] = usage[k]
        try:
            u["total_tokens"] = int(u.get("input_tokens", 0)) + int(u.get("output_tokens", 0))
        except Exception:
            u["total_tokens"] = 0

    def write(self, path: str) -> None:
        self.payload["updated_at"] = now_iso()
        atomic_write_json(path, self.payload)


def format_status_prefix(status: Optional[str]) -> str:
    if not status:
        return ""
    s = status.lower()
    if s in ("completed", "succeeded", "success"):
        return "✅ "
    if s in ("failed", "error"):
        return "❌ "
    if s in ("in_progress", "running"):
        return "⏳ "
    return ""


def print_line(msg: str) -> None:
    print(msg, flush=True)


def normalize_text(text: str) -> str:
    return " ".join(text.replace("\r", " ").split())


def summarize(text: str, limit: int = 180) -> str:
    t = normalize_text(text)
    if len(t) <= limit:
        return t
    return t[: limit - 1] + "…"


def format_output(output: str, max_lines: int = 4, max_chars: int = 400) -> Optional[str]:
    if not output:
        return None
    cleaned = output.replace("\r\n", "\n").replace("\r", "\n").strip("\n")
    if not cleaned:
        return None
    lines = cleaned.splitlines()
    if len(lines) <= max_lines and len(cleaned) <= max_chars:
        return "\n".join("    " + line for line in lines)
    tail = lines[-max_lines:]
    summary = f"    … output {len(lines)} lines, {len(cleaned)} chars"
    tail_block = "\n".join("    " + line for line in tail)
    return summary + "\n" + tail_block


def try_set_usage(state: State, usage: Any) -> None:
    if isinstance(usage, dict):
        state.set_usage(usage)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", required=True, help="Path to state JSON")
    parser.add_argument("--iteration", type=int, required=True)
    parser.add_argument("--max", type=int, required=True)
    parser.add_argument("--final", required=True, help="Path to codex -o final message file")
    args = parser.parse_args()

    state = State(iteration=args.iteration, max_iterations=args.max, final_path=args.final)
    state.write(args.state)

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            event = json.loads(line)
        except Exception:
            # If Codex ever emits non-JSON, just pass it through.
            print(line)
            continue

        etype = event.get("type")
        if etype == "thread.started":
            tid = event.get("thread_id")
            state.payload["thread_id"] = tid
            state.add_recent("thread", f"started: {tid}")
            print_line(f"🧵 thread.started {tid}")

        elif etype == "turn.started":
            state.payload["turn"] = int(state.payload.get("turn", 0)) + 1
            t = state.payload["turn"]
            state.add_recent("turn", f"turn {t} started")
            print_line(f"🔄 turn.started ({t})")

        elif etype == "turn.completed":
            usage = event.get("usage") or {}
            try_set_usage(state, usage)
            u = state.payload.get("usage", {})
            state.add_recent(
                "turn",
                f"turn {state.payload.get('turn', 0)} completed (in={u.get('input_tokens', 0)} out={u.get('output_tokens', 0)})",
            )
            print_line("✅ turn.completed")

        elif etype in ("item.started", "item.completed"):
            item = event.get("item") or {}
            itype = item.get("type") or "unknown"
            status = item.get("status") or ("completed" if etype == "item.completed" else "in_progress")

            # Capture usage if present
            try_set_usage(state, item.get("usage"))
            try_set_usage(state, safe_get(item, "response", "usage", default=None))

            if itype == "command_execution":
                cmd = item.get("command") or ""
                if etype == "item.started":
                    state.add_recent("cmd", f"start: {cmd}")
                    state.bump("command_execution")
                    print_line(f"▶️  cmd {cmd}")
                else:
                    state.add_recent("cmd", f"{status}: {cmd}")
                    state.bump("command_execution")
                    prefix = format_status_prefix(status)
                    print_line(f"{prefix}cmd {cmd} [{status}]")
                    out = item.get("aggregated_output") or ""
                    formatted = format_output(out)
                    if formatted:
                        print_line(formatted)

            elif itype == "reasoning":
                text = item.get("text") or ""
                if text:
                    state.add_recent("reasoning", summarize(text, 140))
                    print_line(f"💭 {summarize(text, 200)}")

            elif itype == "agent_message":
                text = item.get("text") or ""
                if text:
                    state.add_recent("assistant", summarize(text, 140))
                    state.bump("agent_message")
                    print_line(f"🤖 {summarize(text, 240)}")

            elif itype == "file_change":
                changes = item.get("changes") or []
                if isinstance(changes, list) and changes:
                    for change in changes:
                        path = change.get("path") or ""
                        kind = change.get("kind") or "changed"
                        if path:
                            state.add_recent("file", f"{kind}: {path}")
                            state.bump("file_change")
                            print_line(f"📝 {kind} {path}")

            elif itype == "web_search":
                query = item.get("query") or ""
                if query:
                    state.add_recent("web", f"search: {query}")
                    state.bump("web_search")
                    print_line(f"🔎 web {query}")

            else:
                state.bump("other")
                if itype != "unknown":
                    print_line(f"• {etype} ({itype})")
                else:
                    print_line(f"• {etype}")

        else:
            state.bump("other")
            if etype:
                print_line(f"• {etype}")
            else:
                print_line("• event")

        state.write(args.state)

    # EOF reached
    state.payload["status"] = "idle"
    state.write(args.state)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
