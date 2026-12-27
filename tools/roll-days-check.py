#!/usr/bin/env python3
"""Design plan 15, Part A: the record of which contract each completed futures day belongs to (pipeline/futures.py), on
synthetic series (no network). Run after any change to how futures are read:
    python3 tools/roll-days-check.py

Each case builds dated contracts and a continuous symbol that follows one of them day by day, runs `futures.apply` on
temporary copies of the three archives (futures_days.csv, futures_rolls.csv, futures_closes.csv) at a given time, and checks
what is recorded and shown. The last cases replay the real weekend of 12 to 14 Dec 2026 (Brent, Yahoo's own closes).
Exit 1 on any failure.
"""
from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
import futures as fu  # noqa: E402


def _no_network(*a, **k):
    raise AssertionError("roll-days-check reads no network")


fu.closes = _no_network
fu.requests.get = _no_network
G, H, J = "BZG27.NYM", "BZH27.NYM", "BZJ27.NYM"
FAILS: list[str] = []
N = {"cases": 0}


def bdays(a: str, b: str) -> pd.DatetimeIndex:
    return pd.bdate_range(a, b)


def contract(base: float, step: float, a: str = "2026-11-02", b: str = "2026-12-31", until: str | None = None) -> pd.Series:
    """A dated contract: base + step x day number, to `until` (it expires: Yahoo no longer lists it after)."""
    idx = bdays(a, until or b)
    return pd.Series([round(base + step * i, 2) for i in range(len(idx))], index=idx, dtype="float64")


def follow(con: dict, plan: dict[str, str], default: str, a: str = "2026-11-02", b: str = "2026-12-31",
           override: dict | None = None) -> pd.Series:
    """The continuous symbol: `default`'s close each day, another contract's on the days in `plan`; `override` sets a value."""
    idx = bdays(a, b)
    v = [float(con[plan.get(d.strftime("%Y-%m-%d"), default)].get(d, float("nan"))) for d in idx]
    s = pd.Series(v, index=idx, dtype="float64")
    for d, x in (override or {}).items():
        s[pd.Timestamp(d)] = x
    return s.dropna()


class Arch:
    """Temporary archives for one case."""
    def __init__(self):
        self.dir = Path(tempfile.mkdtemp(prefix="roll-days-"))
        fu.DAYS, fu.ROLLS, fu.CLOSES = self.dir / "futures_days.csv", self.dir / "futures_rolls.csv", self.dir / "futures_closes.csv"

    def seed(self, rows: list[tuple[str, str, float]]):   # (date, contract, close) already recorded
        pd.DataFrame([{"id": "BRENT", "date": d, "contract": c, "close": v, "seen_utc": "2026-12-01 00:00"} for d, c, v in rows],
                     columns=fu.DCOLS).to_csv(fu.DAYS, index=False)

    def days(self) -> dict[str, tuple[str, float]]:
        k = fu.load_days()
        return {d: (c, float(v)) for d, c, v in zip(k.date, k.contract, k.close)}

    def rolls(self) -> list[tuple]:
        k = fu.load_rolls()
        return [(r.date, r["from"], r.to, float(r.from_close), float(r.to_close), float(r.gap_pct)) for _, r in k.iterrows()]

    def files(self) -> dict[str, bytes]:
        return {p.name: p.read_bytes() for p in sorted(self.dir.glob("*.csv"))}


def run(cont: pd.Series, con: dict, now: str):
    s, meta, comp, cmeta = fu.apply("BRENT", cont, pd.Timestamp(now), con=dict(con))
    return s, meta


def check(case: str, cond: bool, what: str):
    if not cond:
        FAILS.append(f"{case}: {what}")


def case(name: str):
    N["cases"] += 1
    print(f"  {name}")
    return name


def at(s: pd.Series, d: str) -> float:
    return float(s[pd.Timestamp(d)])


def base_con(until_g: str | None = None) -> dict:
    return {G: contract(90.0, 0.10, until=until_g), H: contract(88.0, 0.08), J: contract(86.0, 0.06)}


