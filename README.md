# 课程研发工作台 (Course R&D Workbench)

## English

Develop a course locally, from intake and design through an outline, production tasks, quality review and post-course reflection. The workbench can create versioned task packages for AI tools, import their deliverables and render outlines or slides.

**Screenshot placeholder** · A fictional course going through outline and review.

Run from the project directory with Node.js 22 or newer:

```sh
node server.mjs
```

Open `http://127.0.0.1:8765`. For PDF and PPTX rendering, install Python 3.9 or newer with `python3 -m pip install -r requirements.txt`, then run `python3 -m playwright install chromium` or set `COURSE_CHROME` to an existing Chrome/Chromium executable. On macOS with Xcode Command Line Tools, optionally install Start and Stop apps with `python3 install-macos.py`.

| Environment variable | Purpose |
| --- | --- |
| `COURSE_PORT` | Loopback port, default `8765`. |
| `COURSE_VAULT` | Optional Obsidian/reference root. Defaults to `data/vault`. |
| `COURSE_DATA_DIR` | Generated workbench state. Defaults to `data/workbench`. |
| `COURSE_PPT_GUIDE` | Optional slide guide. Defaults to `docs/slides-guide.md`. |
| `COURSE_PYTHON`, `COURSE_CHROME` | Custom rendering executables. |
| `COURSE_CODEX_BIN`, `COURSE_OPENCODE_BIN` | CLI names or paths. Defaults to commands on your PATH. |
| `COURSE_OPENCODE_MODEL` | Optional OpenCode dispatch model, of the form `deepseek/<model>`. |
| `COURSE_CODEX_SESSIONS_DIR` | Opt-in path for local quota indicators. |

Manual task handoff works with the generated task directory. Automatic dispatch uses your already configured Codex or OpenCode CLI. When starting through LaunchAgent, configure agent credentials in the CLI before starting the workbench. Run the installer again after changing its port or path settings.

AI agents helped implement the stage transitions, versioned production packages and export checks. Agents can also work on the task packages created by the app.

## 中文

面向课程研发的本地工作台，覆盖需求整理、课程设计、课纲、物料生产、自检和课后复盘。应用可以把任务和材料打成带版本的任务包，收回交付物并生成 PDF 或课件。

**截图占位** · 一门虚构课程的课纲和自检页。

安装 Node.js 22 或更新版本，运行 `node server.mjs`，打开 `http://127.0.0.1:8765`。需要导出时安装上表的 Python 渲染依赖和 Chromium。macOS 安装 Xcode Command Line Tools 后可用 `python3 install-macos.py` 生成启动和停止应用。

`COURSE_VAULT` 用于搜索参考材料，`COURSE_DATA_DIR` 保存课程档案和任务包，`COURSE_PPT_GUIDE` 可换成自备的课件制作指南。其余环境变量见上表。可手动交接任务，也可派给已设置好的 Codex 或 OpenCode。启用本机额度提示需指定日志目录。启动器使用安装时记录的非敏感设置。

AI 智能体协助实现了阶段流转、版本化生产任务包和导出校验，也可以作为任务包的执行端。
