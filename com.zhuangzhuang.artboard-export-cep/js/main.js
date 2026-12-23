(function () {
  var CHECK_SVG = '<svg class="chk-tick" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2.2 6.2L4.8 8.8L9.8 3.2" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function $(id) {
    return document.getElementById(id);
  }

  function loadFormat() {
    try {
      return localStorage.getItem("cep_artboard_fmt") === "jpg" ? "jpg" : "png";
    } catch (e) {
      return "png";
    }
  }

  function setFormat(fmt) {
    curFmt = fmt === "jpg" ? "jpg" : "png";
    try { localStorage.setItem("cep_artboard_fmt", curFmt); } catch (e) {}
    updateFormatUI();
  }

  var curFmt = loadFormat();
  var tagAI = false;
  var skipHiddenArtboards = true;
  var plainMode = "canvas"; // "canvas" | "groups" | "selected"
  var skipHiddenGroups = true;
  var trimByMode = { groups: false, selected: true };

  var folderPath = "";
  var isExporting = false;
  var pendingSession = null;
  var recent = loadRecent();
  var refreshTimer = null;

  function callHost(fnName, payload) {
    return new Promise(function (resolve, reject) {
      if (!window.__adobe_cep__ || typeof window.__adobe_cep__.evalScript !== "function") {
        reject(new Error("未检测到 Photoshop CEP 运行环境"));
        return;
      }
      var expr = payload === undefined
        ? fnName + "()"
        : fnName + "(" + JSON.stringify(JSON.stringify(payload)) + ")";
      window.__adobe_cep__.evalScript(expr, function (raw) {
        if (raw === "EvalScript error.") {
          reject(new Error("脚本执行失败（" + fnName + "）"));
          return;
        }
        try {
          resolve(JSON.parse(raw));
        } catch (e) {
          reject(new Error("返回数据异常：" + String(raw).slice(0, 120)));
        }
      });
    });
  }

  function loadRecent() {
    try {
      var raw = localStorage.getItem("cep_artboard_recent");
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (p) { return typeof p === "string" && p.length > 0; }).slice(0, 8);
    } catch (e) {
      return [];
    }
  }

  function saveRecent() {
    try {
      localStorage.setItem("cep_artboard_recent", JSON.stringify(recent));
    } catch (e) {}
  }

  function showMsg(text, kind) {
    var el = $("msg");
    el.textContent = text || "";
    el.className = text ? (kind || "info") : "empty";
  }

  function setBusy(busy) {
    isExporting = busy;
    ["pick", "recent", "refreshBtn", "all", "sel", "exportPlain", "chkCancel", "chkConfirm", "chkAll", "chkNone"].forEach(function (id) {
      var el = $(id);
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

    var showOpts = plainMode !== "canvas";
    $("modeOpts").classList.toggle("hidden", !showOpts);
    $("optSkipHidden").classList.toggle("hidden", plainMode !== "groups");
    $("optSkipHidden").classList.toggle("on", skipHiddenGroups);
    if (showOpts) {
      $("optTrim").classList.toggle("on", !!trimByMode[plainMode]);
    }
  }

  function formatRecentLabel(fullPath) {
    var parts = fullPath.split(/[\\/]+/).filter(Boolean);
    if (parts.length <= 2) return fullPath;
    return "…/" + parts.slice(-2).join("/");
  }

  function refreshRecent() {
    var sel = $("recent");
    sel.innerHTML = '<option value="">最近使用…</option>';
    recent.forEach(function (p, i) {
      var o = document.createElement("option");
      o.value = String(i);
      o.textContent = formatRecentLabel(p);
      sel.appendChild(o);
    });
  }

  function clearFolderUI() {
    folderPath = "";
    var pathEl = $("path");
    pathEl.textContent = "未选择文件夹";
    pathEl.title = "";
    pathEl.classList.add("empty");
  }

  function setFolderPath(p) {
    folderPath = p;
    var pathEl = $("path");
    pathEl.textContent = p;
    pathEl.title = p;
    pathEl.classList.remove("empty");
    recent = recent.filter(function (r) { return r !== p; });
    recent.unshift(p);
    recent = recent.slice(0, 8);
    saveRecent();
    refreshRecent();
  }

  function applyDocStatus(info) {
    var dot = $("docDot");
    var nameEl = $("docName");
    var badge = $("docBadge");

    if (!info || !info.hasDoc) {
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

    nameEl.textContent = info.docName;
    nameEl.classList.remove("empty");

    if (info.artboardCount > 0) {
      dot.className = "doc-dot ab";
      badge.className = "doc-badge ab";
      badge.textContent = info.artboardCount + " 画板";
      $("modeSection").classList.add("hidden");
      $("skipHiddenAbRow").classList.remove("hidden");
      $("tagRow").classList.remove("last");
      $("artboardActions").classList.remove("hidden");
      $("plainActions").classList.add("hidden");
      var abExportCount = skipHiddenArtboards && info.visibleArtboardCount !== undefined
        ? info.visibleArtboardCount
        : info.artboardCount;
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

    var btn = $("exportPlain");
    if (plainMode === "canvas") {
      btn.textContent = "导出整张画布";
    } else if (plainMode === "groups") {
      var cnt = skipHiddenGroups ? info.visibleGroupCount : info.groupCount;
      btn.textContent = cnt > 0 ? "导出顶层组 (" + cnt + ")" : "导出顶层组";
    } else {
      btn.textContent = info.selectedCount > 0 ? "导出选中项 (" + info.selectedCount + ")" : "导出选中项";
    }
  }

  function refreshDocStatus() {
    if (isExporting || pendingSession) return;
    callHost("ABX_getDocStatus").then(function (res) {
      if (res && res.ok) applyDocStatus(res);
    }).catch(function () {});
  }

  function scheduleRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      refreshTimer = null;
      refreshDocStatus();
    }, 180);
  }

  // Controls
  $("refreshBtn").onclick = function () {
    if (!isExporting && !pendingSession) refreshDocStatus();
  };

  $("fmtPng").onclick = function () { if (!isExporting) setFormat("png"); };
  $("fmtJpg").onclick = function () { if (!isExporting) setFormat("jpg"); };

  $("tagRow").onclick = function () {
    if (isExporting) return;
    tagAI = !tagAI;
    updateTagUI();
  };
  $("skipHiddenAbRow").onclick = function () {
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
  $("modeCanvas").onclick = function () { setPlainMode("canvas"); };
  $("modeGroups").onclick = function () { setPlainMode("groups"); };
  $("modeSelected").onclick = function () { setPlainMode("selected"); };

  $("optSkipHidden").onclick = function () {
    if (isExporting) return;
    skipHiddenGroups = !skipHiddenGroups;
    updateModeUI();
    refreshDocStatus();
  };
  $("optTrim").onclick = function () {
    if (isExporting || plainMode === "canvas") return;
    trimByMode[plainMode] = !trimByMode[plainMode];
    updateModeUI();
  };

  $("pick").onclick = function () {
    if (isExporting) return;
    callHost("ABX_pickFolder").then(function (res) {
      if (res && res.ok && res.path) {
        setFolderPath(res.path);
        showMsg("");
      }
    }).catch(function (e) {
      showMsg("选择文件夹失败：" + e.message, "err");
    });
  };

  $("recent").onchange = function (e) {
    var idx = e.target.value;
    if (idx === "") return;
    if (isExporting) {
      e.target.value = "";
      return;
    }
    var target = recent[Number(idx)];
    e.target.value = "";
    if (!target) return;
    callHost("ABX_checkFolder", { path: target }).then(function (res) {
      if (res && res.ok && res.exists) {
        setFolderPath(res.path || target);
        showMsg("");
      } else {
        showMsg("这个文件夹打不开了，请重新选择", "err");
      }
    }).catch(function (err) {
      showMsg("检查文件夹失败：" + err.message, "err");
    });
  };

  // Checklist view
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
    var total = pendingSession.targets.length;
    var checked = pendingSession.checkedIndices.size;
    $("chkBadge").textContent = "已选 " + checked + " / " + total;
    $("chkHint").textContent = "将导出 " + total + " 张，其中 " + checked + " 张写入 AI 人物标记";
    $("chkConfirm").textContent = "确认导出 " + total + " 张";
  }

  function openChecklist(plan) {
    pendingSession = {
      docId: plan.docId,
      plan: plan,
      targets: plan.targets,
      checkedIndices: new Set()
    };

    $("chkDoc").textContent = plan.docName;
    var listEl = $("chkList");
    listEl.innerHTML = "";

    plan.targets.forEach(function (t, i) {
      var row = document.createElement("div");
      row.className = "chk-item";

      var box = document.createElement("div");
      box.className = "chk-box";
      box.innerHTML = CHECK_SVG;

      var name = document.createElement("div");
      name.className = "chk-name";
      name.textContent = t.name;

      var tag = document.createElement("div");
      tag.className = "chk-tag";
      tag.textContent = "AI";

      row.appendChild(box);
      row.appendChild(name);
      row.appendChild(tag);

      row.onclick = function () {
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
    var rows = Array.prototype.slice.call($("chkList").querySelectorAll(".chk-item"));
    pendingSession.checkedIndices.clear();
    rows.forEach(function (row, i) {
      if (checked) pendingSession.checkedIndices.add(i);
      row.classList.toggle("on", checked);
    });
    updateChecklistStatus();
  }

  $("chkAll").onclick = function () { setAllChecklist(true); };
  $("chkNone").onclick = function () { setAllChecklist(false); };
  $("chkCancel").onclick = function () {
    if (isExporting) return;
    closeChecklist();
    showMsg("已取消导出", "info");
  };

  $("chkConfirm").onclick = function () {
    if (!pendingSession || isExporting) return;
    var session = pendingSession;
    var tagKeys = [];
    session.checkedIndices.forEach(function (i) {
      tagKeys.push(targetKey(session.targets[i]));
    });
    closeChecklist();
    runExport(session.plan, tagKeys);
  };

  function runExport(plan, tagKeys) {
    if (!folderPath) {
      showMsg("请先选择导出文件夹", "err");
      return;
    }
    var targets = plan.targets || [];
    var total = targets.length;
    var done = [];
    var failed = [];

    setBusy(true);
    showMsg("正在准备导出 " + total + " 张…", "info");

    callHost("ABX_beginExport", {
      docId: plan.docId,
      folder: folderPath,
      fmt: curFmt,
      mode: plan.mode,
      trim: !!plan.trim,
      targets: targets,
      tagKeys: tagKeys || []
    }).then(function (beginRes) {
      if (!beginRes || !beginRes.ok) {
        if (beginRes && beginRes.missingFolder) clearFolderUI();
        throw new Error((beginRes && beginRes.error) ? beginRes.error : "导出初始化失败");
      }

      var index = 0;
      function next() {
        if (index >= total) return Promise.resolve();
        var item = targets[index];
        showMsg("正在导出 " + (index + 1) + "/" + total + "：" + item.name + " …", "info");
        var cur = index;
        index++;
        return callHost("ABX_exportNext", { index: cur }).then(function (res) {
          if (!res || !res.ok) {
            if (res && res.missingFolder) clearFolderUI();
            failed.push((res && res.error) ? res.error : (item.name + "：导出失败"));
            return;
          }
          if (res.status === "done") done.push(res.name);
          else failed.push(res.error || (item.name + "：导出失败"));
          return next();
        });
      }

      return next().then(function () {
        return callHost("ABX_endExport").catch(function () { return null; });
      }).then(function (endRes) {
        var msg = "导出完成 " + done.length + " 张" + (done.length ? "：\n" + done.join("\n") : "");
        if (endRes && endRes.timing) {
          var t = endRes.timing;
          var totalMs = (t.dup || 0) + (t.prep || 0) + (t.save || 0) + (t.xmp || 0);
          msg += "\n耗时 " + (totalMs / 1000).toFixed(1) + "s（复制 " + ((t.dup || 0) / 1000).toFixed(1) + " / 裁切 " + ((t.prep || 0) / 1000).toFixed(1) + " / 保存 " + ((t.save || 0) / 1000).toFixed(1) + (t.xmp ? " / XMP " + (t.xmp / 1000).toFixed(1) : "") + "）";
        }
        if (failed.length) {
          msg += "\n失败 " + failed.length + " 张：\n" + failed.join("\n");
          showMsg(msg, "err");
        } else {
          showMsg(msg, "ok");
        }
      });
    }).catch(function (e) {
      showMsg("导出出错：" + e.message, "err");
      return callHost("ABX_endExport").catch(function () {});
    }).then(function () {
      setBusy(false);
      refreshDocStatus();
    });
  }

  function startExport(request) {
    if (isExporting) return;
    if (!folderPath) {
      showMsg("请先选择导出文件夹", "err");
      return;
    }
    callHost("ABX_checkFolder", { path: folderPath }).then(function (fRes) {
      if (!fRes || !fRes.ok || !fRes.exists) {
        clearFolderUI();
        showMsg("导出文件夹已不存在或已被删除，请重新选择", "err");
        return;
      }
      return callHost("ABX_collectTargets", request).then(function (res) {
        if (!res || !res.ok) {
          showMsg((res && res.error) ? res.error : "读取文档失败", "err");
          refreshDocStatus();
          return;
        }
        if (tagAI) {
          openChecklist(res);
          return;
        }
        runExport(res, []);
      });
    }).catch(function (e) {
      showMsg("出错：" + e.message, "err");
    });
  }

  $("all").onclick = function () {
    startExport({ kind: "artboard", onlySelected: false, skipHidden: skipHiddenArtboards });
  };
  $("sel").onclick = function () {
    startExport({ kind: "artboard", onlySelected: true });
  };
  $("exportPlain").onclick = function () {
    startExport({
      kind: plainMode,
      skipHidden: skipHiddenGroups,
      trim: plainMode === "canvas" ? false : !!trimByMode[plainMode]
    });
  };

  // Init
  updateFormatUI();
  updateTagUI();
  updateModeUI();
  refreshRecent();

  if (recent.length) {
    callHost("ABX_checkFolder", { path: recent[0] }).then(function (res) {
      if (res && res.ok && res.exists) setFolderPath(res.path || recent[0]);
    }).catch(function () {});
  }

  refreshDocStatus();

  // Keep doc status synced cleanly without aggressive polling
  window.addEventListener("focus", scheduleRefresh);
  document.addEventListener("mouseenter", scheduleRefresh);
  try {
    if (window.__adobe_cep__ && window.__adobe_cep__.addEventListener) {
      window.__adobe_cep__.addEventListener("documentAfterActivate", scheduleRefresh);
      window.__adobe_cep__.addEventListener("com.adobe.csxs.events.WindowVisibilityChanged", scheduleRefresh);
    }
  } catch (e) {}
})();