def main() -> int:
    print("roll-days-check: the record of each completed day's contract (synthetic, no network)")

    # (a) plain days, one contract
    c = case("(a) plain days on one contract: each recorded once, values as quoted, no change")
    A, con = Arch(), base_con()
    cont = follow(con, {}, G)
    s, meta = run(cont, con, "2026-12-11T15:00Z")
    d = A.days()
    n = len(bdays("2026-11-02", "2026-12-10"))
    check(c, len(d) == n and all(x[0] == G for x in d.values()), f"{n} days on {G}: {len(d)}, {set(x[0] for x in d.values())}")
    check(c, max(d) == "2026-12-10", f"last recorded day 2026-12-10 (today is not complete): {max(d)}")
    check(c, all(at(s, k) == at(cont, k) for k in d), "completed values as quoted")
    check(c, meta["front"] == G and not meta["rolls"] and "pending" not in meta and "repointed" not in meta, f"front G, no change: {meta}")
    check(c, at(s, "2026-12-11") == at(con[G], "2026-12-11"), "live point from the front")

    # (b) a real change: two days running on the new contract
    c = case("(b) a real change: the first day stays on the old contract, the change is dated the second day")
    A, con = Arch(), base_con()
    cont = follow(con, {"2026-12-09": H, "2026-12-10": H, "2026-12-11": H}, G)
    s, meta = run(cont, con, "2026-12-11T15:00Z")
    d = A.days()
    check(c, d["2026-12-08"][0] == G and d["2026-12-09"] == (G, at(con[G], "2026-12-09")) and d["2026-12-10"][0] == H,
          f"8 Dec G, 9 Dec G at G's close, 10 Dec H: {d['2026-12-08']}, {d['2026-12-09']}, {d['2026-12-10']}")
    check(c, at(s, "2026-12-09") == at(con[G], "2026-12-09") and at(s, "2026-12-10") == at(cont, "2026-12-10"),
          "9 Dec shown at G's close, 10 Dec as quoted")
    gfr, gto = at(con[G], "2026-12-09"), at(con[H], "2026-12-09")
    want = ("2026-12-10", G, H, gfr, gto, round((gto / gfr - 1) * 100, 2))
    check(c, A.rolls() == [want], f"one change {want}: {A.rolls()}")
    check(c, meta["front"] == H and [r["date"] for r in meta["rolls"]] == ["2026-12-10"], f"front H, change on 10 Dec: {meta['front']}, {meta['rolls']}")
    check(c, [x["date"] for x in meta.get("repointed", [])] == ["2026-12-09"], f"9 Dec listed as re-pointed: {meta.get('repointed')}")
    check(c, at(s, "2026-12-11") == at(con[H], "2026-12-11"), "live point from the new front")

    # (c) a one-day flip and back
    c = case("(c) a one-day flip and back: nothing changes, the day at the old contract's close")
    A, con = Arch(), base_con()
    cont = follow(con, {"2026-12-09": H}, G)
    s, meta = run(cont, con, "2026-12-11T15:00Z")
    d = A.days()
    check(c, d["2026-12-09"] == (G, at(con[G], "2026-12-09")) and d["2026-12-10"][0] == G, f"9 and 10 Dec on G: {d['2026-12-09']}, {d['2026-12-10']}")
    check(c, at(s, "2026-12-09") == at(con[G], "2026-12-09"), "9 Dec shown at G's close")
    check(c, not A.rolls() and not meta["rolls"] and meta["front"] == G, f"no change, front G: {A.rolls()}, {meta['front']}")

    # (d) the latest completed day flips: it waits; the next run confirms it or discards it
    c = case("(d) the latest completed day flips: it waits on the old contract; confirmed next run")
    A, con = Arch(), base_con()
    cont = follow(con, {"2026-12-10": H, "2026-12-11": H, "2026-12-14": H}, G)
    s, meta = run(cont, con, "2026-12-11T05:00Z")   # completed to Thu 10 Dec
    d = A.days()
    check(c, "2026-12-10" not in d and max(d) == "2026-12-09", f"10 Dec not written: last {max(d)}")
    check(c, meta.get("pending") == {"date": "2026-12-10", "contract": H} and meta["front"] == G,
          f"pending 10 Dec -> H, front G: {meta.get('pending')}, {meta['front']}")
    check(c, at(s, "2026-12-10") == at(con[G], "2026-12-10") and not meta.get("repointed"), "10 Dec shown at G's close, not listed as re-pointed")
    check(c, at(s, "2026-12-11") == at(con[G], "2026-12-11"), "live point from G while the day waits")
    check(c, not A.rolls(), "no change recorded")
    s, meta = run(cont, con, "2026-12-12T07:00Z")   # completed to Fri 11 Dec: H again
    d = A.days()
    check(c, d["2026-12-10"] == (G, at(con[G], "2026-12-10")) and d["2026-12-11"][0] == H, f"10 Dec G, 11 Dec H: {d['2026-12-10']}, {d['2026-12-11']}")
    check(c, [r[0] for r in A.rolls()] == ["2026-12-11"] and meta["front"] == H and "pending" not in meta,
          f"change dated 11 Dec, front H: {A.rolls()}, {meta['front']}")
    c = case("(d) ... or discarded next run")
    A, con = Arch(), base_con()
    cont = follow(con, {"2026-12-10": H}, G)
    run(cont, con, "2026-12-11T05:00Z")
    s, meta = run(cont, con, "2026-12-12T07:00Z")
    d = A.days()
    check(c, d["2026-12-10"] == (G, at(con[G], "2026-12-10")) and d["2026-12-11"][0] == G, f"10 and 11 Dec on G: {d['2026-12-10']}, {d['2026-12-11']}")
    check(c, not A.rolls() and meta["front"] == G and "pending" not in meta, f"no change: {A.rolls()}, {meta}")

    # (e) a recorded day that Yahoo re-points later
    c = case("(e) a recorded day re-pointed by Yahoo later: the record wins, the value is restored")
    A, con = Arch(), base_con()
    cont = follow(con, {}, G)
    run(cont, con, "2026-12-12T06:37Z")   # Saturday: Friday on G
    cont2 = follow(con, {"2026-12-11": H}, G)   # Sunday: Yahoo has rewritten Friday's bar to H
    s, meta = run(cont2, con, "2026-12-13T06:54Z")
    d = A.days()
    check(c, d["2026-12-11"] == (G, at(con[G], "2026-12-11")), f"Friday kept on G: {d['2026-12-11']}")
    check(c, at(s, "2026-12-11") == at(con[G], "2026-12-11"), "Friday shown at G's close")
    check(c, meta.get("repointed") == [{"date": "2026-12-11", "contract": G, "close": at(con[G], "2026-12-11"), "quoted": at(con[H], "2026-12-11")}],
          f"Friday listed as re-pointed: {meta.get('repointed')}")
    check(c, not A.rolls() and meta["front"] == G, f"no change, front G: {A.rolls()}, {meta['front']}")
    c = case("(e) ... and from the record when Yahoo no longer lists the recorded contract for the day")
    con3 = {**con, G: con[G][con[G].index != pd.Timestamp("2026-12-11")]}
    s, meta = run(cont2, con3, "2026-12-13T07:00Z")
    check(c, at(s, "2026-12-11") == d["2026-12-11"][1], f"Friday at the recorded close: {at(s, '2026-12-11')}")

    # (f) the old contract has no price for the day: the change is taken at once
    c = case("(f) the old contract has no price for the day (expired): the change is taken at once")
    A, con = Arch(), base_con(until_g="2026-12-09")
    cont = follow(con, {d.strftime("%Y-%m-%d"): H for d in bdays("2026-12-10", "2026-12-31")}, G)
    s, meta = run(cont, con, "2026-12-11T05:00Z")   # 10 Dec is the latest completed day: no wait
    d = A.days()
    check(c, d["2026-12-09"][0] == G and d["2026-12-10"][0] == H, f"9 Dec G, 10 Dec H: {d['2026-12-09']}, {d['2026-12-10']}")
    gfr, gto = at(con[G], "2026-12-09"), at(con[H], "2026-12-09")
    check(c, A.rolls() == [("2026-12-10", G, H, gfr, gto, round((gto / gfr - 1) * 100, 2))], f"change dated 10 Dec: {A.rolls()}")
    check(c, meta["front"] == H and "pending" not in meta and at(s, "2026-12-10") == at(cont, "2026-12-10"), f"front H, 10 Dec as quoted: {meta}")

    # (g) no contract matches a day
    c = case("(g) no contract matches a day: nothing recorded, the row says since when")
    A, con = Arch(), base_con()
    cont = follow(con, {}, G, override={"2026-12-10": 123.45})
    s, meta = run(cont, con, "2026-12-11T05:00Z")
    d = A.days()
    check(c, "2026-12-10" not in d and meta.get("front_unmatched") == 1 and meta.get("front_since") == "2026-12-09" and meta["front"] == G,
          f"10 Dec not recorded, unmatched 1 since 9 Dec, front G: {meta}")
    check(c, at(s, "2026-12-10") == 123.45, "the unmatched day as quoted")
    cont = follow(con, {}, G, override={"2026-12-10": 123.45, "2026-12-11": 124.0, "2026-12-14": 125.0})
    s, meta = run(cont, con, "2026-12-15T05:00Z")
    check(c, meta.get("front_unmatched") == 3 and meta["front"] == G and not A.rolls(), f"three days unmatched: {meta}")
    cont = follow(con, {"2026-12-15": H, "2026-12-16": H}, G, override={"2026-12-10": 123.45, "2026-12-11": 124.0, "2026-12-14": 125.0})
    s, meta = run(cont, con, "2026-12-17T05:00Z")
    d = A.days()
    check(c, d["2026-12-15"][0] == G and d["2026-12-16"][0] == H and [r[0] for r in A.rolls()] == ["2026-12-16"],
          f"after the gap, a change still needs two days: {d.get('2026-12-15')}, {d.get('2026-12-16')}, {A.rolls()}")

    # (h) running twice on the same data writes nothing new
    c = case("(h) running twice on the same data writes nothing new")
    A, con = Arch(), base_con()
    cont = follow(con, {"2026-12-09": H, "2026-12-10": H}, G)
    s1, m1 = run(cont, con, "2026-12-11T15:00Z")
    f1 = A.files()
    s2, m2 = run(cont, con, "2026-12-11T18:00Z")
    check(c, A.files() == f1, "the archives are byte for byte the same")
    check(c, s1.equals(s2) and m1 == m2, "the row and its meta are the same")

    # (i) a flip to a third contract
    c = case("(i) a flip to a third contract: judged against the recorded one")
    A, con = Arch(), base_con()
    cont = follow(con, {"2026-12-09": H, "2026-12-10": J, "2026-12-11": J}, G)
    s, meta = run(cont, con, "2026-12-12T07:00Z")
    d = A.days()
    check(c, [d[k][0] for k in ("2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11")] == [G, G, G, J],
          f"8 to 10 Dec G, 11 Dec J: {[d[k] for k in ('2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11')]}")
    check(c, [(r[0], r[1], r[2]) for r in A.rolls()] == [("2026-12-11", G, J)], f"one change G -> J on 11 Dec: {A.rolls()}")
    c = case("(i) ... and the third contract on the latest day waits")
    A, con = Arch(), base_con()
    cont = follow(con, {"2026-12-09": H, "2026-12-10": J}, G)
    s, meta = run(cont, con, "2026-12-11T05:00Z")
    check(c, A.days()["2026-12-09"][0] == G and meta.get("pending") == {"date": "2026-12-10", "contract": J} and meta["front"] == G,
          f"9 Dec G, 10 Dec waits for J: {meta.get('pending')}")

    # The real weekend of 12 to 14 Dec 2026: Brent, Yahoo's closes of the February and March 2027 contracts
    gr = {"2026-12-08": 90.75, "2026-12-09": 89.7, "2026-12-10": 90.18, "2026-12-11": 84.77, "2026-12-14": 84.78}
    hr = {"2026-12-08": 88.34, "2026-12-09": 87.76, "2026-12-10": 88.17, "2026-12-11": 83.04, "2026-12-14": 83.3}
    con = {G: pd.Series({pd.Timestamp(k): v for k, v in gr.items()}), H: pd.Series({pd.Timestamp(k): v for k, v in hr.items()})}
    seed = [(k, G, v) for k, v in gr.items() if k <= "2026-12-10"]
    rd = lambda fri, mon=None: pd.Series({pd.Timestamp(k): v for k, v in {**{k: gr[k] for k in gr if k <= "2026-12-10"}, "2026-12-11": fri,
                                                                         **({"2026-12-14": mon} if mon else {})}.items()})
    c = case("replay of 12 to 14 Dec 2026 (Saturday G 84.77, Sunday H 83.04, Monday and Tuesday G): Friday stays on G at 84.77")
    A = Arch()
    A.seed(seed)
    for when, cont in (("2026-12-12T06:37Z", rd(84.77)), ("2026-12-13T06:54Z", rd(83.04)), ("2026-12-14T05:51Z", rd(84.77)),
                       ("2026-12-15T14:30Z", rd(84.77, 84.78))):
        s, meta = run(cont, con, when)
        check(c, at(s, "2026-12-11") == 84.77, f"{when}: Friday shown at 84.77: {at(s, '2026-12-11')}")
        check(c, meta["front"] == G and not A.rolls() and "pending" not in meta, f"{when}: front G, no change, nothing waiting: {meta}")
    d = A.days()
    check(c, d["2026-12-11"] == (G, 84.77) and d["2026-12-14"] == (G, 84.78), f"Friday G 84.77, Monday G 84.78: {d.get('2026-12-11')}, {d.get('2026-12-14')}")
    c = case("replay, had the first weekend run been on Sunday: Friday waits on G, then Monday's run records it on G")
    A = Arch()
    A.seed(seed)
    s, meta = run(rd(83.04), con, "2026-12-13T06:54Z")
    check(c, meta.get("pending") == {"date": "2026-12-11", "contract": H} and at(s, "2026-12-11") == 84.77 and meta["front"] == G,
          f"Sunday: Friday waits, shown at 84.77: {meta.get('pending')}, {at(s, '2026-12-11')}")
    check(c, "2026-12-11" not in A.days(), "Sunday: Friday not written")
    s, meta = run(rd(84.77), con, "2026-12-14T05:51Z")
    check(c, A.days()["2026-12-11"] == (G, 84.77) and not A.rolls() and "pending" not in meta, f"Monday: Friday on G, no change: {A.days().get('2026-12-11')}")

    # The Christmas weekend of 2026: WTI and Brent, Yahoo's settlement of Thu 24 Dec replaced on Sunday by the last trade
    c = case("replay of 25 to 28 Dec 2026: Thursday recorded at its settlement 90.80; Yahoo shows 90.52 on Sunday: 90.80 stays")
    base = {"2026-12-21": 90.61, "2026-12-22": 93.9, "2026-12-23": 90.65}
    ser = lambda thu: pd.Series({pd.Timestamp(k): v for k, v in {**base, "2026-12-24": thu}.items()})
    A = Arch()
    A.seed([(k, G, v) for k, v in base.items()])
    run(ser(90.80), {G: ser(90.80)}, "2026-12-25T10:22Z")
    con = {G: ser(90.52), H: ser(87.94)}
    for lab, cont in (("the same contract at another price", ser(90.52)), ("the next contract", ser(87.94))):
        s, meta = run(cont, con, "2026-12-27T07:15Z")
        check(c, at(s, "2026-12-24") == 90.80 and A.days()["2026-12-24"] == (G, 90.80), f"{lab}: shown and recorded at 90.80: {at(s, '2026-12-24')}")
        check(c, meta["front"] == G and not A.rolls() and [x["date"] for x in meta.get("repointed", [])] == ["2026-12-24"], f"{lab}: no change, the day listed: {meta}")
    comp = fu.apply("BRENT", ser(90.52), pd.Timestamp("2026-12-27T07:15Z"), con=con)[2]
    check(c, at(comp, "2026-12-24") == 90.80, f"the contract's own series keeps 90.80 too: {at(comp, '2026-12-24')}")

    print()
    for x in FAILS:
        print(f"  FAIL  {x}")
    print(f"roll-days-check: {N['cases']} cases, {len(FAILS)} failures")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
