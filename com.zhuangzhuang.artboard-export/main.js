const { app, core, action, constants } = require("photoshop");
const fs = require("uxp").storage.localFileSystem;

const GROUP_KIND = (constants && constants.LayerKind && constants.LayerKind.GROUP) || "group";
const TRIM_TRANSPARENT = (constants && constants.TrimType && constants.TrimType.TRANSPARENT) !== undefined
  ? constants.TrimType.TRANSPARENT
  : 0;
const AI_SUBJECT_TAG = "contains-synthetic-performer";
const CHECK_SVG = '<svg class="chk-tick" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2.2 6.2L4.8 8.8L9.8 3.2" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const $ = id => document.getElementById(id);

function loadFormat() {
  try {
    return localStorage.getItem("fmt") === "jpg" ? "jpg" : "png";
  } catch (e) {
    return "png";
  }
}

function setFormat(fmt) {
  curFmt = fmt === "jpg" ? "jpg" : "png";
  try { localStorage.setItem("fmt", curFmt); } catch (e) {}
  updateFormatUI();
}

let curFmt = loadFormat();
let tagAI = false;
let skipHiddenArtboards = true;
let plainMode = "canvas"; // "canvas" | "groups" | "selected"
let skipHiddenGroups = true;
let trimByMode = { groups: false, selected: true };

let folder = null;
let isExporting = false;
let pendingSession = null;
let recent = loadRecent();
let refreshTimer = null;

function isGroupLayer(layer) {
  return layer && (layer.kind === GROUP_KIND || layer.kind === "group");
}

function loadRecent() {
  try {
    const raw = localStorage.getItem("recent");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(r => r && typeof r.path === "string" && typeof r.token === "string").slice(0, 8);
  } catch (e) {
    return [];
  }
}

function showMsg(text, kind) {
  const el = $("msg");
  el.textContent = text || "";
  el.className = text ? (kind || "info") : "empty";
}

function setBusy(busy) {
  isExporting = busy;
  [
    "pick", "recent",
    "all", "sel", "exportPlain",
    "chkCancel", "chkConfirm", "chkAll", "chkNone"
  ].forEach(id => {
    const el = $(id);
    if (el) el.disabled = busy;
  });
  $("fmtSeg").classList.toggle("disabled", busy);
  $("modeSeg").classList.toggle("disabled", busy);
  $("tagRow").classList.toggle("disabled", busy);
  $("skipHiddenAbRow").classList.toggle("disabled", busy);
  $("optSkipHidden").classList.toggle("disabled", busy);
  $("optTrim").classList.toggle("disabled", busy);
}

function updateFormatUI() {
  $("fmtPng").classList.toggle("on", curFmt === "png");
  $("fmtJpg").classList.toggle("on", curFmt === "jpg");
}

function updateTagUI() {
  $("tagSwitch").classList.toggle("on", tagAI);
  $("skipHiddenAbSwitch").classList.toggle("on", skipHiddenArtboards);
}

function updateModeUI() {
  $("modeCanvas").classList.toggle("on", plainMode === "canvas");
  $("modeGroups").classList.toggle("on", plainMode === "groups");
  $("modeSelected").classList.toggle("on", plainMode === "selected");

  const showOpts = plainMode !== "canvas";
  $("modeOpts").classList.toggle("hidden", !showOpts);
  $("optSkipHidden").classList.toggle("hidden", plainMode !== "groups");
  $("optSkipHidden").classList.toggle("on", skipHiddenGroups);
  if (showOpts) {
    $("optTrim").classList.toggle("on", !!trimByMode[plainMode]);
  }
}

