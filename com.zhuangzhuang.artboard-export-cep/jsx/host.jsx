/* ExtendScript backend for Photoshop 2020+ (ES3 compatible) */

function ABX_s2t(s) {
  return stringIDToTypeID(s);
}

function ABX_escapeStr(str) {
  var s = String(str);
  var out = '"';
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    var code = s.charCodeAt(i);
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (code < 0x20) {
      var hex = code.toString(16);
      while (hex.length < 4) hex = "0" + hex;
      out += "\\u" + hex;
    } else {
      out += ch;
    }
  }
  return out + '"';
}

function ABX_toJSON(val) {
  if (val === null || val === undefined) return "null";
  var t = typeof val;
  if (t === "boolean") return val ? "true" : "false";
  if (t === "number") return isFinite(val) ? String(val) : "null";
  if (t === "string") return ABX_escapeStr(val);
  if (Object.prototype.toString.call(val) === "[object Array]") {
    var arr = [];
    for (var i = 0; i < val.length; i++) {
      arr.push(ABX_toJSON(val[i]));
    }
    return "[" + arr.join(",") + "]";
  }
  if (t === "object") {
    var parts = [];
    for (var k in val) {
      if (val.hasOwnProperty(k) && val[k] !== undefined && typeof val[k] !== "function") {
        parts.push(ABX_escapeStr(k) + ":" + ABX_toJSON(val[k]));
      }
    }
    return "{" + parts.join(",") + "}";
  }
  return "null";
}

function ABX_parseJSON(text) {
  var src = String(text);
  var i = 0;
  var len = src.length;

  function skipWS() {
    while (i < len) {
      var c = src.charAt(i);
      if (c === " " || c === "\t" || c === "\n" || c === "\r") i++;
      else break;
    }
  }

  function parseString() {
    i++; // opening quote
    var out = "";
    while (i < len) {
      var c = src.charAt(i++);
      if (c === '"') return out;
      if (c === "\\") {
        var esc = src.charAt(i++);
        if (esc === '"' || esc === "\\" || esc === "/") out += esc;
        else if (esc === "b") out += "\b";
        else if (esc === "f") out += "\f";
        else if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else if (esc === "u") {
          var hex = src.substr(i, 4);
          i += 4;
          out += String.fromCharCode(parseInt(hex, 16));
        }
      } else {
        out += c;
      }
    }
    throw new Error("Unterminated string");
  }

  function parseNumber() {
    var start = i;
    if (src.charAt(i) === "-") i++;
    while (i < len && src.charAt(i) >= "0" && src.charAt(i) <= "9") i++;
    if (i < len && src.charAt(i) === ".") {
      i++;
      while (i < len && src.charAt(i) >= "0" && src.charAt(i) <= "9") i++;
    }
    if (i < len && (src.charAt(i) === "e" || src.charAt(i) === "E")) {
      i++;
      if (i < len && (src.charAt(i) === "+" || src.charAt(i) === "-")) i++;
      while (i < len && src.charAt(i) >= "0" && src.charAt(i) <= "9") i++;
    }
    return Number(src.substring(start, i));
  }

  function parseValue() {
    skipWS();
    if (i >= len) throw new Error("Unexpected end of JSON");
    var c = src.charAt(i);
    if (c === '"') return parseString();
    if (c === "{") {
      i++;
      var obj = {};
      skipWS();
      if (src.charAt(i) === "}") { i++; return obj; }
      while (i < len) {
        skipWS();
        var key = parseString();
        skipWS();
        if (src.charAt(i++) !== ":") throw new Error("Expected ':'");
        obj[key] = parseValue();
        skipWS();
        var sep = src.charAt(i++);
        if (sep === "}") return obj;
        if (sep !== ",") throw new Error("Expected ',' or '}'");
      }
    }
    if (c === "[") {
      i++;
      var arr = [];
      skipWS();
      if (src.charAt(i) === "]") { i++; return arr; }
      while (i < len) {
        arr.push(parseValue());
        skipWS();
        var asep = src.charAt(i++);
        if (asep === "]") return arr;
        if (asep !== ",") throw new Error("Expected ',' or ']'");
      }
    }
    if (src.substr(i, 4) === "true") { i += 4; return true; }
    if (src.substr(i, 5) === "false") { i += 5; return false; }
    if (src.substr(i, 4) === "null") { i += 4; return null; }
    return parseNumber();
  }

  return parseValue();
}

