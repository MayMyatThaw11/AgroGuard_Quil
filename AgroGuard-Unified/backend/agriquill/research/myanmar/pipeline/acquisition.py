import hashlib
import json
import re
import shutil
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.robotparser import RobotFileParser

import httpx
import pypdfium2 as pdfium

MMS = "https://www.mmsis.gov.mm"
CAT = MMS + "/sub_menu/statistics/fileDb.jsp?code_code=005"
MO = "https://www.moalidop.gov.mm"
WB = "https://documents.worldbank.org/curated/en/646661467990966084/pdf/103631-WP-P157276-PUBLIC-PFLNA-Report-2016.pdf"
MOCHA = "https://thedocs.worldbank.org/en/doc/95e525d9aa0d18e1fde298b2baf6f86f-0070062023/original/MyanmarGRADE-CycloneMochaMay23.pdf"
PAT = re.compile(r"file_down\('([^']+)','([^']+\.pdf)','N','Y','(\d+)'\)", re.I)


def valid(path):
    try:
        if not 10 < path.stat().st_size <= 150 * 1024 * 1024:
            return False
        with path.open("rb") as f:
            if f.read(5) != b"%PDF-":
                return False
        doc = pdfium.PdfDocument(str(path))
        try:
            return len(doc) > 0 and bool(doc[0].get_size())
        finally:
            doc.close()
    except Exception:
        return False


