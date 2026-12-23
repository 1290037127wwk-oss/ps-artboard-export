let curFmt = "png";
const { app, core, action } = require("photoshop");
const fs = require("uxp").storage.localFileSystem;
let folder = null, recent = JSON.parse(localStorage.getItem("recent") || "[]");
const $ = id => document.getElementById(id);
function showMsg(t) { $("msg").textContent = t; }
$("fmtPng").onclick = () => { curFmt = "png"; $("fmtPng").classList.add("on"); $("fmtJpg").classList.remove("on"); };
$("fmtJpg").onclick = () => { curFmt = "jpg"; $("fmtJpg").classList.add("on"); $("fmtPng").classList.remove("on"); };
function refreshRecent() {
  const sel = $("recent");
  sel.innerHTML = '<option value="">最近使用的文件夹…</option>';
  recent.forEach((p, i) => { const o = document.createElement("option"); o.value = i; o.textContent = p.path; sel.appendChild(o); });
}
async function setFolder(entry) {
  folder = entry;
  $("path").textContent = entry.nativePath;
  const token = await fs.createPersistentToken(entry);
  recent = recent.filter(r => r.path !== entry.nativePath);
  recent.unshift({ path: entry.nativePath, token });
  recent = recent.slice(0, 8);
  localStorage.setItem("recent", JSON.stringify(recent));
  refreshRecent();
}
$("pick").onclick = async () => {
  const f = await fs.getFolder();
  if (f) await setFolder(f);
};
$("recent").onchange = async e => {
  if (e.target.value === "") return;
  try { await setFolder(await fs.getEntryForPersistentToken(recent[+e.target.value].token)); }
  catch (err) { showMsg("这个文件夹打不开了，重新选一个"); }
};
refreshRecent();
if (recent.length) fs.getEntryForPersistentToken(recent[0].token).then(setFolder).catch(() => {});

async function getArtboardRect(doc, ab) {
  const result = await action.batchPlay([{
    _obj: "get",
    _target: [
      { _property: "artboard" },
      { _ref: "layer", _id: ab.id },
      { _ref: "document", _id: doc.id }
    ],
    _options: { dialogOptions: "dontDisplay" }
  }], {});
  return result[0].artboard.artboardRect;
}

async function exportArtboards(onlySelected) {
  if (!folder) { showMsg("先选导出文件夹"); return; }
  const doc = app.activeDocument;
  if (!doc) { showMsg("没有打开的文档"); return; }
  const fmt = curFmt;
  const artboards = doc.artboards ? Array.from(doc.artboards) : [];
  if (!artboards.length) { showMsg("这个文档没有画板"); return; }
  let targets = artboards;
  if (onlySelected) {
    const ids = new Set();
    for (let l of doc.activeLayers) {
      while (l && !artboards.some(a => a.id === l.id)) l = l.parent;
      if (l) ids.add(l.id);
    }
    targets = artboards.filter(a => ids.has(a.id));
    if (!targets.length) { showMsg("没选中画板，先在图层面板点一个画板（或画板里的图层）"); return; }
  }
  const topLayers = Array.from(doc.layers);
  showMsg("开始导出 " + targets.length + " 张…");
  let done = [], failed = [], used = new Set();
  await core.executeAsModal(async () => {
    for (const ab of targets) {
      let dup = null;
      try {
        const r = await getArtboardRect(doc, ab);
        const keepIndex = topLayers.findIndex(l => l.id === ab.id);
        dup = await doc.duplicate(ab.name, false);
        const dupLayers = Array.from(dup.layers);
        for (let i = dupLayers.length - 1; i >= 0; i--) {
          dupLayers[i].visible = (i === keepIndex);
        }
        await dup.mergeVisibleLayers();
        await dup.crop({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        let safe = ab.name.replace(/[\\\/:*?"<>|]/g, "_").trim() || "画板";
        let base = safe, n = 2;
        while (used.has(safe + "." + fmt)) safe = base + "-" + (n++);
        used.add(safe + "." + fmt);
        const file = await folder.createFile(safe + "." + fmt, { overwrite: true });
        showMsg("正在导出 " + safe + "." + fmt + " …");
        if (fmt === "png") await dup.saveAs.png(file, { compression: 6 }, true);
        else await dup.saveAs.jpg(file, { quality: 12 }, true);
        done.push(safe + "." + fmt);
      } catch (e) {
        failed.push(ab.name + "：" + e.message);
      } finally {
        if (dup) { try { await dup.closeWithoutSaving(); } catch (e) {} }
      }
    }
  }, { commandName: "导出画板" });
  let msg = "导出完成 " + done.length + " 张" + (done.length ? "：\n" + done.join("\n") : "");
  if (failed.length) msg += "\n失败 " + failed.length + " 张：\n" + failed.join("\n");
  showMsg(msg);
}
$("sel").onclick = () => exportArtboards(true).catch(e => showMsg("出错：" + e.message));
$("all").onclick = () => exportArtboards(false).catch(e => showMsg("出错：" + e.message));