function ABX_isArtboardLayer(layer) {
  if (!layer || layer.typename !== "LayerSet") return false;
  try {
    var ref = new ActionReference();
    ref.putIdentifier(ABX_s2t("layer"), layer.id);
    var desc = executeActionGet(ref);
    if (desc.hasKey(ABX_s2t("artboardEnabled")) && desc.getBoolean(ABX_s2t("artboardEnabled"))) {
      return true;
    }
  } catch (e) {}
  return false;
}

function ABX_getArtboardRect(layerId) {
  var ref = new ActionReference();
  ref.putIdentifier(ABX_s2t("layer"), layerId);
  var desc = executeActionGet(ref);
  if (!desc.hasKey(ABX_s2t("artboard"))) {
    throw new Error("无法读取画板信息");
  }
  var abDesc = desc.getObjectValue(ABX_s2t("artboard"));
  var rect = abDesc.getObjectValue(ABX_s2t("artboardRect"));
  var left = Math.round(rect.getDouble(ABX_s2t("left")));
  var top = Math.round(rect.getDouble(ABX_s2t("top")));
  var right = Math.round(rect.getDouble(ABX_s2t("right")));
  var bottom = Math.round(rect.getDouble(ABX_s2t("bottom")));
  if (right <= left || bottom <= top) {
    throw new Error("画板边界无效");
  }
  return { left: left, top: top, right: right, bottom: bottom };
}

function ABX_getSelectedLayerIds(doc) {
  var ids = [];
  var seen = {};
  function pushUnique(id) {
    var k = String(id);
    if (!seen[k]) {
      seen[k] = true;
      ids.push(id);
    }
  }

  try {
    var ref = new ActionReference();
    ref.putProperty(ABX_s2t("property"), ABX_s2t("targetLayersIDs"));
    ref.putEnumerated(ABX_s2t("document"), ABX_s2t("ordinal"), ABX_s2t("targetEnum"));
    var desc = executeActionGet(ref);
    if (desc.hasKey(ABX_s2t("targetLayersIDs"))) {
      var list = desc.getList(ABX_s2t("targetLayersIDs"));
      for (var i = 0; i < list.count; i++) {
        pushUnique(list.getReference(i).getIdentifier());
      }
      if (ids.length > 0) return ids;
    }
  } catch (e) {}

  try {
    var ref2 = new ActionReference();
    ref2.putProperty(ABX_s2t("property"), ABX_s2t("targetLayers"));
    ref2.putEnumerated(ABX_s2t("document"), ABX_s2t("ordinal"), ABX_s2t("targetEnum"));
    var desc2 = executeActionGet(ref2);
    if (desc2.hasKey(ABX_s2t("targetLayers"))) {
      var hasBg = 0;
      try {
        var bg = doc.backgroundLayer;
        if (bg) hasBg = 1;
      } catch (eBg) {
        hasBg = 0;
      }
      var list2 = desc2.getList(ABX_s2t("targetLayers"));
      for (var j = 0; j < list2.count; j++) {
        var idx = list2.getReference(j).getIndex() + (hasBg ? 0 : 1);
        var lref = new ActionReference();
        lref.putIndex(ABX_s2t("layer"), idx);
        var ldesc = executeActionGet(lref);
        if (ldesc.hasKey(ABX_s2t("layerID"))) {
          pushUnique(ldesc.getInteger(ABX_s2t("layerID")));
        }
      }
      if (ids.length > 0) return ids;
    }
  } catch (e2) {}

  try {
    if (doc.activeLayer) pushUnique(doc.activeLayer.id);
  } catch (e3) {}

  return ids;
}

