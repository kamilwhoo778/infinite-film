"""Downloads the newest stable MobileVLCKit from CocoaPods and prepares it for linking.

Usage: python3 fetch_vlckit.py <destination folder>
Writes <dest>/MobileVLCKit.framework, <dest>/linkflags.txt, <dest>/kind.txt and <dest>/COPYING.txt.
Set VLCKIT_VERSION to pin a version.
"""
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

NAME = "MobileVLCKit"
dest = pathlib.Path(sys.argv[1]).resolve()
framework = dest / f"{NAME}.framework"
if framework.exists() and (dest / "linkflags.txt").exists() and (dest / "kind.txt").exists():
    print("VLCKit already prepared:", (dest / "version.txt").read_text().strip() if (dest / "version.txt").exists() else "?")
    sys.exit(0)


def fetch(url, timeout=120):
    request = urllib.request.Request(url, headers={"User-Agent": "padtorrent-build"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


shard = hashlib.md5(NAME.encode()).hexdigest()[:3]
a, b, c = shard
version = os.environ.get("VLCKIT_VERSION", "").strip()
if not version:
    listing = fetch(f"https://cdn.cocoapods.org/all_pods_versions_{a}_{b}_{c}.txt").decode()
    line = next(l for l in listing.splitlines() if l.split("/")[0] == NAME)
    stable = [v for v in line.split("/")[1:] if re.fullmatch(r"\d+(\.\d+)*", v)]
    version = max(stable, key=lambda v: tuple(int(x) for x in v.split(".")))
print("MobileVLCKit version:", version)
spec = json.loads(fetch(f"https://cdn.cocoapods.org/Specs/{a}/{b}/{c}/{NAME}/{version}/{NAME}.podspec.json"))
print(json.dumps(spec, indent=1))
source = spec["source"]["http"]

work = pathlib.Path(tempfile.mkdtemp(prefix="vlckit-"))
archive = work / pathlib.Path(source).name
print("Downloading", source)
with urllib.request.urlopen(urllib.request.Request(source, headers={"User-Agent": "padtorrent-build"}), timeout=600) as response, open(archive, "wb") as out:
    shutil.copyfileobj(response, out, 1 << 20)
print("Downloaded", archive.stat().st_size // (1 << 20), "MB")
extracted = work / "x"
if archive.suffix == ".zip":
    subprocess.run(["ditto", "-x", "-k", str(archive), str(extracted)], check=True)
else:
    with tarfile.open(archive, "r:*") as tar:
        tar.extractall(extracted)

candidates = []
for root, dirs, _ in os.walk(extracted):
    for name in dirs:
        if name == f"{NAME}.framework":
            path = pathlib.Path(root) / name
            text = str(path).lower()
            if "simulator" in text or "maccatalyst" in text or "tvos" in text:
                continue
            candidates.append(path)
print("Framework candidates:", *candidates, sep="\n  ")
if not candidates:
    sys.exit("MobileVLCKit.framework for iOS devices not found")
candidates.sort(key=lambda p: (0 if "ios-arm64" in str(p) else 1, len(str(p))))
chosen = candidates[0]
if dest.exists():
    shutil.rmtree(dest)
dest.mkdir(parents=True)
shutil.copytree(chosen, framework, symlinks=True)

binary = framework / NAME
info = subprocess.run(["lipo", "-info", str(binary)], capture_output=True, text=True).stdout
print(info.strip())
if "arm64" in info and ("armv7" in info or "x86_64" in info or "i386" in info):
    subprocess.run(["lipo", str(binary), "-thin", "arm64", "-output", str(binary) + ".thin"], check=True)
    os.replace(str(binary) + ".thin", binary)
kind = subprocess.run(["file", "-b", str(binary)], capture_output=True, text=True).stdout
print("Binary kind:", kind.strip())
(dest / "kind.txt").write_text("static" if "ar archive" in kind else "dynamic")


def as_list(value):
    if value is None:
        return []
    return [value] if isinstance(value, str) else list(value)


frameworks = as_list(spec.get("frameworks")) + as_list(spec.get("ios", {}).get("frameworks"))
libraries = as_list(spec.get("libraries")) + as_list(spec.get("ios", {}).get("libraries"))
frameworks = list(dict.fromkeys(frameworks or ["QuartzCore", "CoreText", "AVFoundation", "Security", "CFNetwork",
                                               "AudioToolbox", "OpenGLES", "CoreGraphics", "VideoToolbox", "CoreMedia"]))
libraries = list(dict.fromkeys(libraries + ["c++", "xml2", "z", "bz2", "iconv"]))
flags = [f"-framework {f}" for f in frameworks] + [f"-l{l}" for l in libraries]
(dest / "linkflags.txt").write_text(" ".join(flags) + "\n")
(dest / "version.txt").write_text(version)
print("Link flags:", " ".join(flags))

for root, _, files in os.walk(extracted):
    for name in files:
        if name.upper().startswith("COPYING") or name.upper().startswith("LICENSE"):
            shutil.copy(pathlib.Path(root) / name, dest / "COPYING.txt")
            break
    if (dest / "COPYING.txt").exists():
        break
shutil.rmtree(work, ignore_errors=True)