function refreshDocStatus() {
  let doc = null;
  try {
    doc = app.activeDocument;
  } catch (e) {
    doc = null;
  }

  const dot = $("docDot");
  const nameEl = $("docName");
  const badge = $("docBadge");

  if (!doc) {
    dot.className = "doc-dot";
    nameEl.textContent = "未打开文档";
    nameEl.classList.add("empty");
    badge.className = "doc-badge";
    badge.textContent = "—";
    $("modeSection").classList.add("hidden");
    $("skipHiddenAbRow").classList.add("hidden");
    $("tagRow").classList.add("last");
    $("artboardActions").classList.remove("hidden");
    $("plainActions").classList.add("hidden");
    $("all").textContent = "导出全部画板";
    return;
  }

  nameEl.textContent = doc.name;
  nameEl.classList.remove("empty");

  const artboards = doc.artboards ? Array.from(doc.artboards) : [];
  if (artboards.length > 0) {
    dot.className = "doc-dot ab";
    badge.className = "doc-badge ab";
    badge.textContent = artboards.length + " 画板";
    $("modeSection").classList.add("hidden");
    $("skipHiddenAbRow").classList.remove("hidden");
    $("tagRow").classList.remove("last");
    $("artboardActions").classList.remove("hidden");
    $("plainActions").classList.add("hidden");
    const abExportCount = skipHiddenArtboards
      ? artboards.filter(a => a.visible !== false).length
      : artboards.length;
    $("all").textContent = "导出全部画板 (" + abExportCount + ")";
    return;
  }

  dot.className = "doc-dot plain";
  badge.className = "doc-badge plain";
  badge.textContent = "无画板";
  $("modeSection").classList.remove("hidden");
  $("skipHiddenAbRow").classList.add("hidden");
  $("tagRow").classList.add("last");
  $("artboardActions").classList.add("hidden");
  $("plainActions").classList.remove("hidden");
  updateModeUI();

  const btn = $("exportPlain");
  if (plainMode === "canvas") {
    btn.textContent = "导出整张画布";
  } else if (plainMode === "groups") {
    const groups = Array.from(doc.layers).filter(l => isGroupLayer(l) && (!skipHiddenGroups || l.visible));
    btn.textContent = groups.length ? "导出顶层组 (" + groups.length + ")" : "导出顶层组";
  } else {
    const active = doc.activeLayers ? Array.from(doc.activeLayers) : [];
    btn.textContent = active.length ? "导出选中项 (" + active.length + ")" : "导出选中项";
  }
}

function scheduleRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    if (!isExporting && !pendingSession) refreshDocStatus();
  }, 150);
}

// Event handlers
$("fmtPng").onclick = () => { if (!isExporting) setFormat("png"); };
$("fmtJpg").onclick = () => { if (!isExporting) setFormat("jpg"); };

$("tagRow").onclick = () => {
  if (isExporting) return;
  tagAI = !tagAI;
  updateTagUI();
};
$("skipHiddenAbRow").onclick = () => {
  if (isExporting) return;
  skipHiddenArtboards = !skipHiddenArtboards;
  updateTagUI();
  refreshDocStatus();
};

function setPlainMode(mode) {
  if (isExporting) return;
  plainMode = mode;
  updateModeUI();
  refreshDocStatus();
}
$("modeCanvas").onclick = () => setPlainMode("canvas");
$("modeGroups").onclick = () => setPlainMode("groups");
$("modeSelected").onclick = () => setPlainMode("selected");

$("optSkipHidden").onclick = () => {
  if (isExporting) return;
  skipHiddenGroups = !skipHiddenGroups;
  updateModeUI();
  refreshDocStatus();
};
$("optTrim").onclick = () => {
  if (isExporting || plainMode === "canvas") return;
  trimByMode[plainMode] = !trimByMode[plainMode];
  updateModeUI();
};

function formatRecentLabel(fullPath) {
  const parts = fullPath.split(/[\\/]+/).filter(Boolean);
  if (parts.length <= 2) return fullPath;
  return "…/" + parts.slice(-2).join("/");
}

function refreshRecent() {
  const sel = $("recent");
  sel.innerHTML = '<option value="">最近使用…</option>';
  recent.forEach((p, i) => {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = formatRecentLabel(p.path);
    sel.appendChild(o);
  });
}

async function entryExists(entry) {
  if (!entry || typeof entry.getMetadata !== "function") return false;
  try {
    await entry.getMetadata();
    return true;
  } catch (e) {
    return false;
  }
}

function clearFolderUI() {
  folder = null;
  const pathEl = $("path");
  pathEl.textContent = "未选择文件夹";
  pathEl.title = "";
  pathEl.classList.add("empty");
}

async function setFolder(entry) {
  folder = entry;
  const pathEl = $("path");
  pathEl.textContent = entry.nativePath;
  pathEl.title = entry.nativePath;
  pathEl.classList.remove("empty");
  try {
    const token = await fs.createPersistentToken(entry);
    recent = recent.filter(r => r.path !== entry.nativePath);
    recent.unshift({ path: entry.nativePath, token });
    recent = recent.slice(0, 8);
    localStorage.setItem("recent", JSON.stringify(recent));
    refreshRecent();
  } catch (e) {
    showMsg("已选择文件夹，但无法保存到最近列表", "info");
  }
}

