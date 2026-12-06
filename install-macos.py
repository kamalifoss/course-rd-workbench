#!/usr/bin/env python3
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


SOURCE = Path(__file__).resolve().parent
APPLICATIONS = Path.home() / "Applications"
LOG_DIR = Path.home() / "Library/Logs/课程研发工作台"
LABEL = "local.kamalifoss.course-rd-workbench"
START_NAME = "课程研发工作台"
APP_NAMES = {"start": START_NAME, "stop": "停止课程研发工作台"}


def bundle_path(directory, name):
    return directory / f"{name}.app"


def build_app(staging, mode, name):
    bundle = staging / f"{name}.app"
    contents = bundle / "Contents"
    executable = contents / "MacOS/Launcher"
    executable.parent.mkdir(parents=True)
    resources = contents / "Resources"
    resources.mkdir()
    subprocess.run([
        "/usr/bin/clang", "-fobjc-arc", "-O2", "-framework", "AppKit",
        str(SOURCE / "launcher.m"), "-o", str(executable),
    ], check=True)
    launcher = APPLICATIONS / f"{START_NAME}.app" / "Contents/Resources" / "launch-macos.sh"
    info = {
        "CFBundleIdentifier": f"{LABEL}.{mode}",
        "CFBundleName": name,
        "CFBundleDisplayName": name,
        "CFBundleExecutable": "Launcher",
        "CFBundlePackageType": "APPL",
        "CFBundleVersion": "1",
        "LSUIElement": True,
        "LauncherScript": str(launcher),
        "LauncherAction": mode,
    }
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))

    if mode == "start":
        runtime = resources / "workbench"
        runtime.mkdir()
        shutil.copyfile(SOURCE / "launch-macos.sh", resources / "launch-macos.sh")
        for filename in ("serve.sh", "server.mjs", "render.py"):
            shutil.copyfile(SOURCE / filename, runtime / filename)
        for folder, patterns in (("lib", ("*.mjs",)), ("public", ("*.html", "*.css", "*.js")),
                                 ("docs", ("*.md",))):
            (runtime / folder).mkdir()
            for pattern in patterns:
                for file in (SOURCE / folder).glob(pattern):
                    shutil.copyfile(file, runtime / folder / file.name)

        installed_runtime = bundle_path(APPLICATIONS, START_NAME) / "Contents/Resources/workbench"
        node = shutil.which("node")
        if not node:
            raise SystemExit("请先安装 Node.js。")
        settings = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "COURSE_DATA_DIR": str(SOURCE / "data/workbench"),
            "COURSE_VAULT": str(SOURCE / "data/vault"),
            "COURSE_PYTHON": sys.executable,
        }
        for name in ("COURSE_PORT", "COURSE_DATA_DIR", "COURSE_VAULT", "COURSE_PPT_GUIDE",
                     "COURSE_CHROME", "COURSE_PYTHON", "COURSE_CODEX_BIN",
                     "COURSE_CODEX_SESSIONS_DIR", "COURSE_OPENCODE_BIN", "COURSE_OPENCODE_MODEL"):
            if os.environ.get(name):
                settings[name] = os.environ[name]
        if not os.environ.get("COURSE_VAULT"):
            (SOURCE / "data/vault").mkdir(parents=True, exist_ok=True)
        (resources / "port").write_text(settings.get("COURSE_PORT", "8765") + "\n", encoding="utf-8")
        agent = {
            "Label": LABEL,
            "ProgramArguments": [node, str(installed_runtime / "server.mjs")],
            "WorkingDirectory": str(SOURCE),
            "EnvironmentVariables": settings,
            "RunAtLoad": True,
            "StandardOutPath": str(LOG_DIR / "server.log"),
            "StandardErrorPath": str(LOG_DIR / "server.log"),
        }
        (resources / f"{LABEL}.plist").write_bytes(plistlib.dumps(agent))

    subprocess.run(["/usr/bin/codesign", "--force", "--sign", "-", bundle], check=True)
    subprocess.run(["/usr/bin/codesign", "--verify", "--strict", bundle], check=True)


def install():
    APPLICATIONS.mkdir(exist_ok=True)
    for mode, name in APP_NAMES.items():
        installed = bundle_path(APPLICATIONS, name)
        if installed.exists():
            info = plistlib.loads((installed / "Contents/Info.plist").read_bytes())
            if info.get("CFBundleIdentifier") != f"{LABEL}.{mode}":
                raise SystemExit(f"已存在同名应用，安装已停止：{installed}")

    with tempfile.TemporaryDirectory(prefix=".course-rd-install-", dir=APPLICATIONS) as directory:
        staging = Path(directory)
        for mode, name in APP_NAMES.items():
            build_app(staging, mode, name)
        for name in APP_NAMES.values():
            installed = bundle_path(APPLICATIONS, name)
            backup = staging / (installed.name + ".previous")
            if installed.exists():
                installed.rename(backup)
            try:
                bundle_path(staging, name).rename(installed)
            except OSError:
                if backup.exists():
                    backup.rename(installed)
                raise
            print(installed)


if __name__ == "__main__":
    install()
