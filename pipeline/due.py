"""
Is a full data refresh due now? (22 Dec 2026)

GitHub fires the update workflow's own schedule only a few times a day at irregular times: over 21 mornings to 22 Dec 2026 the
US close was on the site by 09:00 Malaysia time on four. The headlines workflow, though, runs round the clock and looks every
10 minutes, so it asks this script each time and starts the refresh itself when it says "due".

Due = a weekday slot (update.SLOTS_UTC: 22:05 UTC, after the US close and once the day's currency closes are final; 10:15 UTC, after
the Asian close) passed less than WINDOW hours ago, and no run of the update workflow that was not cancelled has been created since.
Prints the reason; exit 0 = due, 1 = not due. Any failure (GitHub not answering) means "not due": the schedule is still the backup.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone

SLOTS_UTC = [(22, 5), (10, 15)]   # shared with update.py
WINDOW = 3   # hours


def open_slot(now: datetime) -> datetime | None:
    """The latest weekday slot that passed less than WINDOW hours ago, or None."""
    best = None
    for back in (0, 1):
        d = (now - timedelta(days=back)).date()
        if d.weekday() >= 5:
            continue
        for h, m in SLOTS_UTC:
            t = datetime(d.year, d.month, d.day, h, m, tzinfo=timezone.utc)
            if timedelta(0) <= now - t < timedelta(hours=WINDOW) and (best is None or t > best):
                best = t
    return best


def due(now: datetime, runs: list[dict]) -> datetime | None:
    """The slot to serve, or None. runs: [{created_at, conclusion}] of the update workflow."""
    slot = open_slot(now)
    if slot is None:
        return None
    for r in runs:
        made = datetime.fromisoformat(r["created_at"].replace("Z", "+00:00"))
        if made >= slot and r.get("conclusion") not in ("cancelled", "failure", "timed_out"):
            return None   # running, queued or done since the slot
    if sum(datetime.fromisoformat(r["created_at"].replace("Z", "+00:00")) >= slot for r in runs) >= 3:
        return None   # three tries since the slot all failed: stop, the schedule and Data health take over
    return slot


def main() -> int:
    now = datetime.now(timezone.utc)
    if open_slot(now) is None:
        print("no slot open")
        return 1
    try:
        out = subprocess.run(["gh", "api", f"repos/{os.environ['REPO']}/actions/workflows/update.yml/runs?per_page=15"],
                             capture_output=True, text=True, timeout=60, check=True).stdout
        slot = due(now, json.loads(out)["workflow_runs"])
    except Exception as e:
        print(f"could not ask GitHub ({type(e).__name__})")
        return 1
    print(f"due: slot {slot:%H:%M} UTC" if slot else "already refreshed since the slot")
    return 0 if slot else 1


if __name__ == "__main__":
    sys.exit(main())
