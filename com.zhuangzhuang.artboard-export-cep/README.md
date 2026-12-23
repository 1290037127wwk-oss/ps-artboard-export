# 画板导出（Photoshop 2020 CEP 兼容版）

兼容 **Photoshop 2018 – 最新版**（针对 **Photoshop 2020 / v21.x** 优化），采用 CEP 9（Chromium 内核）+ ExtendScript（ES3），文字与圆角更顺滑。

## 功能
- 实时文档状态栏（文件名、画板数量 / 无画板、手动刷新按钮）
- 有画板：导出全部画板 / 只导出选中画板，按画板整数像素边界精确裁切
- 无画板：支持 3 种模式
  - 整张画布（默认，保留可见状态与原尺寸）
  - 顶层组（支持跳过隐藏组、裁掉透明边缘）
  - 选中项（支持多选及嵌套子图层、裁掉透明边缘）
- PNG（无损）/ JPG（最高品质 12，自动兼容 16 位文档）
- AI 人物标记（独立勾选视图 + `AdobeXMPScript` 写入 `contains-synthetic-performer`，每次独立会话不残留记录）
- 记忆最近 8 个导出目录

## Windows 安装步骤（Photoshop 2020）
1. **开启未签名扩展调试模式**（仅需一次，打开命令提示符运行）：
   ```bat
   reg add "HKCU\Software\Adobe\CSXS.9" /v PlayerDebugMode /t REG_SZ /d 1 /f
   ```
   *(若同时使用其他版本 PS，可把 `CSXS.9` 改为对应版本号，如 2021=`10`、2022=`11`、2023+=`11/12`)*
2. 把 `com.zhuangzhuang.artboard-export-cep` 文件夹复制到：
   ```
   %AppData%\Adobe\CEP\extensions\
   ```
3. 重启 Photoshop 2020，菜单栏打开：**窗口 → 扩展功能 → 画板导出**