$("pick").onclick = async () => {
  if (isExporting) return;
  try {
    const f = await fs.getFolder();
    if (f) await setFolder(f);
  } catch (e) {
    showMsg("选择文件夹失败：" + e.message, "err");
  }
};

$("recent").onchange = async e => {
  const idx = e.target.value;
  if (idx === "") return;
  if (isExporting) {
    e.target.value = "";
    return;
  }
  const item = recent[Number(idx)];
  e.target.value = "";
  if (!item) return;
  try {
    const entry = await fs.getEntryForPersistentToken(item.token);
    if (!(await entryExists(entry))) {
      showMsg("这个文件夹已不存在或已被删除，请重新选择", "err");
      return;
    }
    await setFolder(entry);
    showMsg("");
  } catch (err) {
    showMsg("这个文件夹打不开了，请重新选择", "err");
  }
};

// Recursively find index path from top-level layers to a target layer ID
function findLayerPath(layers, targetId) {
  const list = Array.from(layers);
  for (let i = 0; i < list.length; i++) {
    const l = list[i];
    if (l.id === targetId) return [i];
    if (isGroupLayer(l) && l.layers) {
      const sub = findLayerPath(l.layers, targetId);
      if (sub) return [i].concat(sub);
    }
  }
  return null;
}

// Hide all siblings along the index path while keeping the path & target visible
function isolateLayerByPath(rootLayers, path) {
  let currentLayers = Array.from(rootLayers);
  for (let depth = 0; depth < path.length; depth++) {
    const keepIdx = path[depth];
    if (keepIdx < 0 || keepIdx >= currentLayers.length) {
      throw new Error("复制文档图层结构异常");
    }
    for (let i = currentLayers.length - 1; i >= 0; i--) {
      const show = (i === keepIdx);
      if (currentLayers[i].visible !== show) currentLayers[i].visible = show;
    }
    if (depth < path.length - 1) {
      const next = currentLayers[keepIdx];
      if (!next || !next.layers) throw new Error("无法访问目标图层所属组");
      currentLayers = Array.from(next.layers);
    }
  }
}

function collectArtboardExport(doc, onlySelected) {
  const artboards = doc.artboards ? Array.from(doc.artboards) : [];
  if (!artboards.length) {
    return { error: "当前文档没有画板" };
  }
  if (!onlySelected) {
    const list = skipHiddenArtboards ? artboards.filter(a => a.visible !== false) : artboards;
    if (!list.length) {
      return { error: "画板全部处于隐藏状态，可关闭「跳过隐藏画板」后再试" };
    }
    return { mode: "artboard", trim: false, targets: list.map(a => ({ id: a.id, name: a.name })) };
  }
  const abIds = new Set(artboards.map(a => a.id));
  const selectedIds = new Set();
  const active = doc.activeLayers ? Array.from(doc.activeLayers) : [];
  for (let l of active) {
    while (l && typeof l.id === "number" && !abIds.has(l.id)) {
      l = l.parent;
    }
    if (l && abIds.has(l.id)) selectedIds.add(l.id);
  }
  const targets = artboards.filter(a => selectedIds.has(a.id)).map(a => ({ id: a.id, name: a.name }));
  if (!targets.length) {
    return { error: "未选中画板，请先在图层面板选中画板或其内部图层" };
  }
  return { mode: "artboard", trim: false, targets };
}

function collectPlainExport(doc) {
  if (plainMode === "canvas") {
    const docBase = doc.name.replace(/\.[^.]+$/, "") || "未命名";
    return { mode: "canvas", trim: false, targets: [{ id: -1, name: docBase }] };
  }

  if (plainMode === "groups") {
    const allGroups = Array.from(doc.layers).filter(isGroupLayer);
    if (!allGroups.length) {
      return { error: "当前文档没有顶层图层组，可切换到「整张画布」导出" };
    }
    const groups = skipHiddenGroups ? allGroups.filter(g => g.visible) : allGroups;
    if (!groups.length) {
      return { error: "顶层图层组全部处于隐藏状态，可取消「跳过隐藏组」后再试" };
    }
    return {
      mode: "layer",
      trim: !!trimByMode.groups,
      targets: groups.map(g => ({ id: g.id, name: g.name }))
    };
  }

  // plainMode === "selected"
  const active = doc.activeLayers ? Array.from(doc.activeLayers) : [];
  if (!active.length) {
    return { error: "未选中图层，请先在图层面板选中要导出的图层或组" };
  }
  return {
    mode: "layer",
    trim: !!trimByMode.selected,
    targets: active.map(l => ({ id: l.id, name: l.name }))
  };
}

