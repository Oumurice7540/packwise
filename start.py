"""Bootstrap an isolated Packwise install without changing the user's Python."""
from pathlib import Path
import os
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parent
ENV = ROOT / ".venv"
PYTHON = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REQUIREMENTS = ROOT / "requirements.txt"
MARKER = ENV / ".packwise-requirements"


def main():
    if not (3, 10) <= sys.version_info[:2] <= (3, 13):
        sys.exit("請使用 Python 3.10～3.13，建議使用 Python 3.12。")
    if not PYTHON.exists():
        print("建立 Packwise 專用 Python 環境…", flush=True)
        venv.create(ENV, with_pip=True)
    specs = REQUIREMENTS.read_bytes()
    if not MARKER.exists() or MARKER.read_bytes() != specs:
        subprocess.run([PYTHON, "-m", "pip", "install", "-r", REQUIREMENTS], check=True)
        MARKER.write_bytes(specs)
    command = [str(PYTHON), str(ROOT / "server.py")]
    if os.name == "nt":
        # subprocess quotes Windows paths, including project folders with spaces.
        sys.exit(subprocess.call(command))
    os.execv(str(PYTHON), command)


if __name__ == "__main__":
    main()
