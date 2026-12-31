"""Run the Spiral 1 role and browser fixtures using the backend Python environment."""

import argparse
import hashlib
import json
import os
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory, mkdtemp
from urllib.request import urlopen

import uvicorn

TASKS = Path(__file__).resolve().parent
ROOT = TASKS.parent
API = ROOT / "AgroGuard-Unified/backend/agriquill"
WEB = ROOT / "AgroGuard-Unified/apps/agroguard-web"
HOST = "127.0.0.1"
PORT = 18110
URL = f"http://{HOST}:15180"
VITE = "node_modules/vite/bin/vite.js"
FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def run(args, cwd, log, env=None, timeout=360):
    with log.open("w", encoding="utf-8") as output:
        result = subprocess.run(
            args,
            check=False,
            cwd=cwd,
            env=env,
            stdout=output,
            stderr=subprocess.STDOUT,
            timeout=timeout,
            creationflags=FLAGS,
        )
    if result.returncode:
        raise RuntimeError(f"Exit {result.returncode}, see {log}")


@contextmanager
def serve(app, build, env, market, log):
    server = uvicorn.Server(
        uvicorn.Config(app, host=HOST, port=PORT, log_level="error")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        for _ in range(150):
            if not thread.is_alive():
                raise RuntimeError("Fixture failed to start. Check port 18110.")
            if server.started:
                break
            time.sleep(0.1)
        else:
            raise TimeoutError("API startup")
        with (
            log.open("w", encoding="utf8") as stream,
            subprocess.Popen(
                [
                    "node",
                    VITE,
                    "preview",
                    "--host",
                    HOST,
                    "--port",
                    "15180",
                    "--strictPort",
                    "--outDir",
                    str(build),
                ],
                cwd=WEB,
                env=env,
                stdout=stream,
                stderr=subprocess.STDOUT,
                creationflags=FLAGS,
            ) as preview,
        ):
            try:
                for _ in range(100):
                    if preview.poll() is not None:
                        raise RuntimeError(f"Preview failed, see {log}")
                    stream.flush()
                    if "15180" in log.read_text(encoding="utf8", errors="replace"):
                        break
                    time.sleep(0.15)
                else:
                    raise TimeoutError(f"Preview startup, see {log}")
                with urlopen(
                    URL + "/api/v1/agriquill/market/enabled", timeout=15
                ) as response:
                    if json.load(response) != {"enabled": market}:
                        raise RuntimeError("Wrong market fixture")
                with urlopen(URL + "/farmsim/sw.js", timeout=15) as response:
                    if response.read() != (build / "farmsim/sw.js").read_bytes():
                        raise RuntimeError("Preview build mismatch")
                yield
            finally:
                if preview.poll() is None:
                    preview.terminate()
    finally:
        server.should_exit = True
        thread.join(timeout=15)
        if thread.is_alive():
            raise TimeoutError("API shutdown")


def verify_storage(name, log):
    from agriquill import live, market, store
    from agriquill.config import get_settings
    from agriquill.ledger import Ledger

    store.close_all()
    result = json.loads(log.read_text(encoding="utf8").strip().splitlines()[-1])
    if name == "itMap":
        audit = Ledger(Path(get_settings().data_dir) / "access-audit.jsonl")
        reviews = [entry["payload"] for entry in audit.entries()]
        if (
            not audit.verify()
            or any(row["actor"] != "code:May" for row in reviews)
            or not any(
                row["purpose"] == "farm directory" and row["rows"] == 3
                for row in reviews
            )
            or not any(
                row["purpose"] == "proposal review"
                and row["farm_id"] == "farm_a"
                and row["rows"] == 3
                for row in reviews
            )
            or len(live.proposals()) != 4
            or any(p["status"] != "proposed" for p in live.proposals())
        ):
            raise ValueError("Unexpected IT access trace or decision")
        result.update(reviews=reviews, reopened_proposals=4)
    elif name == "fieldReviewerSwitch":
        ledger = Ledger(get_settings().ledger_path)
        rows = live.proposals()
        if (
            len(rows) != 4
            or any(p["status"] != "proposed" for p in rows)
            or any(e["kind"] == "proposal_decided" for e in ledger.entries())
            or not ledger.verify()
        ):
            raise ValueError("Unexpected decision after reviewer transfer")
        result.update(reopened=len(rows), ledger_decisions=0)
    elif name == "fieldDecisions":
        reopened = sorted(
            [p["proposal_id"], p["status"], p["decided_by"]]
            for p in live.proposals("farm_a")
        )
        ledger = Ledger(get_settings().ledger_path)
        entries = [
            r["payload"] for r in ledger.entries() if r["kind"] == "proposal_decided"
        ]
        events = sorted(
            [r["proposal_id"], r["decision"], r["decided_by"]] for r in entries
        )
        if (
            reopened != result["stored"]
            or len(reopened) != 3
            or events != reopened
            or not ledger.verify()
            or any(r["actuation_emitted"] is not False for r in entries)
            or [p["status"] for p in live.proposals("farm_b")] != ["proposed"]
        ):
            raise ValueError("Decision, ledger or other-farm mismatch")
        result.update(reopened=reopened, ledger=entries)
    else:
        lot = result["listing_id"]
        [listing] = [r for r in market.listings() if r["id"] == lot]
        selected = [
            r["id"]
            for r in market.offers()
            if r["listing_id"] == lot and r["status"] == "selected"
        ]
        if (
            selected != [result["winner_offer"]]
            or listing["available_kg"] != 1000
            or listing["committed_kg"] != 4000
        ):
            raise ValueError("Stock mismatch after reopening")
        result.update(reopened_selected=selected, remaining_kg=listing["available_kg"])
    log.with_suffix(".json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf8"
    )


def cases(suite):
    if suite in ("access", "full"):
        for surface in "PKTZ":
            yield "itMap", False, surface, "en"
            for lang in ("en", "my"):
                yield "fieldRestore", False, surface, lang
                yield "adminDesk", False, surface, lang
                yield "roleHomes", True, surface, lang
                yield "sensorCase", False, surface, lang
                yield "floodDesk", False, surface, lang
                yield "floodCard", False, surface, lang
                yield "tradeCases", True, surface, lang
        if suite == "access":
            return
    if suite in ("switch", "full"):
        yield "fieldReviewerSwitch", False, "", ""
        if suite == "switch":
            return
    if suite == "market":
        for name in ("fieldContinuity", "buyerProcurement", "stockConflict"):
            yield name, True, "", ""
        return
    for surface in "P" if suite == "quick" else "PKTZ":
        for lang in ["en"] if suite == "quick" else ["en", "my"]:
            yield "fieldDecisions", False, surface, lang
    if suite == "full":
        for name in (
            "fieldInterruptions",
            "fieldRecovery",
            "fieldOffline",
            "blockedJob",
            "fieldBudget",
        ):
            yield name, False, "", ""
        for name in (
            "fieldStartup",
            "fieldAssignment",
            "fieldCapture",
            "fieldContinuity",
            "buyerProcurement",
            "stockConflict",
            "connectedScenario",
            "spiralTwo",
            "saleToPayment",
        ):
            yield name, True, "", ""


def execute(suite, output, manifest):
    run(
        [sys.executable, "check_role_guards.py", "--output", str(output)],
        TASKS,
        output / "roles.log",
    )
    for name in ("guard-checks.csv", "api-inventory.csv"):
        if (output / name).read_text() != (TASKS / "evidence" / name).read_text():
            raise ValueError(
                f"Guard drift in {name}. Review before updating the register."
            )
    manifest["passed"].append("role guards")
    os.chdir(API)
    sys.path.insert(0, str(API))
    from tests.field_capture_server import app, fixture

    with TemporaryDirectory(prefix="spiral-web-") as temp:
        build = Path(temp)
        run(["node", VITE, "build", "--outDir", temp], WEB, output / "build.log")
        manifest["shell"] = hashlib.sha256(
            (build / "farmsim/sw.js").read_bytes()
        ).hexdigest()
        for index, (name, market, surface, lang) in enumerate(cases(suite)):
            label = "-".join(filter(None, (name, surface, lang)))
            print(label, flush=True)
            log = output / (label + ".log")
            env = dict(
                os.environ,
                AQ_URL=URL + "/farmsim/",
                AQ_EVIDENCE=str(output),
                AQ_SURFACE=surface,
                AQ_LANGUAGE=lang,
                AQ_USER="Lee",
                AQ_PASS="fixture-ops",
                AGRIQUILL_API_TARGET=f"http://{HOST}:{PORT}",
            )
            with fixture(
                market=market,
                decisions=name
                in (
                    "fieldDecisions",
                    "fieldReviewerSwitch",
                    "itMap",
                    "blockedJob",
                    "roleHomes",
                    "sensorCase",
                ),
                silent_sensor=name == "sensorCase",
                flood=name == "floodDesk",
                map_case=name == "itMap",
            ):
                with serve(app, build, env, market, output / "preview.log"):
                    if index == 0:
                        run(
                            [sys.executable, "verify_spiral.py", "--live"],
                            TASKS,
                            output / "register.log",
                        )
                        manifest["passed"].append("live inventory")
                    run(
                        ["node", f"tests/farm-simulation/{name}.smoke.mjs"],
                        WEB,
                        log,
                        env,
                    )
                if name in (
                    "fieldDecisions",
                    "fieldReviewerSwitch",
                    "stockConflict",
                    "itMap",
                ):
                    verify_storage(name, log)
            manifest["passed"].append(label)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--suite",
        choices=("quick", "decisions", "switch", "market", "access", "full"),
        default="quick",
    )
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.output:
        output = args.output.resolve()
        output.mkdir(parents=True, exist_ok=False)
    else:
        output = Path(mkdtemp(prefix="spiral-evidence-"))
    print("Evidence", output, flush=True)
    revision = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
    ).strip()
    status = subprocess.check_output(
        ["git", "status", "--porcelain", "--", "AgroGuard-Unified", "tasks/*.py"],
        cwd=ROOT,
        text=True,
    )
    manifest = {
        "revision": revision,
        "source_changes": status.splitlines(),
        "suite": args.suite,
        "started": datetime.now(UTC).isoformat(),
        "api": PORT,
        "preview": URL,
        "passed": [],
        "completed": False,
    }
    try:
        execute(args.suite, output, manifest)
        manifest["completed"] = True
    finally:
        manifest["finished"] = datetime.now(UTC).isoformat()
        (output / "run.json").write_text(
            json.dumps(manifest, indent=2) + "\n", encoding="utf8"
        )
    print("Selected checks passed. Spiral acceptance is separate.")


if __name__ == "__main__":
    main()
