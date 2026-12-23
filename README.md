# 画板导出（Photoshop UXP 面板插件）

一键导出 Photoshop 画板为 PNG/JPG，不用再走「文件→导出→导出为」。

## 功能
- 导出全部画板，或只导出选中的画板（选中画板内图层也可）
- 选择导出文件夹，记住最近使用的 8 个
- PNG（无损）/ JPG（最高品质）切换，记住上次格式
- 按画板名命名，同名自动加后缀
- 无画板文档三种导出模式：整张画布 / 顶层图层组逐组导出 / 选中图层或组
- AI 人物标记：勾选清单逐张勾选，自动写入亚马逊要求的 `contains-synthetic-performer` 关键词（XMP dc:subject）

## 安装（无需 Creative Cloud）
1. 下载 zip 并解压
2. 把 `com.zhuangzhuang.artboard-export` 文件夹放到：
   - Windows：`C:\Users\你的用户名\AppData\Roaming\Adobe\UXP\Plugins\External\`（即 `%AppData%\Adobe\UXP\Plugins\External\`，PS 25.2 实测可用；若重启后插件没出现，改放系统目录 `C:\Program Files\Common Files\Adobe\UXP\Plugins\External\`，需管理员权限，两个位置只放一份）
   - macOS：`~/Library/Application Support/Adobe/UXP/Plugins/External/`
3. 重启 Photoshop，「增效工具 → 画板导出」

要求 Photoshop 2022（23.0）以上。

### Photoshop 2020 及更早（CEP 版）
仓库里的 `com.zhuangzhuang.artboard-export-cep/` 是 CEP 版，兼容 Photoshop 2018–最新版，可与 UXP 版共存：
1. 下载 Release 里的 CEP 版 zip 并解压
2. 把 `com.zhuangzhuang.artboard-export-cep` 文件夹放到 `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\`（或用户目录 `AppData\Roaming\Adobe\CEP\extensions\`）
3. 双击运行文件夹里的 `一键开启调试模式.reg`（每台电脑只需一次）
4. 重启 Photoshop，「窗口 → 扩展功能（旧版）→ 画板导出」

---

# Artboard Export (Photoshop UXP Panel)

One-click export of Photoshop artboards to PNG/JPG. No more File → Export → Export As.

## Features
- Export all artboards, or only selected ones (selecting a layer inside an artboard works too)
- Pick an export folder, remembers your 8 most recent folders
- PNG (lossless) / JPG (max quality) toggle, remembers last format
- Files named after artboards, duplicates auto-suffixed
- No-artboard documents: whole canvas / top-level groups / selected layer or group
- AI performer tagging: per-image checklist writes Amazon's `contains-synthetic-performer` keyword (XMP dc:subject)

## Install (no Creative Cloud needed)
1. Download the zip from Releases and unzip
2. Put the `com.zhuangzhuang.artboard-export` folder in:
   - Windows: `C:\Users\<username>\AppData\Roaming\Adobe\UXP\Plugins\External\` (i.e. `%AppData%\Adobe\UXP\Plugins\External\`, tested on PS 25.2; if the plugin does not appear after restart, use the system folder `C:\Program Files\Common Files\Adobe\UXP\Plugins\External\` instead, admin required, keep only one copy)
   - macOS: `~/Library/Application Support/Adobe/UXP/Plugins/External/`
3. Restart Photoshop, open Plugins → 画板导出 (Artboard Export)

Requires Photoshop 2022 (23.0) or later.

### Photoshop 2020 and earlier (CEP version)
`com.zhuangzhuang.artboard-export-cep/` in this repo is a CEP version for Photoshop 2018 to latest, can coexist with the UXP version: unzip the CEP zip from Releases into the CEP extensions folder, run the included .reg once, restart Photoshop, open Window → Extensions (Legacy) → 画板导出.