function targetKey(t) {
  return t.id + "|" + t.name;
}

function closeChecklist() {
  pendingSession = null;
  $("chkList").innerHTML = "";
  $("checklistView").classList.add("hidden");
  $("mainView").classList.remove("hidden");
  refreshDocStatus();
}

function updateChecklistStatus() {
  if (!pendingSession) return;
  const total = pendingSession.targets.length;
  const checked = pendingSession.checkedIndices.size;
  $("chkBadge").textContent = "已选 " + checked + " / " + total;
  $("chkHint").textContent = "将导出 " + total + " 张，其中 " + checked + " 张写入 AI 人物标记";
  $("chkConfirm").textContent = "确认导出 " + total + " 张";
}

function openChecklist(doc, plan) {
  pendingSession = {
    docId: doc.id,
    plan,
    targets: plan.targets,
    checkedIndices: new Set()
  };

  $("chkDoc").textContent = doc.name;
  const listEl = $("chkList");
  listEl.innerHTML = "";

  plan.targets.forEach((t, i) => {
    const row = document.createElement("div");
    row.className = "chk-item";

    const box = document.createElement("div");
    box.className = "chk-box";
    box.innerHTML = CHECK_SVG;

    const name = document.createElement("div");
    name.className = "chk-name";
    name.textContent = t.name;

    const tag = document.createElement("div");
    tag.className = "chk-tag";
    tag.textContent = "AI";

    row.appendChild(box);
    row.appendChild(name);
    row.appendChild(tag);

    row.onclick = () => {
      if (!pendingSession || isExporting) return;
      if (pendingSession.checkedIndices.has(i)) {
        pendingSession.checkedIndices.delete(i);
        row.classList.remove("on");
      } else {
        pendingSession.checkedIndices.add(i);
        row.classList.add("on");
      }
      updateChecklistStatus();
    };

    listEl.appendChild(row);
  });

  updateChecklistStatus();
  $("mainView").classList.add("hidden");
  $("checklistView").classList.remove("hidden");
}

function setAllChecklist(checked) {
  if (!pendingSession || isExporting) return;
  const rows = Array.from($("chkList").querySelectorAll(".chk-item"));
  pendingSession.checkedIndices.clear();
  rows.forEach((row, i) => {
    if (checked) pendingSession.checkedIndices.add(i);
    row.classList.toggle("on", checked);
  });
  updateChecklistStatus();
}

$("chkAll").onclick = () => setAllChecklist(true);
$("chkNone").onclick = () => setAllChecklist(false);
$("chkCancel").onclick = () => {
  if (isExporting) return;
  closeChecklist();
  showMsg("已取消导出", "info");
};

$("chkConfirm").onclick = async () => {
  if (!pendingSession || isExporting) return;
  const session = pendingSession;
  const doc = app.activeDocument;
  if (!doc || doc.id !== session.docId) {
    closeChecklist();
    showMsg("当前文档已切换或关闭，请重新点击导出", "err");
    return;
  }
  const tagKeys = new Set();
  session.checkedIndices.forEach(i => {
    tagKeys.add(targetKey(session.targets[i]));
  });
  closeChecklist();
  await runExport(doc, session.plan, tagKeys);
};

async function getArtboardRect(doc, abId) {
  const result = await action.batchPlay([{
    _obj: "get",
    _target: [
      { _property: "artboard" },
      { _ref: "layer", _id: abId },
      { _ref: "document", _id: doc.id }
    ],
    _options: { dialogOptions: "dontDisplay" }
  }], {});
  const rect = result && result[0] && result[0].artboard && result[0].artboard.artboardRect;
  if (!rect) throw new Error("无法读取画板边界");
  return rect;
}