function ABX_findLayerById(layers, id) {
  for (var i = 0; i < layers.length; i++) {
    var l = layers[i];
    if (l.id === id) return l;
    if (l.typename === "LayerSet") {
      var sub = ABX_findLayerById(l.layers, id);
      if (sub) return sub;
    }
  }
  return null;
}

function ABX_findLayerPath(layers, id) {
  for (var i = 0; i < layers.length; i++) {
    var l = layers[i];
    if (l.id === id) return [i];
    if (l.typename === "LayerSet") {
      var sub = ABX_findLayerPath(l.layers, id);
      if (sub) return [i].concat(sub);
    }
  }
  return null;
}

function ABX_isolateByPath(rootLayers, path) {
  var current = rootLayers;
  for (var d = 0; d < path.length; d++) {
    var keep = path[d];
    if (keep < 0 || keep >= current.length) {
      throw new Error("复制文档图层结构异常");
    }
    for (var i = current.length - 1; i >= 0; i--) {
      var show = (i === keep);
      if (current[i].visible !== show) current[i].visible = show;
    }
    if (d < path.length - 1) {
      current = current[keep].layers;
    }
  }
}

function ABX_getTopArtboards(doc) {
  var list = [];
  for (var i = 0; i < doc.layers.length; i++) {
    var l = doc.layers[i];
    if (ABX_isArtboardLayer(l)) {
      list.push(l);
    }
  }
  return list;
}

function ABX_getTopGroups(doc) {
  var list = [];
  for (var i = 0; i < doc.layers.length; i++) {
    var l = doc.layers[i];
    if (l.typename === "LayerSet") {
      list.push(l);
    }
  }
  return list;
}

function ABX_getDocById(docId) {
  for (var i = 0; i < app.documents.length; i++) {
    if (app.documents[i].id === docId) return app.documents[i];
  }
  return null;
}