def acquire(root: Path, offline=False, dry_run=False, sources=None, retry=False):
    root = Path(root)
    raw = root / "data/raw"
    meta = root / "data/metadata"
    records = []
    entries = {}
    dates = {}

    def catalogue(html):
        for row in re.findall(r"<tr\b.*?</tr>", html, re.S | re.I):
            for mask, name, sid in PAT.findall(row):
                if "agricultural_statistics" in name.lower().replace("__", "_"):
                    entries[sid] = (
                        name[:-4].replace("_", " "),
                        CAT,
                        MMS + "/to_filedown",
                        name,
                        mask,
                    )
                    date = re.search(r"\d{4}-\d{2}-\d{2}", row)
                    dates[sid] = date.group() if date else None

    inspect = root / "inspect"
    page = inspect / "page1.html"
    if page.exists():
        catalogue(page.read_text(encoding="utf-8"))
    for page in sorted(meta.glob("catalogue-*.html")):
        catalogue(page.read_text(encoding="utf-8"))
    for sid, title, url, filename in [
        (
            "floods",
            "Myanmar Post-Disaster Needs Assessment of Floods and Landslides",
            WB,
            "floods.pdf",
        ),
        (
            "mocha",
            "Myanmar GRADE Cyclone Mocha May 2023",
            MOCHA,
            "MyanmarGRADE-CycloneMochaMay23.pdf",
        ),
        (
            "moali15",
            "Crops Affected by States and Regions; "
            "Destroyed List of Replanting Condition in 2019-2020",
            MO + "/wp-content/uploads/2021/02/15.Table_.pdf",
            "15.Table_.pdf",
        ),
        (
            "moali1",
            "Rain Fall and Temperature at Selected Stations",
            MO + "/wp-content/uploads/2021/02/1.Table_.pdf",
            "1.Table_.pdf",
        ),
    ]:
        entries[sid] = (
            title,
            MO + "/home-page/statistics" if sid.startswith("moali") else url,
            url,
            filename,
            None,
        )
    if dry_run:
        return [
            {"source_id": sid, "status": "planned"}
            for sid in entries
            if sources is None or sid in sources
        ]
    raw.mkdir(parents=True, exist_ok=True)
    meta.mkdir(parents=True, exist_ok=True)
    manifest = meta / "manifest.json"
    prior = (
        {r["source_id"]: r for r in json.loads(manifest.read_text(encoding="utf-8"))}
        if manifest.exists()
        else {}
    )
    failure_file = meta / "acquisition_failures.json"
    previous_failures = (
        {r["source_id"]: r for r in json.loads(failure_file.read_text(encoding="utf-8"))}
        if failure_file.exists()
        else {}
    )
    for sid, record in prior.items():
        file = (root / record["path"]).resolve()
        if not file.is_relative_to(raw.resolve()):
            raise ValueError("Invalid archive path")
        expected = record["file_checksum_sha256"]
        if valid(file) and hashlib.sha256(file.read_bytes()).hexdigest() == expected:
            records.append(record)
        else:
            previous_failures[sid] = {
                "source_id": sid,
                "status": "failed",
                "reason": "Missing PDF or checksum mismatch",
                "expected_sha256": expected,
            }
    robots = {}
    with httpx.Client(
        timeout=12, follow_redirects=True, headers={"User-Agent": "AgriQillResearch/1.0"}
    ) as client:

        def allowed(url):
            from urllib.parse import urlsplit

            u = urlsplit(url)
            host = u.scheme + "://" + u.netloc
            if host not in robots:
                rp = RobotFileParser()
                try:
                    cached = inspect / "robots1.txt"
                    if host == MMS and cached.exists():
                        rp.parse(cached.read_text(encoding="utf-8").splitlines())
                    else:
                        try:
                            r = client.get(host + "/robots.txt")
                        except httpx.HTTPError:
                            result = subprocess.run(
                                ["curl", "-fsSL", "--max-time", "15", host + "/robots.txt"],
                                capture_output=True,
                                timeout=20,
                            )
                            if result.returncode:
                                raise
                            rp.parse(result.stdout.decode("utf-8", errors="replace").splitlines())
                            robots[host] = rp
                            return rp.can_fetch("AgriQillResearch", url)
                        if r.status_code == 404:
                            rp.parse([])
                        elif r.is_success:
                            rp.parse(r.text.splitlines())
                        else:
                            rp.disallow_all = True
                except (httpx.HTTPError, OSError, subprocess.SubprocessError):
                    rp.disallow_all = True
                robots[host] = rp
            return robots[host].can_fetch("AgriQillResearch", url)

        if not offline and (sources is None or any(s.isdigit() for s in sources)):
            previous_failures.pop("catalogue", None)
            for pg in range(1, 5):
                url = (
                    CAT
                    if pg == 1
                    else MMS + "/contents/contents_fileDb.jsp?code_code=005&pagelistscale=10"
                    f"&jkey=&jword=&pg={pg}"
                )
                try:
                    if not allowed(url):
                        raise RuntimeError("robots.txt disallows catalogue or unavailable")
                    time.sleep(1)
                    result = client.get(url)
                    result.raise_for_status()
                    html = result.content.decode("utf-8", errors="replace")
                    catalogue(html)
                    (meta / f"catalogue-{pg}.html").write_text(html, encoding="utf-8")
                except (httpx.HTTPError, OSError, RuntimeError) as exc:
                    previous_failures["catalogue"] = {
                        "source_id": "catalogue",
                        "status": "failed",
                        "reason": str(exc),
                    }
                    break

        if sources is not None:
            for sid in sources:
                if sid not in entries:
                    previous_failures[sid] = {
                        "source_id": sid,
                        "status": "failed",
                        "reason": "Source not found in available catalogue",
                    }

        for sid, (title, source_url, url, name, mask) in entries.items():
            if sources is not None and sid not in sources:
                continue
            dest = raw / (sid + ".pdf")
            existing = inspect / (sid + ".pdf")
            try:
                expected = previous_failures.get(sid, {}).get("expected_sha256")
                if (
                    dest.exists()
                    and expected
                    and hashlib.sha256(dest.read_bytes()).hexdigest() != expected
                ):
                    raise ValueError("Archive checksum mismatch, manual review required")
                if not valid(dest):
                    if valid(existing):
                        shutil.copyfile(existing, dest)
                    elif offline:
                        raise RuntimeError("No readable cached PDF")
                    else:
                        if not allowed(url):
                            raise RuntimeError("robots.txt disallows download or unavailable")
                        attempts = 3 if retry else 2
                        for attempt in range(attempts):
                            try:
                                time.sleep(1)
                                kwargs = (
                                    {
                                        "data": {
                                            "dirsub": "publication",
                                            "filemask": mask,
                                            "filename": name,
                                            "isimg": "N",
                                            "pub": "Y",
                                            "pub_seq": sid,
                                        }
                                    }
                                    if mask
                                    else {}
                                )
                                temp = raw / (sid + ".part")
                                if mask:
                                    fields = kwargs["data"]
                                    command = [
                                        "curl",
                                        "-fsSL",
                                        "--max-time",
                                        "60",
                                        "--max-filesize",
                                        str(150 * 1024 * 1024),
                                        "-o",
                                        str(temp),
                                    ]
                                    for key, value in fields.items():
                                        command.extend(["--data-urlencode", f"{key}={value}"])
                                    result = subprocess.run(
                                        command + [url], capture_output=True, timeout=65
                                    )
                                    if result.returncode:
                                        raise RuntimeError(
                                            result.stderr.decode(errors="replace")[:300]
                                        )
                                else:
                                    result = subprocess.run(
                                        [
                                            "curl",
                                            "-fsSL",
                                            "--max-time",
                                            "60",
                                            "--max-filesize",
                                            str(150 * 1024 * 1024),
                                            "-o",
                                            str(temp),
                                            url,
                                        ],
                                        capture_output=True,
                                        timeout=65,
                                    )
                                    if result.returncode:
                                        raise RuntimeError(
                                            result.stderr.decode(errors="replace")[:300]
                                        )
                                if not valid(temp):
                                    raise RuntimeError("Unreadable PDF response")
                                temp.replace(dest)
                                break
                            except (
                                httpx.HTTPError,
                                RuntimeError,
                                OSError,
                                subprocess.SubprocessError,
                            ):
                                if attempt == attempts - 1:
                                    raise
                                time.sleep(2**attempt)
                digest = hashlib.sha256(dest.read_bytes()).hexdigest()
                if expected and digest != expected:
                    raise ValueError("Replacement checksum mismatch, manual review required")
                previous = prior.get(sid, {})
                record = {
                    "source_id": sid,
                    "status": "acquired",
                    "publisher": "MMSIS / Central Statistical Organization"
                    if mask
                    else "Ministry of Agriculture, Livestock and Irrigation"
                    if sid.startswith("moali")
                    else "World Bank",
                    "publication_title": title,
                    "source_url": source_url,
                    "download_url": url,
                    "publication_date": previous.get("publication_date"),
                    "entered_date": dates.get(sid) or previous.get("entered_date"),
                    "download_date": datetime.fromtimestamp(dest.stat().st_mtime, UTC).isoformat(),
                    "file_checksum_sha256": digest,
                    "original_filename": name,
                    "license_or_access_status": "Publicly accessible; reuse license unverified",
                    "geographic_coverage": "Myanmar",
                    "temporal_coverage": (
                        re.search(r"\d{4}-\d{4}(?:_to_\d{4}-\d{4})?", name)
                        .group()
                        .replace("_", " ")
                        if re.search(r"\d{4}-\d{4}(?:_to_\d{4}-\d{4})?", name)
                        else None
                    ),
                    "extraction_method": "PDF text extraction",
                    "path": dest.relative_to(root).as_posix(),
                }
                records = [r for r in records if r["source_id"] != sid]
                records.append(record)
                previous_failures.pop(sid, None)
            except Exception as exc:
                records = [r for r in records if r["source_id"] != sid]
                if not offline or sid not in previous_failures:
                    previous_failures[sid] = {
                        **previous_failures.get(sid, {}),
                        "source_id": sid,
                        "status": "failed",
                        "reason": str(exc),
                    }
    (meta / "manifest.json").write_text(json.dumps(records, indent=2), encoding="utf-8")
    failures = list(previous_failures.values())
    failure_file.write_text(json.dumps(failures, indent=2), encoding="utf-8")
    return records