function writeAITag(filePath) {
  const xmpMod = require("uxp").xmp;
  if (!xmpMod || !xmpMod.XMPFile || !xmpMod.XMPConst) {
    throw new Error("当前 Photoshop 版本不支持 UXP XMP 写入");
  }
  const { XMPConst, XMPFile, XMPMeta } = xmpMod;
  const xf = new XMPFile(filePath, XMPConst.FILE_UNKNOWN, XMPConst.OPEN_FOR_UPDATE);
  try {
    let xmp = xf.getXMP();
    if (!xmp) {
      if (!XMPMeta) throw new Error("文件缺少 XMP 元数据容器");
      xmp = new XMPMeta();
    }
    let exists = false;
    const count = xmp.countArrayItems(XMPConst.NS_DC, "subject");
    for (let i = 1; i <= count; i++) {
      const item = xmp.getArrayItem(XMPConst.NS_DC, "subject", i);
      if (item && item.value === AI_SUBJECT_TAG) {
        exists = true;
        break;
      }
    }
    if (!exists) {
      xmp.appendArrayItem(
        XMPConst.NS_DC,
        "subject",
        AI_SUBJECT_TAG,
        0,
        XMPConst.ARRAY_IS_UNORDERED
      );
    }
    if (!xf.canPutXMP(xmp)) throw new Error("无法写入 XMP 标记");
    xf.putXMP(xmp);
  } finally {
    xf.closeFile(XMPConst.CLOSE_UPDATE_SAFELY);
  }
}

