#!/usr/bin/env python3
"""
High-accuracy OCR audit for the KM100 OJT document archive.

Pipeline
--------
  PDF / JPG / PNG
    -> 300 DPI rasterisation (PyMuPDF; the text layer is used only when it is
       already substantial, so image-only scanner PDFs are always re-rendered)
    -> auto-orientation (0/90/180/270 chosen by OCR text quality)
    -> 2x-3x upscaling for low-resolution scans
    -> grayscale, denoise, CLAHE contrast, adaptive (Sauvola-style) threshold
    -> deskew from Hough line angles
    -> OCR with PaddleOCR (Surya / pytesseract available as fallbacks)
    -> classification through the project's existing JS rules (single source
       of truth: scripts/ocr/classify.js)

Nothing is written to MySQL here. The script prints per-file evidence and can
emit a pages.json-compatible dataset for the JS canonical/sync pipeline.

Usage
-----
  python BACKEND/scripts/ocr_audit.py --files "Batch-RQM49-0021/QUIAMCO ANNA ROSE/Image_00006.pdf"
  python BACKEND/scripts/ocr_audit.py --sample 12
  python BACKEND/scripts/ocr_audit.py --batch Batch-RQM49-0019 --limit 20
  python BACKEND/scripts/ocr_audit.py --sample 12 --emit-pages BACKEND/storage/app/ocr/pages.py.json
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import warnings
from pathlib import Path

os.environ.setdefault("GLOG_minloglevel", "3")
os.environ.setdefault("FLAGS_use_mkldnn", "0")
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
warnings.filterwarnings("ignore")

import cv2
import numpy as np

try:
    import fitz  # PyMuPDF
except ImportError:  # pragma: no cover
    fitz = None

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "FRONTEND" / "documents"
STORE = ROOT / "BACKEND" / "storage" / "app" / "ocr"
CLASSIFY_CLI = ROOT / "BACKEND" / "scripts" / "ocr" / "classify_cli.js"
NODE = shutil.which("node") or "node"

SLOTS = {
    1: "TESDA Registration Form / Learners Profile Form (MIS 03-01)",
    2: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)",
    3: "Transcript of Records / Form 137 / Diploma / ALS Certificate (High School or College)",
    4: "1pc. Passport Size Picture (White background, with collar, no eyeglasses)",
    5: "Valid ID (Government Issued) / Barangay Clearance / Cedula",
    6: "Barangay Indigency / Certificate of Residency",
    7: "Medical Certificate / Health Clearance",
}

COMMON_WORDS = set(
    """republic philippines barangay certificate certification certify name date school this the of to and
    city province office birth medical record diploma student tesda technical education skills development
    authority region division district learner trainee qualification address contact whom may concern issued
    request form registration university college card identification resident residency clearance cedula
    transcript report grade year semester course subject units average honor graduate graduation conferred
    marriage live registrar civil national statistics philippine statistics authority card driver license
    passport umid postal voter precinct sss gsis philhealth prc senior citizen disability pwd indigency
    residency medical health clinic physician examination laboratory chest ray drug test fit work study
    profile learners mis t2mis assessment literacy numeracy answer sheet employment job""" .split()
)


# --------------------------------------------------------------------------- #
# OCR engines
# --------------------------------------------------------------------------- #
class BaseEngine:
    name = "base"

    def read(self, img_bgr: np.ndarray) -> tuple[str, float, int]:
        raise NotImplementedError


class PaddleEngine(BaseEngine):
    name = "paddleocr"

    def __init__(self) -> None:
        from paddleocr import PaddleOCR  # imported lazily: model load takes seconds

        # enable_mkldnn=False avoids a PaddlePaddle 3.3 PIR/oneDNN crash on Windows.
        self.engine = PaddleOCR(
            lang="en",
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
            enable_mkldnn=False,
        )

    def read(self, img_bgr):
        if img_bgr.ndim == 2:
            img_bgr = cv2.cvtColor(img_bgr, cv2.COLOR_GRAY2BGR)
        result = self.engine.predict(img_bgr)
        if not result:
            return "", 0.0, 0
        first = result[0]
        texts = first.get("rec_texts") if hasattr(first, "get") else None
        scores = first.get("rec_scores") if hasattr(first, "get") else None
        if not texts:
            texts = [line[1][0] for line in first[0] if line and line[1]]
            scores = [line[1][1] for line in first[0] if line and line[1]]
        texts = list(texts or [])
        scores = list(scores or [])
        text = " ".join(str(t) for t in texts)
        conf = float(np.mean(scores)) if scores else 0.0
        return text, conf, len(texts)


class SuryaEngine(BaseEngine):
    name = "surya"

    def __init__(self) -> None:
        from PIL import Image
        from surya.detection import DetectionPredictor
        from surya.recognition import RecognitionPredictor

        self._image = Image
        self.det = DetectionPredictor()
        self.rec = RecognitionPredictor()

    def read(self, img_bgr):
        pil = self._image.fromarray(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB))
        preds = self.rec([pil], det_predictor=self.det)
        lines = preds[0].text_lines if preds else []
        texts = [line.text for line in lines]
        confs = [float(getattr(line, "confidence", 0) or 0) for line in lines]
        return " ".join(texts), (float(np.mean(confs)) if confs else 0.0), len(texts)


class TesseractEngine(BaseEngine):
    name = "tesseract"

    def __init__(self) -> None:
        import pytesseract

        self.pytesseract = pytesseract
        if not shutil.which("tesseract"):
            raise RuntimeError("tesseract binary not found on PATH")

    def read(self, img_bgr):
        gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY) if img_bgr.ndim == 3 else img_bgr
        data = self.pytesseract.image_to_data(gray, output_type=self.pytesseract.Output.DICT)
        words, confs = [], []
        for word, conf in zip(data["text"], data["conf"]):
            if word.strip() and float(conf) >= 0:
                words.append(word.strip())
                confs.append(float(conf) / 100.0)
        return " ".join(words), (float(np.mean(confs)) if confs else 0.0), len(words)


_ENGINE_CACHE: dict[str, BaseEngine] = {}


def get_engine(preferred: str) -> BaseEngine:
    want = (preferred or "auto").lower()
    order = {
        "auto": ["paddle", "surya", "tesseract"],
        "paddle": ["paddle", "surya", "tesseract"],
        "surya": ["surya", "paddle", "tesseract"],
        "tesseract": ["tesseract", "paddle", "surya"],
    }.get(want, ["paddle", "surya", "tesseract"])

    errors = []
    for key in order:
        if key in _ENGINE_CACHE:
            return _ENGINE_CACHE[key]
        try:
            engine = {"paddle": PaddleEngine, "surya": SuryaEngine, "tesseract": TesseractEngine}[key]()
            _ENGINE_CACHE[key] = engine
            return engine
        except Exception as exc:  # missing package / model / binary
            errors.append(f"{key}: {exc}")
    raise RuntimeError("no OCR engine available:\n  " + "\n  ".join(errors))


# --------------------------------------------------------------------------- #
# Image / PDF preparation
# --------------------------------------------------------------------------- #
def imread_unicode(path: Path) -> np.ndarray | None:
    data = np.fromfile(str(path), dtype=np.uint8)
    if data.size == 0:
        return None
    return cv2.imdecode(data, cv2.IMREAD_COLOR)


def pdf_pages(path: Path, dpi: int, prefer_text: bool):
    """Yield (page_number, bgr_image | None, embedded_text)."""
    if fitz is None:
        raise RuntimeError("PyMuPDF is required for PDF input: pip install pymupdf")
    doc = fitz.open(str(path))
    try:
        for index, page in enumerate(doc):
            embedded = page.get_text("text").strip()
            if prefer_text and len(embedded) >= 200:
                yield index + 1, None, embedded
                continue
            pix = page.get_pixmap(dpi=dpi, alpha=False)
            img = np.frombuffer(pix.samples, dtype=np.uint8)
            img = img.reshape(pix.height, pix.width, pix.n)
            if pix.n == 4:
                img = cv2.cvtColor(img, cv2.COLOR_BGRA2BGR)
            elif pix.n == 1:
                img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
            else:
                img = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
            yield index + 1, img, ""
    finally:
        doc.close()


def image_pages(path: Path, dpi: int, prefer_text: bool):
    img = imread_unicode(path)
    if img is None:
        raise RuntimeError("could not decode image")
    yield 1, img, ""


def rotate90(img: np.ndarray, angle: int) -> np.ndarray:
    if angle == 90:
        return cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE)
    if angle == 180:
        return cv2.rotate(img, cv2.ROTATE_180)
    if angle == 270:
        return cv2.rotate(img, cv2.ROTATE_90_COUNTERCLOCKWISE)
    return img


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", str(text).lower())).strip()


def quality(text: str, conf: float) -> float:
    t = normalize(text)
    if not t:
        return 0.0
    words = t.split()
    hits = sum(1 for w in words if w in COMMON_WORDS)
    return hits * 3.0 + min(len(words), 150) / 60.0 + conf * 2.0


def estimate_skew(gray: np.ndarray) -> float:
    h, w = gray.shape[:2]
    scale = 900.0 / max(h, w) if max(h, w) > 900 else 1.0
    small = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    binary = cv2.threshold(small, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    lines = cv2.HoughLinesP(
        binary, 1, np.pi / 180, threshold=80,
        minLineLength=max(60, int(small.shape[1] * 0.25)), maxLineGap=25,
    )
    if lines is None:
        return 0.0
    angles = []
    for x1, y1, x2, y2 in lines[:, 0]:
        angle = np.degrees(np.arctan2(float(y2 - y1), float(x2 - x1)))
        if -15.0 <= angle <= 15.0:
            angles.append(angle)
    if not angles:
        return 0.0
    return float(np.median(angles))


def deskew(img: np.ndarray) -> tuple[np.ndarray, float]:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    angle = estimate_skew(gray)
    if abs(angle) < 0.4:
        return img, 0.0
    angle = float(np.clip(angle, -10.0, 10.0))
    h, w = img.shape[:2]
    matrix = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, 1.0)
    out = cv2.warpAffine(img, matrix, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT,
                         borderValue=(255, 255, 255))
    return out, angle


def upscale(img: np.ndarray, cap: int = 4200) -> np.ndarray:
    h, w = img.shape[:2]
    longest = max(h, w)
    if longest >= 1800:
        factor = 1.0
    elif longest < 1000:
        factor = 3.0
    elif longest < 1400:
        factor = 2.0
    else:
        factor = 1.5
    if factor == 1.0:
        return img
    factor = min(factor, cap / float(longest))
    return cv2.resize(img, None, fx=factor, fy=factor, interpolation=cv2.INTER_CUBIC)


def preprocess_variants(img: np.ndarray):
    """Grayscale/contrast and adaptive-binarised variants for one page."""
    big = upscale(img)
    skewed, _ = deskew(big)
    gray = cv2.cvtColor(skewed, cv2.COLOR_BGR2GRAY) if skewed.ndim == 3 else skewed
    # Median blur removes scanner speckle without the huge cost of NL-means at
    # 300 DPI; small crops still get the higher-quality filter.
    if max(gray.shape[:2]) < 1200:
        denoised = cv2.fastNlMeansDenoising(gray, None, h=7, templateWindowSize=7, searchWindowSize=21)
    else:
        denoised = cv2.medianBlur(gray, 3)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(denoised)
    binary = cv2.adaptiveThreshold(
        clahe, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15,
    )
    return [("gray", clahe), ("binary", binary)]


def best_orientation(engine: BaseEngine, img: np.ndarray):
    """Pick 0/90/180/270 using OCR quality on a downscaled copy."""
    h, w = img.shape[:2]
    scale = 1100.0 / max(h, w) if max(h, w) > 1100 else 1.0
    small = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1 else img
    best = (0, -1.0, "")
    for angle in (0, 90, 180, 270):
        text, conf, _ = engine.read(rotate90(small, angle))
        score = quality(text, conf)
        if score > best[1]:
            best = (angle, score, text)
        if angle == 0 and score >= 10:
            break
    return best


# --------------------------------------------------------------------------- #
# Classification (delegated to the JS rules)
# --------------------------------------------------------------------------- #
def classify_texts(texts: list[str]) -> list[dict]:
    proc = subprocess.run(
        [NODE, str(CLASSIFY_CLI)],
        input=json.dumps(texts),
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0:
        raise RuntimeError("classifier failed: " + (proc.stderr or proc.stdout))
    return json.loads(proc.stdout)


# --------------------------------------------------------------------------- #
# File iteration
# --------------------------------------------------------------------------- #
BATCHES = [
    "Batch-RQM49-0019", "Batch-RQM49-0021", "Batch-RQM49-0024", "Batch-RQM49-0025",
    "Batch-RQM49-0026", "Batch-RQM49-0027", "Batch-RQM49-0028", "Batch-RQM49-0029",
    "Batch-RQM49-0030", "Batch-RQM49-0139", "Batch-RQM49-0140", "Batch-RQM49-0141",
    "Batch-RQM49-0142", "Batch-RQM49-0212", "Batch-RQM49-0213", "Batch-Sir-Bonifacio-CSS-BOGO-SO",
]
NON_STUDENT = re.compile(r"^(certificate|so files)$", re.I)
FILE_RE = re.compile(r"\.(pdf|jpe?g|png)$", re.I)


def list_docs(batch: str | None = None):
    out = []
    batches = [batch] if batch else BATCHES
    for name in batches:
        batch_dir = DOCS / name
        if not batch_dir.is_dir():
            continue
        for student in sorted(batch_dir.iterdir()):
            if not student.is_dir() or NON_STUDENT.match(student.name) or student.name.startswith("~$"):
                continue
            for file in sorted(student.iterdir()):
                if file.is_file() and FILE_RE.search(file.name):
                    out.append(file.relative_to(DOCS).as_posix())
    return out


def pick_sample(count: int) -> list[str]:
    """Prefer pages that the old pipeline read badly: rotated, tiny or empty."""
    cache_path = STORE / "pages.json"
    hard, easy = [], []
    if cache_path.exists():
        data = json.loads(cache_path.read_text(encoding="utf-8")).get("files", {})
        seen = set()
        for rel, value in data.items():
            if rel in seen:
                continue
            pages = value.get("pages") or []
            worst_rot = any(p.get("rotation") for p in pages)
            shortest = min((len((p.get("text") or "").strip()) for p in pages), default=0)
            item = (rel, worst_rot, shortest)
            if worst_rot or shortest < 60:
                hard.append(item)
            else:
                easy.append(item)
            seen.add(rel)
    hard.sort(key=lambda x: (not x[1], x[2]))
    chosen = [rel for rel, _, _ in hard[:count]]
    if len(chosen) < count:
        chosen += [rel for rel, _, _ in easy[: count - len(chosen)]]
    return chosen


def resolve(paths: list[str]) -> list[str]:
    resolved = []
    for raw in paths:
        candidate = Path(raw)
        if candidate.is_file():
            try:
                resolved.append(candidate.resolve().relative_to(DOCS.resolve()).as_posix())
                continue
            except ValueError:
                raise SystemExit(f"file is outside {DOCS}: {raw}")
        rel = raw.replace("\\", "/").lstrip("/")
        if (DOCS / rel).is_file():
            resolved.append(rel)
        else:
            raise SystemExit(f"not found: {raw}")
    return resolved


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main() -> int:
    parser = argparse.ArgumentParser(description="High-accuracy OCR audit for OJT documents")
    parser.add_argument("--files", help="comma separated relative paths under FRONTEND/documents")
    parser.add_argument("--sample", type=int, help="auto-pick N hard files from the current OCR cache")
    parser.add_argument("--batch", help="limit to one batch folder")
    parser.add_argument("--limit", type=int, help="limit number of files")
    parser.add_argument("--dpi", type=int, default=300, help="PDF rasterisation DPI (default 300)")
    parser.add_argument("--engine", default="auto", choices=["auto", "paddle", "surya", "tesseract"])
    parser.add_argument("--out", help="write full JSON evidence to this path")
    parser.add_argument("--emit-pages", help="write a pages.json-compatible file for the JS pipeline")
    parser.add_argument("--merge-pages", action="store_true", help="merge emitted pages into the existing pages.json")
    parser.add_argument("--no-prefer-text", action="store_true", help="always rasterise PDFs, even when a text layer exists")
    parser.add_argument("--text-chars", type=int, default=160, help="preview characters per page")
    args = parser.parse_args()

    if args.files:
        files = resolve([p.strip() for p in args.files.split(",") if p.strip()])
    elif args.sample:
        files = pick_sample(args.sample)
    else:
        files = list_docs(args.batch)
        if args.limit:
            files = files[: args.limit]
    if not files:
        print("no files selected", file=sys.stderr)
        return 1

    engine = get_engine(args.engine)
    print(f"engine={engine.name} dpi={args.dpi} files={len(files)}")
    print("-" * 118)

    rows = []
    evidence_files: dict[str, dict] = {}
    started = time.time()
    for rel in files:
        file_started = time.time()
        path = DOCS / rel
        is_pdf = path.suffix.lower() == ".pdf"
        pages_iter = pdf_pages(path, args.dpi, not args.no_prefer_text) if is_pdf else image_pages(path, args.dpi, True)
        file_entry = {"file": rel, "pages": [], "error": None}
        try:
            for page_number, img, embedded in pages_iter:
                page_started = time.time()
                if img is None:
                    text, conf, lines, rotation, variant = embedded, 1.0, len(embedded.splitlines()), 0, "text-layer"
                else:
                    rotation, orient_score, _ = best_orientation(engine, img)
                    rotated = rotate90(img, rotation)
                    variants = preprocess_variants(rotated)
                    text, conf, lines = engine.read(variants[0][1])
                    variant = variants[0][0]
                    best_score = quality(text, conf)
                    # The binarised variant helps faint/carbon-copy scans but is
                    # only worth a second OCR pass when the first read is weak.
                    if best_score < 12 and len(variants) > 1:
                        alt_text, alt_conf, alt_lines = engine.read(variants[1][1])
                        alt_score = quality(alt_text, alt_conf)
                        if alt_score > best_score:
                            text, conf, lines, variant = alt_text, alt_conf, alt_lines, variants[1][0]

                verdict = classify_texts([text])[0]
                elapsed = time.time() - page_started
                page = {
                    "page": page_number,
                    "width": None if img is None else int(img.shape[1]),
                    "height": None if img is None else int(img.shape[0]),
                    "rotation": rotation,
                    "variant": variant,
                    "confidence": round(conf, 3),
                    "lines": lines,
                    "text": text,
                    "category": verdict["cat"],
                    "categories": verdict["cats"],
                    "scores": verdict["scores"],
                    "seconds": round(elapsed, 1),
                }
                file_entry["pages"].append(page)
                slot = SLOTS.get(verdict["cat"], "-")
                preview = re.sub(r"\s+", " ", text).strip()[: args.text_chars]
                print(f"{rel} p{page_number} rot={rotation} {variant} conf={conf:.2f} cat={verdict['cat']} {slot[:38]}")
                print(f"    {preview}")
                rows.append((rel, page_number, verdict["cat"], slot, round(conf, 2), len(text), rotation))
        except Exception as exc:
            file_entry["error"] = str(exc)
            print(f"{rel} ERROR {exc}")
        file_entry["seconds"] = round(time.time() - file_started, 1)
        evidence_files[rel] = file_entry

    # ---------------- summary ----------------
    print("-" * 118)
    print(f"pages OCR'd: {len(rows)} in {time.time() - started:.1f}s")

    by_cat: dict[int, int] = {}
    for _, _, cat, _, _, _, _ in rows:
        by_cat[cat] = by_cat.get(cat, 0) + 1
    print("\ncategory distribution (0 = unreadable / unmapped):")
    for cat in sorted(by_cat):
        print(f"  {cat}: {by_cat[cat]:4d}  {SLOTS.get(cat, 'unmapped')}")

    ambiguous = [r for r in rows if r[2] == 0 or r[4] < 0.55]
    if ambiguous:
        print("\nambiguous / low-confidence pages (left unattached, never defaulted to Valid ID):")
        for rel, page, cat, slot, conf, chars, rot in ambiguous:
            print(f"  {rel} p{page} cat={cat} conf={conf} chars={chars} rot={rot}")

    evidence = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "engine": engine.name,
        "dpi": args.dpi,
        "files": evidence_files,
    }
    out_path = Path(args.out) if args.out else STORE / "ocr_audit_last.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if args.emit_pages or args.merge_pages:
        emitted_files = {
            rel: {
                "pages": [
                    {
                        "page": p["page"],
                        "width": p["width"],
                        "height": p["height"],
                        "rotation": p["rotation"],
                        "text": p["text"],
                    }
                    for p in entry["pages"]
                ],
                "error": entry["error"],
            }
            for rel, entry in evidence_files.items()
        }
        emitted = {
            "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "engine": engine.name,
            "dpi": args.dpi,
            "files": emitted_files,
        }
        target = Path(args.emit_pages) if args.emit_pages else STORE / "pages.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        if args.merge_pages:
            existing = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {"files": {}}
            existing.setdefault("files", {}).update(emitted["files"])
            existing["generated_at"] = emitted["generated_at"]
            existing["engine"] = engine.name
            emitted = existing
        target.write_text(json.dumps(emitted), encoding="utf-8")
        print(f"\nemitted pages: {target}")

    print(f"evidence JSON: {out_path}")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