function ABX_sanitizeFilename(name) {
  var s = String(name || "")
    .replace(/[\\\/:*?"<>|]/g, "_")
    .replace(/^\s+|\s+$/g, "")
    .replace(/[. ]+$/g, "");
  return s || "画板";
}

function ABX_writeAITag(filePath) {
  if (ExternalObject.AdobeXMPScript === undefined) {
    ExternalObject.AdobeXMPScript = new ExternalObject("lib:AdobeXMPScript");
  }
  var xf = new XMPFile(filePath, XMPConst.FILE_UNKNOWN, XMPConst.OPEN_FOR_UPDATE | XMPConst.OPEN_USE_SMART_HANDLER);
  try {
    var xmp = xf.getXMP();
    if (!xmp) xmp = new XMPMeta();
    var exists = false;
    var count = xmp.countArrayItems(XMPConst.NS_DC, "subject");
    for (var i = 1; i <= count; i++) {
      var item = xmp.getArrayItem(XMPConst.NS_DC, "subject", i);
      if (item && item.value === "contains-synthetic-performer") {
        exists = true;
        break;
      }
    }
    if (!exists) {
      xmp.appendArrayItem(
        XMPConst.NS_DC,
        "subject",
        "contains-synthetic-performer",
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

function ABX_contains(arr, val) {
  for (var i = 0; i < arr.length; i++) {
    if (arr[i] === val) return true;
  }
  return false;
}

function ABX_pickFolder() {
  try {
    var f = Folder.selectDialog("选择导出文件夹");
    if (!f) return ABX_toJSON({ ok: true, path: "" });
    return ABX_toJSON({ ok: true, path: f.fsName });
  } catch (e) {
    return ABX_toJSON({ ok: false, error: e.message });
  }
}

function ABX_checkFolder(jsonStr) {
  try {
    var req = ABX_parseJSON(jsonStr);
    var f = new Folder(req.path);
    return ABX_toJSON({ ok: true, exists: f.exists, path: f.fsName });
  } catch (e) {
    return ABX_toJSON({ ok: false, exists: false, error: e.message });
  }
}

function ABX_getDocStatus() {
  try {
    if (!app.documents.length) {
      return ABX_toJSON({ ok: true, hasDoc: false });
    }
    var doc = app.activeDocument;
    var artboards = ABX_getTopArtboards(doc);
    var visibleArtboards = 0;
    for (var a = 0; a < artboards.length; a++) {
      if (artboards[a].visible) visibleArtboards++;
    }
    var groups = ABX_getTopGroups(doc);
    var visibleGroups = 0;
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].visible) visibleGroups++;
    }
    var selectedIds = ABX_getSelectedLayerIds(doc);
    return ABX_toJSON({
      ok: true,
      hasDoc: true,
      docId: doc.id,
      docName: doc.name,
      artboardCount: artboards.length,
      visibleArtboardCount: visibleArtboards,
      groupCount: groups.length,
      visibleGroupCount: visibleGroups,
      selectedCount: selectedIds.length
    });
  } catch (e) {
    return ABX_toJSON({ ok: false, error: e.message });
  }
}

function ABX_collectTargets(jsonStr) {
  try {
    if (!app.documents.length) {
      return ABX_toJSON({ ok: false, error: "没有打开的文档" });
    }
    var req = ABX_parseJSON(jsonStr);
    var doc = app.activeDocument;
    var targets = [];
    var i;

    if (req.kind === "artboard") {
      var artboards = ABX_getTopArtboards(doc);
      if (!artboards.length) {
        return ABX_toJSON({ ok: false, error: "当前文档没有画板" });
      }
      if (!req.onlySelected) {
        for (i = 0; i < artboards.length; i++) {
          if (!req.skipHidden || artboards[i].visible) {
            targets.push({ id: artboards[i].id, name: artboards[i].name });
          }
        }
        if (!targets.length) {
          return ABX_toJSON({ ok: false, error: "画板全部处于隐藏状态，可关闭「跳过隐藏画板」后再试" });
        }
      } else {
        var abMap = {};
        for (i = 0; i < artboards.length; i++) abMap[String(artboards[i].id)] = true;
        var selIds = ABX_getSelectedLayerIds(doc);
        var hitMap = {};
        for (i = 0; i < selIds.length; i++) {
          var l = ABX_findLayerById(doc.layers, selIds[i]);
          while (l && l.typename !== "Document" && !abMap[String(l.id)]) {
            l = l.parent;
          }
          if (l && abMap[String(l.id)]) hitMap[String(l.id)] = true;
        }
        for (i = 0; i < artboards.length; i++) {
          if (hitMap[String(artboards[i].id)]) {
            targets.push({ id: artboards[i].id, name: artboards[i].name });
          }
        }
        if (!targets.length) {
          return ABX_toJSON({ ok: false, error: "未选中画板，请先在图层面板选中画板或其内部图层" });
        }
      }
      return ABX_toJSON({ ok: true, docId: doc.id, docName: doc.name, mode: "artboard", trim: false, targets: targets });
    }

    if (req.kind === "canvas") {
      var docBase = doc.name.replace(/\.[^.]+$/, "") || "未命名";
      targets.push({ id: -1, name: docBase });
      return ABX_toJSON({ ok: true, docId: doc.id, docName: doc.name, mode: "canvas", trim: false, targets: targets });
    }

    if (req.kind === "groups") {
      var groups = ABX_getTopGroups(doc);
      if (!groups.length) {
        return ABX_toJSON({ ok: false, error: "当前文档没有顶层图层组，可切换到「整张画布」导出" });
      }
      for (i = 0; i < groups.length; i++) {
        if (!req.skipHidden || groups[i].visible) {
          targets.push({ id: groups[i].id, name: groups[i].name });
        }
      }
      if (!targets.length) {
        return ABX_toJSON({ ok: false, error: "顶层图层组全部处于隐藏状态，可取消「跳过隐藏组」后再试" });
      }
      return ABX_toJSON({ ok: true, docId: doc.id, docName: doc.name, mode: "layer", trim: !!req.trim, targets: targets });
    }

    // kind === "selected"
    var activeIds = ABX_getSelectedLayerIds(doc);
    for (i = 0; i < activeIds.length; i++) {
      var found = ABX_findLayerById(doc.layers, activeIds[i]);
      if (found) targets.push({ id: found.id, name: found.name });
    }
    if (!targets.length) {
      return ABX_toJSON({ ok: false, error: "未选中图层，请先在图层面板选中要导出的图层或组" });
    }
    return ABX_toJSON({ ok: true, docId: doc.id, docName: doc.name, mode: "layer", trim: !!req.trim, targets: targets });
  } catch (e) {
    return ABX_toJSON({ ok: false, error: e.message });
  }
}

var ABX_session = null;

function ABX_setLayerIdsVisible(ids, show) {
  if (!ids || !ids.length) return;
  var desc = new ActionDescriptor();
  var list = new ActionList();
  for (var i = 0; i < ids.length; i++) {
    var ref = new ActionReference();
    ref.putIdentifier(ABX_s2t("layer"), ids[i]);
    list.putReference(ref);
    ref = null;
  }
  desc.putList(ABX_s2t("null"), list);
  executeAction(charIDToTypeID(show ? "Shw " : "Hd  "), desc, DialogModes.NO);
  list = null;
  desc = null;
}

function ABX_isolateTopByIndex(dup, keepIndex) {
  var layers = dup.layers;
  if (keepIndex < 0 || keepIndex >= layers.length) {
    throw new Error("复制文档图层结构异常");
  }
  var keepId = layers[keepIndex].id;
  var hideIds = [];
  for (var i = 0; i < layers.length; i++) {
    if (i !== keepIndex && layers[i].visible) {
      hideIds.push(layers[i].id);
    }
  }
  if (hideIds.length) ABX_setLayerIdsVisible(hideIds, false);
  if (!layers[keepIndex].visible) ABX_setLayerIdsVisible([keepId], true);
}

function ABX_deleteHiddenTopLayers(dup) {
  var hideIds = [];
  for (var i = dup.layers.length - 1; i >= 0; i--) {
    if (!dup.layers[i].visible) {
      hideIds.push(dup.layers[i].id);
    }
  }
  if (!hideIds.length) return;
  try {
    var desc = new ActionDescriptor();
    var list = new ActionList();
    for (var j = 0; j < hideIds.length; j++) {
      var ref = new ActionReference();
      ref.putIdentifier(ABX_s2t("layer"), hideIds[j]);
      list.putReference(ref);
      ref = null;
    }
    desc.putList(ABX_s2t("null"), list);
    executeAction(charIDToTypeID("Dlt "), desc, DialogModes.NO);
    list = null;
    desc = null;
  } catch (eDel) {
    for (var k = dup.layers.length - 1; k >= 0; k--) {
      if (!dup.layers[k].visible) {
        try { dup.layers[k].remove(); } catch (eRem) {}
      }
    }
  }
}

function ABX_ungroupArtboard(layer) {
  try {
    app.activeDocument.activeLayer = layer;
    var ref = new ActionReference();
    ref.putEnumerated(ABX_s2t("layer"), ABX_s2t("ordinal"), ABX_s2t("targetEnum"));
    var desc = new ActionDescriptor();
    desc.putReference(ABX_s2t("null"), ref);
    executeAction(ABX_s2t("ungroupLayersEvent"), desc, DialogModes.NO);
    ref = null;
    desc = null;
  } catch (eUng) {}
}

function ABX_cropRect(dup, rect) {
  var left = Math.round(rect.left);
  var top = Math.round(rect.top);
  var right = Math.round(rect.right);
  var bottom = Math.round(rect.bottom);
  var targetW = right - left;
  var targetH = bottom - top;
  var beforeW = Math.round(dup.width.as("px"));
  var beforeH = Math.round(dup.height.as("px"));

  dup.crop([
    new UnitValue(left, "px"),
    new UnitValue(top, "px"),
    new UnitValue(right, "px"),
    new UnitValue(bottom, "px")
  ]);

  // Extra safeguard for PS 2020 (21.0.2): only retry with AM Crop (Dlt=true) if dup.crop left canvas unchanged
  var curW = Math.round(dup.width.as("px"));
  var curH = Math.round(dup.height.as("px"));
  if ((Math.abs(curW - targetW) > 1 || Math.abs(curH - targetH) > 1) && curW === beforeW && curH === beforeH) {
    var c2t = charIDToTypeID;
    var desc = new ActionDescriptor();
    var rdesc = new ActionDescriptor();
    rdesc.putUnitDouble(c2t("Top "), c2t("#Pxl"), top);
    rdesc.putUnitDouble(c2t("Left"), c2t("#Pxl"), left);
    rdesc.putUnitDouble(c2t("Btom"), c2t("#Pxl"), bottom);
    rdesc.putUnitDouble(c2t("Rght"), c2t("#Pxl"), right);
    desc.putObject(c2t("T   "), c2t("Rctn"), rdesc);
    desc.putUnitDouble(c2t("Angl"), c2t("#Ang"), 0);
    desc.putBoolean(c2t("Dlt "), true);
    executeAction(c2t("Crop"), desc, DialogModes.NO);
    rdesc = null;
    desc = null;
  }
}

function ABX_closeSession() {
  var s = ABX_session;
  ABX_session = null;
  if (!s) return null;
  var timing = s.timing;
  var origRuler = s.origRuler;
  var origDialogs = s.origDialogs;
  var srcRef = s.srcDoc;

  s.srcDoc = null;
  s.plans = null;
  s = null;

  if (srcRef) {
    try { app.activeDocument = srcRef; } catch (eRestore) {}
  }
  srcRef = null;

  try { app.preferences.rulerUnits = origRuler; } catch (eR) {}
  try { app.displayDialogs = origDialogs; } catch (eD) {}

  // Force ExtendScript GC only (preserve user's Ctrl+Z history and clipboard on srcDoc)
  try { $.gc(); } catch (eGc1) {}
  try { $.gc(); } catch (eGc2) {}

  return timing;
}

function ABX_beginExport(jsonStr) {
  ABX_closeSession();
  var origRuler = app.preferences.rulerUnits;
  var origDialogs = app.displayDialogs;
  try {
    var req = ABX_parseJSON(jsonStr);
    var srcDoc = ABX_getDocById(req.docId);
    if (!srcDoc) {
      return ABX_toJSON({ ok: false, error: "原文档已关闭，请重新点击导出" });
    }
    var outFolder = new Folder(req.folder);
    if (!outFolder.exists) {
      return ABX_toJSON({ ok: false, missingFolder: true, error: "导出文件夹已不存在或已被删除，请重新选择" });
    }

    app.preferences.rulerUnits = Units.PIXELS;
    app.displayDialogs = DialogModes.NO;
    app.activeDocument = srcDoc;

    var fmt = req.fmt === "jpg" ? "jpg" : "png";
    var targets = req.targets || [];
    var plans = [];
    for (var i = 0; i < targets.length; i++) {
      var item = targets[i];
      var plan = { id: item.id, name: item.name, layerPath: null, abRect: null, error: null };
      try {
        if (req.mode === "artboard") {
          plan.layerPath = ABX_findLayerPath(srcDoc.layers, item.id);
          if (!plan.layerPath || plan.layerPath.length !== 1) throw new Error("未找到对应画板");
          plan.abRect = ABX_getArtboardRect(item.id);
        } else if (req.mode === "layer") {
          plan.layerPath = ABX_findLayerPath(srcDoc.layers, item.id);
          if (!plan.layerPath) throw new Error("未找到对应图层或图层组");
        }
      } catch (ePlan) {
        plan.error = ePlan.message;
      }
      plans.push(plan);
    }

    ABX_session = {
      srcDoc: srcDoc,
      origRuler: origRuler,
      origDialogs: origDialogs,
      folderPath: outFolder.fsName.replace(/\\/g, "/"),
      fmt: fmt,
      mode: req.mode,
      trim: !!req.trim,
      tagKeys: req.tagKeys || [],
      plans: plans,
      used: {},
      timing: { dup: 0, prep: 0, save: 0, xmp: 0 }
    };

    return ABX_toJSON({ ok: true, total: plans.length });
  } catch (e) {
    try { app.preferences.rulerUnits = origRuler; } catch (eR) {}
    try { app.displayDialogs = origDialogs; } catch (eD) {}
    ABX_closeSession();
    return ABX_toJSON({ ok: false, error: e.message });
  }
}

function ABX_exportNext(jsonStr) {
  var s = ABX_session;
  if (!s) return ABX_toJSON({ ok: false, error: "导出会话已失效" });
  var req = ABX_parseJSON(jsonStr);
  var idx = Number(req.index);
  var plan = s.plans[idx];
  if (!plan) return ABX_toJSON({ ok: false, error: "导出索引越界" });
  if (plan.error) {
    return ABX_toJSON({ ok: true, status: "fail", error: plan.name + "：" + plan.error });
  }

  var dup = null;
  var ownsDup = false;
  var outFile = null;
  var pngOpts = null;
  var jpgOpts = null;

  try {
    var skipDup = (s.mode === "canvas" && (s.fmt === "png" || s.srcDoc.bitsPerChannel === BitsPerChannelType.EIGHT));
    if (skipDup) {
      dup = s.srcDoc;
      ownsDup = false;
      app.activeDocument = s.srcDoc;
    } else {
      var tDup = new Date().getTime();
      app.activeDocument = s.srcDoc;
      dup = s.srcDoc.duplicate(ABX_sanitizeFilename(plan.name), false);
      ownsDup = true;
      app.activeDocument = dup;
      s.timing.dup += (new Date().getTime() - tDup);
    }

    var tPrep = new Date().getTime();
    if (s.mode === "artboard") {
      try {
        ABX_isolateTopByIndex(dup, plan.layerPath[0]);
      } catch (eIso) {
        ABX_isolateByPath(dup.layers, plan.layerPath);
      }
      if (s.fmt === "jpg") {
        // JPG has no transparency: flatten() strips ALL artboards (including hidden ones) while keeping exact global coordinates
        // Force white background swatch temporarily so transparent areas don't inherit a random user swatch color
        var origBg = app.backgroundColor;
        try {
          var white = new SolidColor();
          white.rgb.red = 255;
          white.rgb.green = 255;
          white.rgb.blue = 255;
          app.backgroundColor = white;
          dup.flatten();
        } finally {
          try { app.backgroundColor = origBg; } catch (eBg) {}
        }
        ABX_cropRect(dup, plan.abRect);
      } else {
        // PNG needs transparency: merge visible, delete hidden artboards, ungroup any surviving artboard, then crop
        var origW = Math.round(dup.width.as("px"));
        var origH = Math.round(dup.height.as("px"));
        var cropRect = plan.abRect;
        try { dup.activeLayer = dup.layers[plan.layerPath[0]]; } catch (eAct) {}
        dup.mergeVisibleLayers();
        ABX_deleteHiddenTopLayers(dup);
        for (var ai = dup.layers.length - 1; ai >= 0; ai--) {
          if (ABX_isArtboardLayer(dup.layers[ai])) {
            if (Math.round(dup.width.as("px")) !== origW || Math.round(dup.height.as("px")) !== origH) {
              try { cropRect = ABX_getArtboardRect(dup.layers[ai].id); } catch (eRct) {}
            }
            ABX_ungroupArtboard(dup.layers[ai]);
          }
        }
        ABX_cropRect(dup, cropRect);
      }
    } else if (s.mode === "layer") {
      if (plan.layerPath.length === 1) {
        try {
          ABX_isolateTopByIndex(dup, plan.layerPath[0]);
        } catch (eIso2) {
          ABX_isolateByPath(dup.layers, plan.layerPath);
        }
      } else {
        ABX_isolateByPath(dup.layers, plan.layerPath);
      }
      if (s.trim) {
        dup.trim(TrimType.TRANSPARENT, true, true, true, true);
      }
    }
    if (s.fmt === "jpg" && dup.bitsPerChannel !== BitsPerChannelType.EIGHT) {
      dup.bitsPerChannel = BitsPerChannelType.EIGHT;
    }
    s.timing.prep += (new Date().getTime() - tPrep);

    var base = ABX_sanitizeFilename(plan.name);
    var safe = base;
    var n = 2;
    while (s.used[(safe + "." + s.fmt).toLowerCase()]) {
      safe = base + "-" + (n++);
    }
    var outName = safe + "." + s.fmt;
    s.used[outName.toLowerCase()] = true;

    var checkDir = new Folder(s.folderPath);
    if (!checkDir.exists) {
      checkDir = null;
      return ABX_toJSON({ ok: false, missingFolder: true, error: "导出文件夹已不存在或已被删除，请重新选择" });
    }
    checkDir = null;

    var tSave = new Date().getTime();
    outFile = new File(s.folderPath + "/" + outName);
    if (s.fmt === "png") {
      pngOpts = new PNGSaveOptions();
      pngOpts.compression = 6;
      pngOpts.interlaced = false;
      dup.saveAs(outFile, pngOpts, true, Extension.LOWERCASE);
      pngOpts = null;
    } else {
      jpgOpts = new JPEGSaveOptions();
      jpgOpts.quality = 12;
      jpgOpts.embedColorProfile = true;
      jpgOpts.formatOptions = FormatOptions.STANDARDBASELINE;
      dup.saveAs(outFile, jpgOpts, true, Extension.LOWERCASE);
      jpgOpts = null;
    }
    s.timing.save += (new Date().getTime() - tSave);

    if (!outFile.exists) {
      throw new Error("文件未写入磁盘，请检查导出文件夹是否存在");
    }

    var key = plan.id + "|" + plan.name;
    var tagWarning = "";
    if (ABX_contains(s.tagKeys, key)) {
      var tXmp = new Date().getTime();
      try {
        ABX_writeAITag(outFile.fsName);
      } catch (eXmp) {
        tagWarning = "图片已保存，但 AI 标记写入失败：" + eXmp.message;
      }
      s.timing.xmp += (new Date().getTime() - tXmp);
    }
    outFile = null;
    if (tagWarning) {
      return ABX_toJSON({ ok: true, status: "fail", error: outName + "（" + tagWarning + "）" });
    }
    return ABX_toJSON({ ok: true, status: "done", name: outName });
  } catch (err) {
    return ABX_toJSON({ ok: true, status: "fail", error: plan.name + "：" + err.message });
  } finally {
    pngOpts = null;
    jpgOpts = null;
    outFile = null;
    if (dup && ownsDup) {
      try { dup.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
    }
    dup = null;
    try {
      if (s.srcDoc) app.activeDocument = s.srcDoc;
    } catch (eRestore) {}
    try { $.gc(); } catch (eGc) {}
  }
}

function ABX_endExport() {
  var timing = ABX_closeSession();
  return ABX_toJSON({ ok: true, timing: timing });
}

function ABX_exportBatch(jsonStr) {
  var begin = ABX_parseJSON(ABX_beginExport(jsonStr));
  if (!begin.ok) return ABX_toJSON(begin);
  var done = [];
  var failed = [];
  try {
    for (var i = 0; i < begin.total; i++) {
      var r = ABX_parseJSON(ABX_exportNext(ABX_toJSON({ index: i })));
      if (!r.ok) {
        failed.push(r.error || "导出失败");
        break;
      }
      if (r.status === "done") done.push(r.name);
      else failed.push(r.error);
    }
    return ABX_toJSON({ ok: true, done: done, failed: failed });
  } finally {
    ABX_endExport();
  }
}