function sanitizeFilename(name) {
  const cleaned = String(name || "")
    .replace(/[\\\/:*?"<>|]/g, "_")
    .trim()
    .replace(/[. ]+$/, "");
  return cleaned || "画板";
}

async function runExport(doc, plan, tagKeys) {
  if (!folder) {
    showMsg("请先选择导出文件夹", "err");
    return;
  }
  if (!(await entryExists(folder))) {
    clearFolderUI();
    showMsg("导出文件夹已不存在或已被删除，请重新选择", "err");
    return;
  }
  const fmt = curFmt;
  const topLayers = Array.from(doc.layers);
  const done = [];
  const failed = [];
  const used = new Set();
  const timing = { dup: 0, prep: 0, save: 0, xmp: 0 };

  setBusy(true);
  showMsg("开始导出 " + plan.targets.length + " 张…", "info");

  try {
    await core.executeAsModal(async () => {
      // Precompute layer paths and artboard rects once from source doc
      const plans = [];
      for (const item of plan.targets) {
        const p = { item, layerPath: null, abRect: null, error: null };
        try {
          if (plan.mode === "layer") {
            p.layerPath = findLayerPath(topLayers, item.id);
            if (!p.layerPath) throw new Error("未找到对应图层或图层组");
          } else if (plan.mode === "artboard") {
            const idx = topLayers.findIndex(l => l.id === item.id);
            if (idx === -1) throw new Error("未找到对应画板");
            p.layerPath = [idx];
            p.abRect = await getArtboardRect(doc, item.id);
          }
        } catch (ePlan) {
          p.error = ePlan.message;
        }
        plans.push(p);
      }

      for (let i = 0; i < plans.length; i++) {
        const p = plans[i];
        const item = p.item;
        if (p.error) {
          failed.push(item.name + "：" + p.error);
          continue;
        }
        let dup = null;
        let ownsDup = false;
        try {
          let work = doc;
          if (plan.mode !== "canvas") {
            const tDup = Date.now();
            dup = await doc.duplicate(sanitizeFilename(item.name), false);
            ownsDup = true;
            work = dup;
            timing.dup += Date.now() - tDup;
          }

          const tPrep = Date.now();
          if (plan.mode === "artboard") {
            isolateLayerByPath(work.layers, p.layerPath);
            // Collapse visible artboard into a flat pixel layer so pasteboard bounds never leak into crop/saveAs
            await work.mergeVisibleLayers();
            await work.crop({
              left: Math.round(p.abRect.left),
              top: Math.round(p.abRect.top),
              right: Math.round(p.abRect.right),
              bottom: Math.round(p.abRect.bottom)
            });
          } else if (plan.mode === "layer") {
            isolateLayerByPath(work.layers, p.layerPath);
            if (plan.trim) {
              await work.trim(TRIM_TRANSPARENT, true, true, true, true);
            }
          }
          timing.prep += Date.now() - tPrep;

          const base = sanitizeFilename(item.name);
          let safe = base;
          let n = 2;
          while (used.has((safe + "." + fmt).toLowerCase())) {
            safe = base + "-" + (n++);
          }
          const outName = safe + "." + fmt;
          used.add(outName.toLowerCase());

          const file = await folder.createFile(outName, { overwrite: true });
          showMsg("正在导出 " + (i + 1) + "/" + plans.length + "：" + outName + " …", "info");
          const tSave = Date.now();
          if (fmt === "png") {
            await work.saveAs.png(file, { compression: 6 }, true);
          } else {
            await work.saveAs.jpg(file, { quality: 12 }, true);
          }
          timing.save += Date.now() - tSave;

          if (!(await entryExists(file))) {
            throw new Error("文件未写入磁盘，请检查导出文件夹是否存在");
          }

          if (tagKeys && tagKeys.has(targetKey(item))) {
            const tXmp = Date.now();
            try {
              writeAITag(file.nativePath);
            } catch (eXmp) {
              timing.xmp += Date.now() - tXmp;
              failed.push(outName + "（图片已保存，但 AI 标记写入失败：" + eXmp.message + "）");
              continue;
            }
            timing.xmp += Date.now() - tXmp;
          }
          done.push(outName);
        } catch (e) {
          failed.push(item.name + "：" + e.message);
        } finally {
          if (dup && ownsDup) {
            try { await dup.closeWithoutSaving(); } catch (eClose) {}
          }
        }
      }
    }, { commandName: "导出画板" });
  } catch (e) {
    showMsg("导出中断：" + e.message, "err");
    return;
  } finally {
    setBusy(false);
    refreshDocStatus();
  }

  let msg = "导出完成 " + done.length + " 张" + (done.length ? "：\n" + done.join("\n") : "");
  const totalMs = timing.dup + timing.prep + timing.save + timing.xmp;
  msg += "\n耗时 " + (totalMs / 1000).toFixed(1) + "s（复制 " + (timing.dup / 1000).toFixed(1) + " / 裁切 " + (timing.prep / 1000).toFixed(1) + " / 保存 " + (timing.save / 1000).toFixed(1) + (timing.xmp ? " / XMP " + (timing.xmp / 1000).toFixed(1) : "") + "）";
  if (failed.length) {
    msg += "\n失败 " + failed.length + " 张：\n" + failed.join("\n");
    showMsg(msg, "err");
  } else {
    showMsg(msg, "ok");
  }
}

async function startExport(collector) {
  if (isExporting) return;
  if (!folder) {
    showMsg("请先选择导出文件夹", "err");
    return;
  }
  if (!(await entryExists(folder))) {
    clearFolderUI();
    showMsg("导出文件夹已不存在或已被删除，请重新选择", "err");
    return;
  }
  const doc = app.activeDocument;
  if (!doc) {
    showMsg("没有打开的文档", "err");
    refreshDocStatus();
    return;
  }
  const plan = collector(doc);
  if (plan.error) {
    showMsg(plan.error, "err");
    return;
  }
  if (tagAI) {
    openChecklist(doc, plan);
    return;
  }
  await runExport(doc, plan, null);
}

$("all").onclick = () => startExport(doc => collectArtboardExport(doc, false)).catch(e => showMsg("出错：" + e.message, "err"));
$("sel").onclick = () => startExport(doc => collectArtboardExport(doc, true)).catch(e => showMsg("出错：" + e.message, "err"));
$("exportPlain").onclick = () => startExport(doc => collectPlainExport(doc)).catch(e => showMsg("出错：" + e.message, "err"));

// Init
updateFormatUI();
updateTagUI();
updateModeUI();
refreshRecent();
refreshDocStatus();
if (recent.length) {
  fs.getEntryForPersistentToken(recent[0].token).then(async entry => {
    if (await entryExists(entry)) await setFolder(entry);
  }).catch(() => {});
}

// Keep doc status bar synced with Photoshop
try {
  action.addNotificationListener(
    ["open", "close", "select", "make", "delete", "duplicate", "show", "hide"],
    scheduleRefresh
  );
} catch (e) {}
window.addEventListener("focus", scheduleRefresh);
document.addEventListener("mouseenter", scheduleRefresh);
