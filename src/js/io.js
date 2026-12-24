(function (TT) {
  'use strict';

  var DAY_MAP = {
    '一': 1, '1': 1, '①': 1, 'mon': 1, 'monday': 1,
    '二': 2, '2': 2, '②': 2, 'tue': 2, 'tues': 2, 'tuesday': 2,
    '三': 3, '3': 3, '③': 3, 'wed': 3, 'wednesday': 3,
    '四': 4, '4': 4, '④': 4, 'thu': 4, 'thur': 4, 'thurs': 4, 'thursday': 4,
    '五': 5, '5': 5, '⑤': 5, 'fri': 5, 'friday': 5,
    '六': 6, '6': 6, '⑥': 6, 'sat': 6, 'saturday': 6,
    '日': 7, '天': 7, '七': 7, '7': 7, '⑦': 7, 'sun': 7, 'sunday': 7
  };

  var CN_NUM_MAP = {
    '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
    '六': 6, '七': 7, '八': 8, '九': 9, '十': 10,
    '十一': 11, '十二': 12
  };

  var MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024; // 25MB 单文件安全上限
  var MAX_INFLATE_BYTES = 20 * 1024 * 1024; // 20MB 单流解压安全上限
  var MAX_GRID_ROWS = 500;
  var MAX_GRID_COL = 64;
  var MAX_ROW_SPAN = 40;
  var MAX_COL_SPAN = 30;

  var PDF_BINARY_STREAM_RE = /\/Subtype\s*\/Image\b|\/Length1\b|\/Subtype\s*\/(?:Type1C|CIDFontType0C|OpenType)\b|\/(?:DCT|JPX|JBIG2|CCITTFax)Decode\b/;

  var WEEK_ITEM_PATTERN = '(?:第\\s*)?\\d{1,2}(?:\\s*[-~–—到至]\\s*\\d{1,2})?(?:\\s*周)?(?:\\s*[\\(（\\[]?[单双]周?[\\)）\\]]?)?';
  var WEEK_BLOCK_RE = new RegExp(WEEK_ITEM_PATTERN + '(?:\\s*[,，、;；]\\s*' + WEEK_ITEM_PATTERN + ')*', 'g');

  // 单例编解码器缓存，避免导入解析热路径重复实例化 TextEncoder / TextDecoder
  var SHARED_TEXT_ENCODER = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  var SHARED_DECODERS = Object.create(null);

  function getSharedDecoder(encoding, fatal) {
    if (typeof TextDecoder === 'undefined') return null;
    var key = encoding + (fatal ? ':fatal' : ':loose');
    if (Object.prototype.hasOwnProperty.call(SHARED_DECODERS, key)) {
      return SHARED_DECODERS[key];
    }
    var dec = null;
    try {
      dec = fatal ? new TextDecoder(encoding, { fatal: true }) : new TextDecoder(encoding);
    } catch (e) {
      dec = null;
    }
    SHARED_DECODERS[key] = dec;
    return dec;
  }

  function yieldToMainThread() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 0);
    });
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  // ==================== UTF-8 Base64URL 编解码 ====================
  function encodeBase64Url(str) {
    var bytes;
    if (SHARED_TEXT_ENCODER) {
      bytes = SHARED_TEXT_ENCODER.encode(str);
    } else {
      var utf8 = unescape(encodeURIComponent(str));
      bytes = new Uint8Array(utf8.length);
      for (var i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i);
    }
    var binary = '';
    for (var j = 0; j < bytes.length; j++) binary += String.fromCharCode(bytes[j]);
    var b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeBase64Url(token) {
    var clean = String(token || '').replace(/-/g, '+').replace(/_/g, '/');
    while (clean.length % 4 !== 0) clean += '=';
    var bytes;
    if (typeof atob === 'function') {
      var binary = atob(clean);
      bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    } else {
      bytes = new Uint8Array(Buffer.from(clean, 'base64'));
    }
    var utf8Fatal = getSharedDecoder('utf-8', true);
    if (utf8Fatal) {
      return utf8Fatal.decode(bytes);
    }
    var raw = '';
    for (var j = 0; j < bytes.length; j++) raw += String.fromCharCode(bytes[j]);
    return decodeURIComponent(escape(raw));
  }

  // ==================== 原生异步解压（DecompressionStream，含 20MB 安全上限） ====================
  function inflateBytes(bytes, format, maxBytes) {
    var fmt = format || 'deflate-raw';
    var limit = typeof maxBytes === 'number' && maxBytes > 0 ? maxBytes : MAX_INFLATE_BYTES;
    if (typeof DecompressionStream !== 'undefined' && typeof ReadableStream !== 'undefined') {
      try {
        var ds = new DecompressionStream(fmt);
        var stream = new ReadableStream({
          start: function (controller) {
            controller.enqueue(bytes);
            controller.close();
          }
        }).pipeThrough(ds);
        var reader = stream.getReader();
        var chunks = [];
        var total = 0;
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) {
              var out = new Uint8Array(total);
              var offset = 0;
              for (var i = 0; i < chunks.length; i++) {
                out.set(chunks[i], offset);
                offset += chunks[i].length;
              }
              return out;
            }
            total += res.value.length;
            if (total > limit) {
              try { reader.cancel(); } catch (e) {}
              return Promise.reject(new Error('压缩内容解压体积超过 20MB 安全上限，已中止解析以保护设备内存'));
            }
            chunks.push(res.value);
            return pump();
          });
        }
        return pump();
      } catch (err) {
        return Promise.reject(err);
      }
    }
    return Promise.reject(new Error('当前浏览器版本不支持原生压缩流解析，请升级浏览器或使用 CSV/口令导入'));
  }

  // ==================== 零依赖 ZIP 解析器（支持 .docx 与 .xlsx） ====================
  function decodeBytesUtf8(bytes) {
    var dec = getSharedDecoder('utf-8', false);
    if (dec) {
      return dec.decode(bytes);
    }
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    try {
      return decodeURIComponent(escape(s));
    } catch (e) {
      return s;
    }
  }

  function decodeBytesSmart(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return decodeBytesUtf8(bytes.subarray(3));
    }
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
      var u16le = getSharedDecoder('utf-16le', false);
      if (u16le) {
        try {
          return u16le.decode(bytes.subarray(2));
        } catch (e) {}
      }
    }
    var utf8Fatal = getSharedDecoder('utf-8', true);
    if (utf8Fatal) {
      try {
        return utf8Fatal.decode(bytes);
      } catch (e1) {
        var gbkDec = getSharedDecoder('gbk', false);
        if (gbkDec) {
          try {
            return gbkDec.decode(bytes);
          } catch (e2) {}
        }
        var gb18030Dec = getSharedDecoder('gb18030', false);
        if (gb18030Dec) {
          try {
            return gb18030Dec.decode(bytes);
          } catch (e3) {}
        }
        return decodeBytesUtf8(bytes);
      }
    }
    return decodeBytesUtf8(bytes);
  }

  function readZipEntries(arrayBuffer, filterFn) {
    var bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // 从文件尾逆向查找 EOCD 签名 0x06054b50
    var minOffset = Math.max(0, bytes.length - 65557);
    var eocdOffset = -1;
    for (var pos = bytes.length - 22; pos >= minOffset; pos--) {
      if (view.getUint32(pos, true) === 0x06054b50) {
        eocdOffset = pos;
        break;
      }
    }
    if (eocdOffset === -1) {
      return Promise.reject(new Error('文件不是有效的 Office 压缩文档格式'));
    }

    var totalEntries = view.getUint16(eocdOffset + 10, true);
    var cdSize = view.getUint32(eocdOffset + 12, true);
    var cdOffset = view.getUint32(eocdOffset + 16, true);
    if (cdOffset + cdSize > bytes.length) {
      return Promise.reject(new Error('压缩文档目录损坏，无法读取'));
    }

    var entriesMeta = [];
    var ptr = cdOffset;
    for (var i = 0; i < totalEntries && ptr + 46 <= bytes.length; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      var method = view.getUint16(ptr + 10, true);
      var compSize = view.getUint32(ptr + 20, true);
      var nameLen = view.getUint16(ptr + 28, true);
      var extraLen = view.getUint16(ptr + 30, true);
      var commentLen = view.getUint16(ptr + 32, true);
      var localOffset = view.getUint32(ptr + 42, true);
      var nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
      var fileName = decodeBytesUtf8(nameBytes);
      entriesMeta.push({
        name: fileName,
        method: method,
        compSize: compSize,
        localOffset: localOffset
      });
      ptr += 46 + nameLen + extraLen + commentLen;
    }

    var hasFilter = typeof filterFn === 'function';
    var resultMap = Object.create(null);
    var tasks = entriesMeta.map(function (meta) {
      // 按过滤函数仅解压实际读取的 XML 条目，降低内存占用与解压耗时
      if (hasFilter) {
        if (!filterFn(meta.name)) return Promise.resolve();
      } else if (!/\.xml$/i.test(meta.name)) {
        return Promise.resolve();
      }
      var lo = meta.localOffset;
      if (lo + 30 > bytes.length || view.getUint32(lo, true) !== 0x04034b50) {
        return Promise.resolve();
      }
      var lNameLen = view.getUint16(lo + 26, true);
      var lExtraLen = view.getUint16(lo + 28, true);
      var dataStart = lo + 30 + lNameLen + lExtraLen;
      var dataEnd = Math.min(bytes.length, dataStart + meta.compSize);
      var rawSlice = bytes.subarray(dataStart, dataEnd);

      if (meta.method === 0) {
        if (rawSlice.length > MAX_INFLATE_BYTES) return Promise.resolve();
        resultMap[meta.name] = decodeBytesUtf8(rawSlice);
        return Promise.resolve();
      }
      if (meta.method === 8) {
        return inflateBytes(rawSlice, 'deflate-raw').then(function (out) {
          resultMap[meta.name] = decodeBytesUtf8(out);
        }).catch(function () {
          // 单个非关键条目失败不阻断整体
        });
      }
      return Promise.resolve();
    });

    return Promise.all(tasks).then(function () {
      return resultMap;
    });
  }

  // ==================== XML 解析辅助（兼容浏览器 DOMParser 与纯文本回退） ====================
  function unescapeXml(str) {
    return String(str || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
        return String.fromCharCode(parseInt(hex, 16));
      })
      .replace(/&#(\d+);/g, function (_, dec) {
        return String.fromCharCode(parseInt(dec, 10));
      })
      .replace(/&amp;/g, '&')
      .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ');
  }

  function parseXmlDom(xmlStr) {
    if (typeof DOMParser !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
        if (doc && !doc.getElementsByTagName('parsererror').length) {
          return doc;
        }
      } catch (e) {}
    }
    return null;
  }

  function getElementsByLocalName(root, localName) {
    if (!root) return [];
    if (typeof root.getElementsByTagNameNS === 'function') {
      var list = root.getElementsByTagNameNS('*', localName);
      if (list && list.length) return Array.prototype.slice.call(list);
    }
    var all = root.getElementsByTagName('*');
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var ln = el.localName || (el.tagName ? el.tagName.split(':').pop() : '');
      if (ln === localName) out.push(el);
    }
    return out;
  }

  function getDirectChildrenByLocalName(parent, localName) {
    if (!parent || !parent.childNodes) return [];
    var out = [];
    for (var i = 0; i < parent.childNodes.length; i++) {
      var ch = parent.childNodes[i];
      if (ch.nodeType !== 1) continue;
      var ln = ch.localName || (ch.tagName ? ch.tagName.split(':').pop() : '');
      if (ln === localName) out.push(ch);
    }
    return out;
  }

  // ==================== Word (.docx) 解析 ====================
  function extractWordParagraphTextDom(node) {
    if (!node || !node.childNodes) return '';
    var out = '';
    for (var i = 0; i < node.childNodes.length; i++) {
      var ch = node.childNodes[i];
      if (ch.nodeType !== 1) continue;
      var ln = ch.localName || (ch.tagName ? ch.tagName.split(':').pop() : '');
      if (ln === 'tbl' || ln === 'del' || ln === 'delText' || ln === 'instrText' || ln === 'pPr' || ln === 'rPr') {
        continue;
      }
      if (ln === 't') {
        out += ch.textContent || '';
      } else if (ln === 'br' || ln === 'cr') {
        out += '\n';
      } else if (ln === 'tab') {
        out += '\t';
      } else {
        out += extractWordParagraphTextDom(ch);
      }
    }
    return out;
  }

  function extractWordParagraphTextRegex(pXml) {
    var cleaned = String(pXml || '').replace(/<w:del\b[\s\S]*?<\/w:del>/gi, '');
    var tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(br|cr|tab)\b[^>]*\/?>/gi;
    var m;
    var out = '';
    while ((m = tokenRe.exec(cleaned)) !== null) {
      if (m[2]) {
        var tag = m[2].toLowerCase();
        out += tag === 'tab' ? '\t' : '\n';
      } else {
        out += unescapeXml(m[1]);
      }
    }
    return out;
  }

  function pushCleanLines(target, rawText) {
    var parts = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    for (var i = 0; i < parts.length; i++) {
      var trimmed = parts[i].trim();
      if (trimmed) target.push(trimmed);
    }
  }

  function getWordAttrVal(el) {
    if (!el || typeof el.getAttribute !== 'function') return '';
    return el.getAttribute('w:val') || el.getAttribute('val') || '';
  }

  function extractDocxFromXmlString(xmlStr) {
    var tables = [];
    var paragraphs = [];
    var doc = parseXmlDom(xmlStr);

    if (doc) {
      var tblNodes = getElementsByLocalName(doc, 'tbl');
      for (var t = 0; t < tblNodes.length; t++) {
        var rows = getDirectChildrenByLocalName(tblNodes[t], 'tr');
        var grid = [];
        var mergeAnchors = Object.create(null);
        for (var r = 0; r < rows.length; r++) {
          var rowVals = [];
          var colIdx = 0;
          var incrementedAnchors = [];

          // 处理行前偏移列 w:gridBefore
          var trPrList = getDirectChildrenByLocalName(rows[r], 'trPr');
          if (trPrList.length > 0) {
            var gbNodes = getElementsByLocalName(trPrList[0], 'gridBefore');
            if (gbNodes.length > 0) {
              var gbCount = Math.max(0, Math.min(30, parseInt(getWordAttrVal(gbNodes[0]), 10) || 0));
              for (var gb = 0; gb < gbCount; gb++) {
                mergeAnchors[colIdx] = null;
                rowVals.push({ text: '', rowSpan: 1, colSpan: 1 });
                colIdx += 1;
              }
            }
          }

          var cells = getDirectChildrenByLocalName(rows[r], 'tc');
          for (var c = 0; c < cells.length; c++) {
            var tcEl = cells[c];
            var tcPrList = getDirectChildrenByLocalName(tcEl, 'tcPr');
            var gridSpan = 1;
            var vMergeNode = null;
            if (tcPrList.length > 0) {
              var gsNodes = getElementsByLocalName(tcPrList[0], 'gridSpan');
              if (gsNodes.length > 0) {
                var gsVal = parseInt(getWordAttrVal(gsNodes[0]), 10);
                if (gsVal >= 1 && gsVal <= 30) gridSpan = gsVal;
              }
              var vmNodes = getElementsByLocalName(tcPrList[0], 'vMerge');
              if (vmNodes.length > 0) vMergeNode = vmNodes[0];
            }

            var pNodes = getDirectChildrenByLocalName(tcEl, 'p');
            if (pNodes.length === 0) pNodes = getElementsByLocalName(tcEl, 'p');
            var pLines = [];
            for (var p = 0; p < pNodes.length; p++) {
              pushCleanLines(pLines, extractWordParagraphTextDom(pNodes[p]));
            }

            var cellObj = { text: pLines.join('\n'), rowSpan: 1, colSpan: gridSpan };
            if (vMergeNode) {
              var vmVal = getWordAttrVal(vMergeNode);
              if (vmVal === 'restart') {
                for (var s1 = 0; s1 < gridSpan; s1++) {
                  mergeAnchors[colIdx + s1] = cellObj;
                }
              } else {
                var anchor = mergeAnchors[colIdx];
                if (anchor && incrementedAnchors.indexOf(anchor) === -1) {
                  anchor.rowSpan += 1;
                  incrementedAnchors.push(anchor);
                }
              }
            } else {
              for (var s2 = 0; s2 < gridSpan; s2++) {
                mergeAnchors[colIdx + s2] = null;
              }
            }

            rowVals.push(cellObj);
            for (var pad = 1; pad < gridSpan; pad++) {
              rowVals.push({ text: '', rowSpan: 1, colSpan: 1 });
            }
            colIdx += gridSpan;
          }
          if (rowVals.length > 0) grid.push(rowVals);
        }
        if (grid.length > 0) tables.push(grid);
      }

      var allP = getElementsByLocalName(doc, 'p');
      for (var pi = 0; pi < allP.length; pi++) {
        pushCleanLines(paragraphs, extractWordParagraphTextDom(allP[pi]));
      }
      return { tables: tables, text: paragraphs.join('\n') };
    }

    // 纯正则回退（供无 DOMParser 环境如 Node 单测使用，同样支持软换行、纵向 vMerge 与横向 gridSpan/gridBefore）
    var tblRe = /<w:tbl\b[\s\S]*?<\/w:tbl>/g;
    var tblMatch;
    while ((tblMatch = tblRe.exec(xmlStr)) !== null) {
      var tblXml = tblMatch[0];
      var gridFb = [];
      var mergeAnchorsFb = Object.create(null);
      var trRe = /<w:tr\b[\s\S]*?<\/w:tr>/g;
      var trM;
      while ((trM = trRe.exec(tblXml)) !== null) {
        var trXml = trM[0];
        var rowFb = [];
        var colIdxFb = 0;
        var incAnchorsFb = [];

        var trPrM = trXml.match(/<w:trPr\b[\s\S]*?<\/w:trPr>/);
        if (trPrM) {
          var gbM = trPrM[0].match(/<w:gridBefore\b[^>]*\b(?:w:)?val="(\d+)"/i);
          if (gbM) {
            var gbN = Math.max(0, Math.min(30, parseInt(gbM[1], 10) || 0));
            for (var gbi = 0; gbi < gbN; gbi++) {
              mergeAnchorsFb[colIdxFb] = null;
              rowFb.push({ text: '', rowSpan: 1, colSpan: 1 });
              colIdxFb += 1;
            }
          }
        }

        var tcRe = /<w:tc\b[\s\S]*?<\/w:tc>/g;
        var tcM;
        while ((tcM = tcRe.exec(trXml)) !== null) {
          var tcXml = tcM[0];
          var tcPrM = tcXml.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/);
          var gridSpanFb = 1;
          var hasVMergeFb = false;
          var vmValFb = '';
          if (tcPrM) {
            var gsM = tcPrM[0].match(/<w:gridSpan\b[^>]*\b(?:w:)?val="(\d+)"/i);
            if (gsM) {
              var gsParsed = parseInt(gsM[1], 10);
              if (gsParsed >= 1 && gsParsed <= 30) gridSpanFb = gsParsed;
            }
            var vmM = tcPrM[0].match(/<w:vMerge\b([^>]*)\/?>/i);
            if (vmM) {
              hasVMergeFb = true;
              var vmAttrM = vmM[1].match(/\b(?:w:)?val="([^"]+)"/i);
              vmValFb = vmAttrM ? vmAttrM[1] : '';
            }
          }

          var pRe = /<w:p\b[\s\S]*?<\/w:p>/g;
          var pM;
          var lines = [];
          while ((pM = pRe.exec(tcXml)) !== null) {
            pushCleanLines(lines, extractWordParagraphTextRegex(pM[0]));
          }

          var cellFb = { text: lines.join('\n'), rowSpan: 1, colSpan: gridSpanFb };
          if (hasVMergeFb) {
            if (vmValFb === 'restart') {
              for (var fs1 = 0; fs1 < gridSpanFb; fs1++) {
                mergeAnchorsFb[colIdxFb + fs1] = cellFb;
              }
            } else {
              var ancFb = mergeAnchorsFb[colIdxFb];
              if (ancFb && incAnchorsFb.indexOf(ancFb) === -1) {
                ancFb.rowSpan += 1;
                incAnchorsFb.push(ancFb);
              }
            }
          } else {
            for (var fs2 = 0; fs2 < gridSpanFb; fs2++) {
              mergeAnchorsFb[colIdxFb + fs2] = null;
            }
          }

          rowFb.push(cellFb);
          for (var fpad = 1; fpad < gridSpanFb; fpad++) {
            rowFb.push({ text: '', rowSpan: 1, colSpan: 1 });
          }
          colIdxFb += gridSpanFb;
        }
        if (rowFb.length > 0) gridFb.push(rowFb);
      }
      if (gridFb.length > 0) tables.push(gridFb);
    }

    var allPRe = /<w:p\b[\s\S]*?<\/w:p>/g;
    var apM;
    while ((apM = allPRe.exec(xmlStr)) !== null) {
      pushCleanLines(paragraphs, extractWordParagraphTextRegex(apM[0]));
    }
    return { tables: tables, text: paragraphs.join('\n') };
  }

  function isDocxTargetEntry(entryName) {
    var norm = String(entryName || '').replace(/^\/+/, '').toLowerCase();
    return norm === 'word/document.xml';
  }

  function parseDocx(arrayBuffer) {
    return readZipEntries(arrayBuffer, isDocxTargetEntry).then(function (entries) {
      var docXml = entries['word/document.xml'];
      if (!docXml) {
        var entryKeys = Object.keys(entries);
        for (var ek = 0; ek < entryKeys.length; ek++) {
          if (isDocxTargetEntry(entryKeys[ek])) {
            docXml = entries[entryKeys[ek]];
            break;
          }
        }
      }
      if (!docXml) {
        throw new Error('未能从该 Word 文档中读取正文内容，请确认是有效的 .docx 文件');
      }
      var extracted = extractDocxFromXmlString(docXml);
      var courses = [];
      var clockMap = Object.create(null);
      for (var i = 0; i < extracted.tables.length; i++) {
        courses = courses.concat(parseGridToCourses(extracted.tables[i], clockMap));
      }
      if (courses.length === 0 && extracted.text) {
        courses = parseTextToCourses(extracted.text);
      }
      var finalized = finalizeParsedCourses(courses);
      return {
        format: 'Word (.docx)',
        courses: finalized,
        periodsInfo: resolveImportedPeriods(clockMap, finalized),
        rawText: extracted.text
      };
    });
  }

  // ==================== Excel (.xlsx) 解析 ====================
  function colLettersToIndex(letters) {
    var col = 0;
    var up = String(letters || '').toUpperCase();
    for (var i = 0; i < up.length; i++) {
      col = col * 26 + (up.charCodeAt(i) - 64);
    }
    return Math.max(0, col - 1);
  }

  function parseCellRef(ref) {
    var m = String(ref || '').match(/^([A-Z]+)(\d+)$/i);
    if (!m) return null;
    return { col: colLettersToIndex(m[1]), row: parseInt(m[2], 10) - 1 };
  }

  function extractSharedStrings(xmlStr) {
    if (!xmlStr) return [];
    var out = [];
    var doc = parseXmlDom(xmlStr);
    if (doc) {
      var siNodes = getElementsByLocalName(doc, 'si');
      for (var i = 0; i < siNodes.length; i++) {
        var tNodes = getElementsByLocalName(siNodes[i], 't');
        var s = '';
        for (var j = 0; j < tNodes.length; j++) s += tNodes[j].textContent || '';
        out.push(s);
      }
      return out;
    }
    var siRe = /<si\b[\s\S]*?<\/si>/g;
    var m;
    while ((m = siRe.exec(xmlStr)) !== null) {
      var tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
      var tm;
      var val = '';
      while ((tm = tRe.exec(m[0])) !== null) val += unescapeXml(tm[1]);
      out.push(val);
    }
    return out;
  }

  // Excel 内置时间格式 ID (18-22, 45-47) 与自定义时间格式识别
  var EXCEL_BUILTIN_TIME_FMTS = {
    18: true, 19: true, 20: true, 21: true, 22: true,
    45: true, 46: true, 47: true
  };

  function isExcelTimeFormatCode(code) {
    var clean = String(code || '')
      .replace(/"[^"]*"/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\\./g, '')
      .toLowerCase();
    return /h{1,2}\s*:\s*m{1,2}/.test(clean) || (/\bh{1,2}\b/.test(clean) && /\bm{1,2}\b/.test(clean));
  }

  function extractXlsxTimeStyles(stylesXml) {
    var timeStyles = Object.create(null);
    if (!stylesXml) return timeStyles;
    var customTimeFmtIds = Object.create(null);

    var doc = parseXmlDom(stylesXml);
    if (doc) {
      var numFmtNodes = getElementsByLocalName(doc, 'numFmt');
      for (var i = 0; i < numFmtNodes.length; i++) {
        var fid = parseInt(numFmtNodes[i].getAttribute('numFmtId'), 10);
        var fcode = numFmtNodes[i].getAttribute('formatCode') || '';
        if (!isNaN(fid) && isExcelTimeFormatCode(fcode)) {
          customTimeFmtIds[fid] = true;
        }
      }
      var cellXfsNodes = getElementsByLocalName(doc, 'cellXfs');
      if (cellXfsNodes.length > 0) {
        var xfNodes = getDirectChildrenByLocalName(cellXfsNodes[0], 'xf');
        for (var j = 0; j < xfNodes.length; j++) {
          var nfId = parseInt(xfNodes[j].getAttribute('numFmtId'), 10);
          if (EXCEL_BUILTIN_TIME_FMTS[nfId] || customTimeFmtIds[nfId]) {
            timeStyles[j] = true;
          }
        }
      }
      return timeStyles;
    }

    var nfRe = /<numFmt\b([^>]*)\/?>/gi;
    var nfm;
    while ((nfm = nfRe.exec(stylesXml)) !== null) {
      var idM = nfm[1].match(/\bnumFmtId="(\d+)"/i);
      var codeM = nfm[1].match(/\bformatCode="([^"]*)"/i);
      if (idM && codeM && isExcelTimeFormatCode(unescapeXml(codeM[1]))) {
        customTimeFmtIds[parseInt(idM[1], 10)] = true;
      }
    }
    var xfsBlockM = stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/i);
    if (xfsBlockM) {
      var xfRe = /<xf\b([^>]*)(?:\/>|>[\s\S]*?<\/xf>)/gi;
      var xfm;
      var xfIdx = 0;
      while ((xfm = xfRe.exec(xfsBlockM[1])) !== null) {
        var xIdM = xfm[1].match(/\bnumFmtId="(\d+)"/i);
        var xId = xIdM ? parseInt(xIdM[1], 10) : -1;
        if (EXCEL_BUILTIN_TIME_FMTS[xId] || customTimeFmtIds[xId]) {
          timeStyles[xfIdx] = true;
        }
        xfIdx += 1;
      }
    }
    return timeStyles;
  }

  function excelSerialToHHMM(rawVal) {
    var num = Number(rawVal);
    if (!isFinite(num) || num < 0) return '';
    var frac = num - Math.floor(num);
    var totalMin = Math.round(frac * 1440);
    if (totalMin === 1440) totalMin = 0;
    if (totalMin < 0 || totalMin >= 1440) return '';
    return pad2(Math.floor(totalMin / 60)) + ':' + pad2(totalMin % 60);
  }

  function extractXlsxSheetGrid(sheetXml, sharedStrings, timeStyleSet) {
    var rowSpans = Object.create(null);
    var colSpans = Object.create(null);
    var mergeRe = /<mergeCell\b[^>]*ref="([A-Z]+\d+):([A-Z]+\d+)"/gi;
    var mm;
    while ((mm = mergeRe.exec(sheetXml)) !== null) {
      var p1 = parseCellRef(mm[1]);
      var p2 = parseCellRef(mm[2]);
      if (p1 && p2 && p1.row <= MAX_GRID_ROWS && p1.col <= MAX_GRID_COL) {
        if (p2.row > p1.row) {
          rowSpans[p1.row + ':' + p1.col] = Math.min(MAX_ROW_SPAN, p2.row - p1.row + 1);
        }
        if (p2.col > p1.col) {
          colSpans[p1.row + ':' + p1.col] = Math.min(MAX_COL_SPAN, p2.col - p1.col + 1);
        }
      }
    }

    var rowsMap = {};
    var maxRow = -1;
    var maxCol = -1;

    function putCell(rIdx, cIdx, text) {
      if (rIdx < 0 || cIdx < 0 || rIdx > MAX_GRID_ROWS || cIdx > MAX_GRID_COL) return;
      if (!rowsMap[rIdx]) rowsMap[rIdx] = {};
      rowsMap[rIdx][cIdx] = {
        text: String(text || '').trim(),
        rowSpan: Math.min(MAX_ROW_SPAN, rowSpans[rIdx + ':' + cIdx] || 1),
        colSpan: Math.min(MAX_COL_SPAN, colSpans[rIdx + ':' + cIdx] || 1)
      };
      if (rIdx > maxRow) maxRow = rIdx;
      if (cIdx > maxCol) maxCol = cIdx;
    }

    var doc = parseXmlDom(sheetXml);
    if (doc) {
      var rowNodes = getElementsByLocalName(doc, 'row');
      for (var ri = 0; ri < rowNodes.length; ri++) {
        var rowEl = rowNodes[ri];
        var fallbackRow = parseInt(rowEl.getAttribute('r'), 10) - 1;
        if (isNaN(fallbackRow) || fallbackRow < 0) fallbackRow = ri;
        var cNodes = getDirectChildrenByLocalName(rowEl, 'c');
        for (var ci = 0; ci < cNodes.length; ci++) {
          var cEl = cNodes[ci];
          var ref = parseCellRef(cEl.getAttribute('r'));
          var rIdx = ref ? ref.row : fallbackRow;
          var cIdx = ref ? ref.col : ci;
          var tAttr = cEl.getAttribute('t') || '';
          var sAttr = parseInt(cEl.getAttribute('s'), 10);
          var textVal = '';
          if (tAttr === 's') {
            var vNodes = getElementsByLocalName(cEl, 'v');
            var sIdx = vNodes.length ? parseInt(vNodes[0].textContent, 10) : -1;
            textVal = sIdx >= 0 && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
          } else if (tAttr === 'inlineStr') {
            var tNodes = getElementsByLocalName(cEl, 't');
            for (var tn = 0; tn < tNodes.length; tn++) textVal += tNodes[tn].textContent || '';
          } else {
            var vN = getElementsByLocalName(cEl, 'v');
            textVal = vN.length ? (vN[0].textContent || '') : '';
            if ((!tAttr || tAttr === 'n') && textVal !== '' && timeStyleSet && !isNaN(sAttr) && timeStyleSet[sAttr]) {
              var fmtClock = excelSerialToHHMM(textVal);
              if (fmtClock) textVal = fmtClock;
            }
          }
          putCell(rIdx, cIdx, textVal);
        }
      }
    } else {
      var rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
      var rm;
      var autoRow = 0;
      while ((rm = rowRe.exec(sheetXml)) !== null) {
        var rNumM = rm[1].match(/\br="(\d+)"/);
        var fbRow = rNumM ? parseInt(rNumM[1], 10) - 1 : autoRow;
        autoRow += 1;
        var cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
        var cm;
        var autoCol = 0;
        while ((cm = cRe.exec(rm[2])) !== null) {
          var attrs = cm[1];
          var body = cm[2];
          var refM = attrs.match(/\br="([A-Z]+\d+)"/i);
          var tM = attrs.match(/\bt="([^"]+)"/);
          var sM = attrs.match(/\bs="(\d+)"/);
          var refObj = refM ? parseCellRef(refM[1]) : null;
          var rIdx2 = refObj ? refObj.row : fbRow;
          var cIdx2 = refObj ? refObj.col : autoCol;
          autoCol += 1;
          var type = tM ? tM[1] : '';
          var sIdx2 = sM ? parseInt(sM[1], 10) : -1;
          var txt = '';
          if (type === 's') {
            var vm = body.match(/<v>([\s\S]*?)<\/v>/);
            var idx = vm ? parseInt(vm[1], 10) : -1;
            txt = idx >= 0 && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
          } else if (type === 'inlineStr') {
            var itRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
            var itm;
            while ((itm = itRe.exec(body)) !== null) txt += unescapeXml(itm[1]);
          } else {
            var vm2 = body.match(/<v>([\s\S]*?)<\/v>/);
            txt = vm2 ? unescapeXml(vm2[1]) : '';
            if ((!type || type === 'n') && txt !== '' && timeStyleSet && sIdx2 >= 0 && timeStyleSet[sIdx2]) {
              var fmtClock2 = excelSerialToHHMM(txt);
              if (fmtClock2) txt = fmtClock2;
            }
          }
          putCell(rIdx2, cIdx2, txt);
        }
      }
    }

    if (maxRow < 0 || maxCol < 0) return [];
    var clampedMaxRow = Math.min(maxRow, MAX_GRID_ROWS);
    var clampedMaxCol = Math.min(maxCol, MAX_GRID_COL);
    var firstNonEmpty = -1;
    var lastNonEmpty = -1;
    var lastNonEmptyCol = -1;
    for (var rScan = 0; rScan <= clampedMaxRow; rScan++) {
      var rowHas = false;
      if (rowsMap[rScan]) {
        for (var cScan = 0; cScan <= clampedMaxCol; cScan++) {
          var scanCell = rowsMap[rScan][cScan];
          if (scanCell && scanCell.text) {
            rowHas = true;
            if (cScan > lastNonEmptyCol) lastNonEmptyCol = cScan;
            if (scanCell.colSpan > 1) {
              var colEnd = Math.min(clampedMaxCol, cScan + scanCell.colSpan - 1);
              if (colEnd > lastNonEmptyCol) lastNonEmptyCol = colEnd;
            }
          }
        }
      }
      if (rowHas) {
        if (firstNonEmpty === -1) firstNonEmpty = rScan;
        lastNonEmpty = rScan;
      }
    }
    if (firstNonEmpty === -1 || lastNonEmptyCol < 0) return [];
    // 若末行包含纵向合并单元格，顺延保留被合并覆盖的空行以保持 rowSpan 对齐
    for (var rSpanScan = firstNonEmpty; rSpanScan <= lastNonEmpty; rSpanScan++) {
      if (!rowsMap[rSpanScan]) continue;
      for (var cSpanScan = 0; cSpanScan <= lastNonEmptyCol; cSpanScan++) {
        var cellMeta = rowsMap[rSpanScan][cSpanScan];
        if (cellMeta && cellMeta.rowSpan > 1) {
          var spanEnd = Math.min(clampedMaxRow, rSpanScan + cellMeta.rowSpan - 1);
          if (spanEnd > lastNonEmpty) lastNonEmpty = spanEnd;
        }
      }
    }
    var grid = [];
    for (var r = firstNonEmpty; r <= lastNonEmpty; r++) {
      var rowArr = [];
      for (var c = 0; c <= lastNonEmptyCol; c++) {
        var cell = rowsMap[r] && rowsMap[r][c] ? rowsMap[r][c] : { text: '', rowSpan: 1, colSpan: 1 };
        rowArr.push(cell);
      }
      grid.push(rowArr);
    }
    return grid;
  }

  function isXlsxTargetEntry(entryName) {
    var norm = String(entryName || '').replace(/^\/+/, '').toLowerCase();
    return (
      norm === 'xl/sharedstrings.xml' ||
      norm === 'xl/styles.xml' ||
      norm === 'xl/workbook.xml' ||
      norm === 'xl/_rels/workbook.xml.rels' ||
      /^xl\/worksheets\/sheet\d+\.xml$/.test(norm)
    );
  }

  function parseXlsx(arrayBuffer) {
    return readZipEntries(arrayBuffer, isXlsxTargetEntry).then(function (entries) {
      var sharedStrings = extractSharedStrings(entries['xl/sharedStrings.xml'] || '');
      var timeStyles = extractXlsxTimeStyles(entries['xl/styles.xml'] || '');
      var sheetKeys = Object.keys(entries)
        .filter(function (k) { return /^xl\/worksheets\/sheet\d+\.xml$/i.test(k); })
        .sort(function (a, b) {
          var na = parseInt((a.match(/sheet(\d+)/i) || [0, 0])[1], 10);
          var nb = parseInt((b.match(/sheet(\d+)/i) || [0, 0])[1], 10);
          return na - nb;
        });
      if (sheetKeys.length === 0) {
        throw new Error('未能从该 Excel 文件中找到工作表，请确认是有效的 .xlsx 文件');
      }

      var courses = [];
      var clockMap = Object.create(null);
      var allTextLines = [];
      for (var i = 0; i < sheetKeys.length; i++) {
        var grid = extractXlsxSheetGrid(entries[sheetKeys[i]], sharedStrings, timeStyles);
        courses = courses.concat(parseGridToCourses(grid, clockMap));
        for (var r = 0; r < grid.length; r++) {
          var line = grid[r].map(function (c) { return c.text; }).filter(Boolean).join('\t');
          if (line) allTextLines.push(line);
        }
      }
      if (courses.length === 0 && allTextLines.length > 0) {
        courses = parseTextToCourses(allTextLines.join('\n'));
      }
      var finalized = finalizeParsedCourses(courses);
      return {
        format: 'Excel (.xlsx)',
        courses: finalized,
        periodsInfo: resolveImportedPeriods(clockMap, finalized),
        rawText: allTextLines.join('\n')
      };
    });
  }

  // ==================== CSV / TSV / HTML-XLS / SpreadsheetML 解析 ====================
  function parseCsvToGrid(text) {
    var clean = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var firstLine = clean.split('\n')[0] || '';
    var delimiter = (firstLine.split('\t').length > firstLine.split(',').length) ? '\t' : ',';

    var grid = [];
    var row = [];
    var field = '';
    var inQuotes = false;

    for (var i = 0; i < clean.length; i++) {
      var ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push({ text: field.trim(), rowSpan: 1 });
        field = '';
      } else if (ch === '\n') {
        row.push({ text: field.trim(), rowSpan: 1 });
        if (row.some(function (c) { return c.text !== ''; })) grid.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push({ text: field.trim(), rowSpan: 1 });
      if (row.some(function (c) { return c.text !== ''; })) grid.push(row);
    }
    return grid;
  }

  function parseHtmlTableToGrid(html) {
    var grid = [];
    var occupied = Object.create(null);
    var trRe = /<tr\b[\s\S]*?<\/tr>/gi;
    var trM;
    var rIdx = 0;
    while ((trM = trRe.exec(html)) !== null) {
      if (rIdx >= MAX_GRID_ROWS) break;
      var row = [];
      var cIdx = 0;
      var cellRe = /<(?:td|th)\b([^>]*)>([\s\S]*?)<\/(?:td|th)>/gi;
      var cm;
      while ((cm = cellRe.exec(trM[0])) !== null) {
        while (cIdx <= MAX_GRID_COL && occupied[rIdx + ':' + cIdx]) {
          row[cIdx] = { text: '', rowSpan: 1, colSpan: 1 };
          cIdx += 1;
        }
        if (cIdx > MAX_GRID_COL) break;
        var attrs = cm[1] || '';
        var rsM = attrs.match(/rowspan\s*=\s*["']?(\d+)/i);
        var csM = attrs.match(/colspan\s*=\s*["']?(\d+)/i);
        var rowSpan = rsM ? Math.min(MAX_ROW_SPAN, Math.max(1, parseInt(rsM[1], 10) || 1)) : 1;
        var colSpan = csM ? Math.min(MAX_COL_SPAN, Math.max(1, parseInt(csM[1], 10) || 1)) : 1;
        var plain = unescapeXml(
          cm[2]
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(?:p|div|li)>/gi, '\n')
            .replace(/<[^>]+>/g, '')
        ).replace(/\n{2,}/g, '\n').trim();
        row[cIdx] = { text: plain, rowSpan: rowSpan, colSpan: colSpan };
        for (var dr = 0; dr < rowSpan && (rIdx + dr) < MAX_GRID_ROWS; dr++) {
          for (var dc = 0; dc < colSpan && (cIdx + dc) <= MAX_GRID_COL; dc++) {
            if (dr === 0 && dc === 0) continue;
            occupied[(rIdx + dr) + ':' + (cIdx + dc)] = true;
          }
        }
        cIdx += colSpan;
      }
      if (row.length > 0) {
        for (var x = 0; x < row.length; x++) {
          if (!row[x]) row[x] = { text: '', rowSpan: 1, colSpan: 1 };
        }
        grid.push(row);
        rIdx += 1;
      }
    }
    return grid;
  }

  function parseSpreadsheetMlToGrid(xml) {
    var grid = [];
    var rowRe = /<Row\b[\s\S]*?<\/Row>/gi;
    var rm;
    while ((rm = rowRe.exec(xml)) !== null) {
      if (grid.length >= MAX_GRID_ROWS) break;
      var row = [];
      var cellRe = /<Cell\b([^>]*)>([\s\S]*?)<\/Cell>/gi;
      var cm;
      var colIdx = 0;
      while ((cm = cellRe.exec(rm[0])) !== null) {
        var idxM = cm[1].match(/Index="(\d+)"/i);
        if (idxM) {
          var parsedCol = parseInt(idxM[1], 10) - 1;
          if (!isNaN(parsedCol) && parsedCol >= 0) {
            if (parsedCol > MAX_GRID_COL) continue;
            colIdx = parsedCol;
          }
        }
        if (colIdx > MAX_GRID_COL) break;
        var mergeDownM = cm[1].match(/MergeDown="(\d+)"/i);
        var rSpan = mergeDownM ? Math.min(MAX_ROW_SPAN, Math.max(1, (parseInt(mergeDownM[1], 10) || 0) + 1)) : 1;
        var mergeAcrossM = cm[1].match(/MergeAcross="(\d+)"/i);
        var cSpan = mergeAcrossM ? Math.min(MAX_COL_SPAN, Math.max(1, (parseInt(mergeAcrossM[1], 10) || 0) + 1)) : 1;
        var dataM = cm[2].match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/i);
        while (row.length < colIdx) row.push({ text: '', rowSpan: 1, colSpan: 1 });
        row[colIdx] = { text: dataM ? unescapeXml(dataM[1]).trim() : '', rowSpan: rSpan, colSpan: cSpan };
        for (var pad = 1; pad < cSpan && (colIdx + pad) <= MAX_GRID_COL; pad++) {
          row[colIdx + pad] = { text: '', rowSpan: 1, colSpan: 1 };
        }
        colIdx += cSpan;
      }
      if (row.some(function (c) { return c.text; })) grid.push(row);
    }
    return grid;
  }

  function parseXlsOrCsv(arrayBuffer, fileName) {
    var bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    // 检测 ZIP 签名（部分教务系统把 .xlsx 命名为 .xls）
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04) {
      return parseXlsx(bytes);
    }
    // 检测旧版二进制 OLE2 .xls (D0 CF 11 E0)
    if (bytes.length >= 4 && bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) {
      return Promise.reject(
        new Error('检测到旧版加密/二进制 .xls 文件，请在 Excel 或 WPS 中「另存为 .xlsx 或 .csv」后再导入，或直接复制内容到「文本识别」页签。')
      );
    }

    var text = decodeBytesSmart(bytes);
    var grid = [];
    var fmt = /\.csv$/i.test(fileName || '') ? 'CSV 表格' : 'Excel (.xls)';
    if (/<table\b/i.test(text) && /<tr\b/i.test(text)) {
      grid = parseHtmlTableToGrid(text);
    } else if (/<Workbook\b/i.test(text) && /<Row\b/i.test(text)) {
      grid = parseSpreadsheetMlToGrid(text);
    } else {
      grid = parseCsvToGrid(text);
    }

    var clockMap = Object.create(null);
    var courses = parseGridToCourses(grid, clockMap);
    if (courses.length === 0) {
      courses = parseTextToCourses(text);
    }
    var finalized = finalizeParsedCourses(courses);
    return Promise.resolve({
      format: fmt,
      courses: finalized,
      periodsInfo: resolveImportedPeriods(clockMap, finalized),
      rawText: text
    });
  }

  // ==================== 纯前端 PDF 解析（支持 FlateDecode + ObjStm + UCS2/UTF16BE + ToUnicode CMap + 坐标表结构） ====================
  function bytesToLatin1(bytes) {
    var parts = [];
    var chunk = 16384;
    for (var i = 0; i < bytes.length; i += chunk) {
      var sub = bytes.subarray(i, Math.min(bytes.length, i + chunk));
      parts.push(String.fromCharCode.apply(null, sub));
    }
    return parts.join('');
  }

  function hexToUnicodeString(hex) {
    var clean = String(hex || '').replace(/\s+/g, '');
    if (clean.length % 2 === 1) clean += '0';
    if (clean.length >= 4 && clean.length % 4 === 0) {
      var u16 = '';
      for (var i = 0; i < clean.length; i += 4) {
        var code = parseInt(clean.slice(i, i + 4), 16);
        if (code > 0) u16 += String.fromCharCode(code);
      }
      return u16;
    }
    var asc = '';
    for (var j = 0; j < clean.length; j += 2) {
      asc += String.fromCharCode(parseInt(clean.slice(j, j + 2), 16));
    }
    return asc;
  }

  function parseToUnicodeCMap(cmapText, cmapOut) {
    if (!cmapText || (cmapText.indexOf('beginbfchar') === -1 && cmapText.indexOf('beginbfrange') === -1)) {
      return;
    }
    var charBlocks = cmapText.match(/beginbfchar([\s\S]*?)endbfchar/g) || [];
    for (var i = 0; i < charBlocks.length; i++) {
      var re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
      var m;
      while ((m = re.exec(charBlocks[i])) !== null) {
        cmapOut[m[1].toUpperCase()] = hexToUnicodeString(m[2]);
      }
    }
    var rangeBlocks = cmapText.match(/beginbfrange([\s\S]*?)endbfrange/g) || [];
    for (var j = 0; j < rangeBlocks.length; j++) {
      // 数组形式：<srcLo> <srcHi> [<dst0> <dst1> ...]
      var arrRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([\s\S]*?)\]/g;
      var am;
      while ((am = arrRe.exec(rangeBlocks[j])) !== null) {
        var aStart = parseInt(am[1], 16);
        var aEnd = parseInt(am[2], 16);
        var aKeyLen = am[1].length;
        var dstHexes = am[3].match(/<([0-9a-fA-F]+)>/g) || [];
        var aLimit = Math.min(aEnd, aStart + dstHexes.length - 1, aStart + 2048);
        for (var ac = aStart; ac <= aLimit; ac++) {
          var aKey = ac.toString(16).toUpperCase();
          while (aKey.length < aKeyLen) aKey = '0' + aKey;
          cmapOut[aKey] = hexToUnicodeString(dstHexes[ac - aStart].slice(1, -1));
        }
      }
      // 区间递增形式：<srcLo> <srcHi> <dstStart>
      var re2 = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
      var m2;
      while ((m2 = re2.exec(rangeBlocks[j])) !== null) {
        var startCode = parseInt(m2[1], 16);
        var endCode = parseInt(m2[2], 16);
        var dstHex = m2[3];
        var dstStart = parseInt(dstHex, 16);
        var keyLen = m2[1].length;
        var limit = Math.min(endCode, startCode + 2048);
        for (var code = startCode; code <= limit; code++) {
          var key = code.toString(16).toUpperCase();
          while (key.length < keyLen) key = '0' + key;
          cmapOut[key] = String.fromCharCode(dstStart + (code - startCode));
        }
      }
    }
  }

  function unescapePdfLiteralBytes(raw) {
    var bytes = [];
    for (var i = 0; i < raw.length; i++) {
      var ch = raw[i];
      if (ch === '\\' && i + 1 < raw.length) {
        var nx = raw[i + 1];
        if (nx === 'n') { bytes.push(10); i += 1; }
        else if (nx === 'r') { bytes.push(13); i += 1; }
        else if (nx === 't') { bytes.push(9); i += 1; }
        else if (nx === 'b') { bytes.push(8); i += 1; }
        else if (nx === 'f') { bytes.push(12); i += 1; }
        else if (nx === '(' || nx === ')' || nx === '\\') { bytes.push(nx.charCodeAt(0)); i += 1; }
        else if (/[0-7]/.test(nx)) {
          var oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)[0];
          bytes.push(parseInt(oct, 8) & 0xFF);
          i += oct.length;
        } else if (nx === '\r' || nx === '\n') {
          i += (nx === '\r' && raw[i + 2] === '\n') ? 2 : 1;
        } else {
          bytes.push(nx.charCodeAt(0) & 0xFF);
          i += 1;
        }
      } else {
        bytes.push(ch.charCodeAt(0) & 0xFF);
      }
    }
    return new Uint8Array(bytes);
  }

  function hexStringToBytes(hex) {
    var clean = String(hex || '').replace(/\s+/g, '');
    if (!clean) return new Uint8Array(0);
    if (clean.length % 2 === 1) clean += '0';
    var out = new Uint8Array(clean.length / 2);
    for (var i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    return out;
  }

  function decodeUtf16BEBytes(bytes, startIdx) {
    var out = '';
    for (var i = startIdx || 0; i + 1 < bytes.length; i += 2) {
      var code = (bytes[i] << 8) | bytes[i + 1];
      if (code > 0) out += String.fromCharCode(code);
    }
    return out;
  }

  function decodeBytesWithCMap(bytes, cmap) {
    if (!cmap || !bytes || bytes.length === 0) return null;
    var out = '';
    var matchedAny = false;
    var i = 0;
    while (i < bytes.length) {
      if (i + 1 < bytes.length) {
        var h4 = pad2Hex(bytes[i]) + pad2Hex(bytes[i + 1]);
        if (cmap[h4] !== undefined) {
          out += cmap[h4];
          matchedAny = true;
          i += 2;
          continue;
        }
      }
      var h2 = pad2Hex(bytes[i]);
      if (cmap[h2] !== undefined) {
        out += cmap[h2];
        matchedAny = true;
        i += 1;
        continue;
      }
      if (bytes[i] >= 0x20 && bytes[i] <= 0x7E) {
        out += String.fromCharCode(bytes[i]);
      }
      i += 1;
    }
    return matchedAny ? out : null;
  }

  function pad2Hex(b) {
    var s = (b & 0xFF).toString(16).toUpperCase();
    return s.length < 2 ? '0' + s : s;
  }

  function looksLikeUtf16BE(bytes, pdfHasUcs2Font) {
    if (!bytes || bytes.length < 2 || bytes.length % 2 !== 0) return false;
    var pairs = bytes.length / 2;
    var nullAscii = 0;
    var cjkOrPunct = 0;
    var pureAscii = true;
    for (var b = 0; b < bytes.length; b++) {
      if (bytes[b] < 0x09 || bytes[b] > 0x7E || (bytes[b] > 0x0D && bytes[b] < 0x20)) {
        pureAscii = false;
        break;
      }
    }
    for (var i = 0; i < bytes.length; i += 2) {
      var hi = bytes[i];
      var lo = bytes[i + 1];
      if (hi === 0x00 && ((lo >= 0x20 && lo <= 0x7E) || lo === 0x09 || lo === 0x0A)) {
        nullAscii += 1;
      } else {
        var code = (hi << 8) | lo;
        if (
          (code >= 0x2000 && code <= 0x27BF) ||
          (code >= 0x3000 && code <= 0x9FFF) ||
          (code >= 0xFF00 && code <= 0xFFEF)
        ) {
          cjkOrPunct += 1;
        }
      }
    }
    if (nullAscii > 0 && (nullAscii + cjkOrPunct) >= Math.ceil(pairs * 0.5)) {
      return true;
    }
    if (pdfHasUcs2Font && !pureAscii && cjkOrPunct > 0 && (nullAscii + cjkOrPunct) >= Math.ceil(pairs * 0.5)) {
      return true;
    }
    return false;
  }

  function decodePdfBytes(bytes, fontInfo, globalCmap, isHex, pdfHasUcs2Font, hasGlobalCmap) {
    if (!bytes || bytes.length === 0) return '';
    // 1. 显式 UTF-16BE BOM (\xFE\xFF)
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
      return decodeUtf16BEBytes(bytes, 2);
    }
    // 2. 字体声明为 UniGB-UCS2-H / UniCNS-UCS2-H / UTF16BE 等双字节 Unicode 编码
    if (fontInfo && fontInfo.encoding === 'utf16be') {
      return decodeUtf16BEBytes(bytes, 0);
    }
    // 3. 字体专属 ToUnicode CMap
    if (fontInfo && fontInfo.hasCmap) {
      var mapped = decodeBytesWithCMap(bytes, fontInfo.cmap);
      if (mapped !== null) return mapped;
    }
    // 4. 全局 CMap（用于十六进制字形流或未匹配到字体名的流；使用外部预计算的 hasGlobalCmap 避免每片段 Object.keys 扫描）
    var canUseGlobal = hasGlobalCmap !== undefined
      ? Boolean(hasGlobalCmap)
      : Boolean(globalCmap && Object.keys(globalCmap).length > 0);
    if (canUseGlobal && globalCmap && (isHex || !fontInfo)) {
      var gMapped = decodeBytesWithCMap(bytes, globalCmap);
      if (gMapped !== null) return gMapped;
    }
    // 5. 自动嗅探无 BOM 的 UTF-16BE（典型特征：\x00 + ASCII 或 UCS2 字体）
    if (looksLikeUtf16BE(bytes, pdfHasUcs2Font)) {
      return decodeUtf16BEBytes(bytes, 0);
    }
    // 6. 常规 UTF-8 / GBK / Latin-1 回退（去除 NUL 控制符避免乱码框）
    return decodeBytesSmart(bytes).replace(/\u0000/g, '');
  }

  function isPdfUcs2FontDict(dictStr) {
    if (!dictStr) return false;
    return /\/(?:Encoding|BaseFont)\s*\/[^\s\/\]>()]*(?:UCS2|UTF16)/i.test(dictStr);
  }

  function extractPdfBalancedDict(str, startIdx) {
    if (startIdx < 0 || str.slice(startIdx, startIdx + 2) !== '<<') return '';
    var depth = 0;
    var i = startIdx;
    while (i < str.length) {
      if (str[i] === '(') {
        i += 1;
        var pDepth = 1;
        while (i < str.length && pDepth > 0) {
          if (str[i] === '\\') { i += 2; continue; }
          if (str[i] === '(') pDepth += 1;
          else if (str[i] === ')') pDepth -= 1;
          i += 1;
        }
        continue;
      }
      if (str[i] === '<' && str[i + 1] === '<') {
        depth += 1;
        i += 2;
        continue;
      }
      if (str[i] === '>' && str[i + 1] === '>') {
        depth -= 1;
        i += 2;
        if (depth === 0) return str.slice(startIdx, i);
        continue;
      }
      i += 1;
    }
    return str.slice(startIdx);
  }

  function parsePdfObjectsAsync(bytes, rawStr) {
    var objects = Object.create(null);
    var streamTasks = [];
    var objRe = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g;
    var pos = 0;

    while (pos < rawStr.length) {
      objRe.lastIndex = pos;
      var m = objRe.exec(rawStr);
      if (!m) break;
      var objNum = parseInt(m[1], 10);
      var bodyStart = m.index + m[0].length;
      var endObjIdx = rawStr.indexOf('endobj', bodyStart);
      if (endObjIdx === -1) break;

      var streamRel = rawStr.indexOf('stream', bodyStart);
      var hasStream = streamRel !== -1 && streamRel < endObjIdx;
      var dictStr = '';
      var objRec = {
        num: objNum,
        dict: '',
        textStream: ''
      };

      if (hasStream) {
        dictStr = rawStr.slice(bodyStart, streamRel).trim();
        var dataStart = streamRel + 6;
        if (rawStr[dataStart] === '\r' && rawStr[dataStart + 1] === '\n') dataStart += 2;
        else if (rawStr[dataStart] === '\n' || rawStr[dataStart] === '\r') dataStart += 1;

        var lenM = dictStr.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)\b/);
        var endStreamIdx = -1;
        if (lenM) {
          var declaredLen = parseInt(lenM[1], 10);
          var candEnd = dataStart + declaredLen;
          if (candEnd >= dataStart && candEnd <= bytes.length) {
            var nearEnd = rawStr.indexOf('endstream', candEnd);
            if (nearEnd !== -1 && nearEnd - candEnd <= 16) {
              endStreamIdx = nearEnd;
            }
          }
        }
        if (endStreamIdx === -1) {
          endStreamIdx = rawStr.indexOf('endstream', dataStart);
        }
        if (endStreamIdx === -1) break;

        var dataEnd = endStreamIdx;
        while (dataEnd > dataStart && (rawStr[dataEnd - 1] === '\n' || rawStr[dataEnd - 1] === '\r')) {
          dataEnd -= 1;
        }
        var realEndObj = rawStr.indexOf('endobj', endStreamIdx + 9);
        pos = realEndObj !== -1 ? realEndObj + 6 : endStreamIdx + 9;

        objRec.dict = dictStr;
        // 跳过内嵌二进制字体与图片流，避免解压及 Latin1 转换引发峰值内存暴涨（保留 Form XObject 与 BT 回退流）
        if (!PDF_BINARY_STREAM_RE.test(dictStr)) {
          var isFlate = /\/FlateDecode\b/.test(dictStr);
          var slice = bytes.subarray(dataStart, dataEnd);
          (function (rec, sl, flate) {
            if (flate && sl.length > 2) {
              streamTasks.push(
                inflateBytes(sl, 'deflate')
                  .catch(function () { return inflateBytes(sl, 'deflate-raw'); })
                  .then(function (out) { rec.textStream = bytesToLatin1(out); })
                  .catch(function () { rec.textStream = ''; })
              );
            } else if (sl.length <= MAX_INFLATE_BYTES) {
              rec.textStream = bytesToLatin1(sl);
            }
          })(objRec, slice, isFlate);
        }
      } else {
        objRec.dict = rawStr.slice(bodyStart, endObjIdx).trim();
        pos = endObjIdx + 6;
      }

      objects[objNum] = objRec;
    }

    return Promise.all(streamTasks).then(function () {
      // 展开 PDF 1.5+ /ObjStm 压缩对象流（Chrome/WPS/Word 导出 PDF 常用）
      var keys = Object.keys(objects);
      for (var i = 0; i < keys.length; i++) {
        var o = objects[keys[i]];
        if (!o || !o.textStream || !/\/Type\s*\/ObjStm\b/.test(o.dict)) continue;
        var nM = o.dict.match(/\/N\s+(\d+)/);
        var firstM = o.dict.match(/\/First\s+(\d+)/);
        if (!nM || !firstM) continue;
        var count = Math.min(2000, parseInt(nM[1], 10) || 0);
        var first = parseInt(firstM[1], 10) || 0;
        if (count <= 0 || first <= 0 || first > o.textStream.length) continue;
        var headerNums = o.textStream.slice(0, first).trim().split(/\s+/);
        var pairs = [];
        for (var p = 0; p < count && p * 2 + 1 < headerNums.length; p++) {
          pairs.push({
            num: parseInt(headerNums[p * 2], 10),
            off: parseInt(headerNums[p * 2 + 1], 10)
          });
        }
        for (var k = 0; k < pairs.length; k++) {
          var sOff = first + pairs[k].off;
          var eOff = k + 1 < pairs.length ? (first + pairs[k + 1].off) : o.textStream.length;
          if (sOff >= first && eOff > sOff && !objects[pairs[k].num]) {
            objects[pairs[k].num] = {
              num: pairs[k].num,
              dict: o.textStream.slice(sOff, eOff).trim(),
              textStream: ''
            };
          }
        }
      }
      return objects;
    });
  }

  function getParsedCMapForObj(objects, objNum, cmapCache) {
    var key = String(objNum);
    if (cmapCache && Object.prototype.hasOwnProperty.call(cmapCache, key)) {
      return cmapCache[key];
    }
    var obj = objects[objNum];
    var map = Object.create(null);
    var hasCmap = false;
    if (obj && obj.textStream) {
      parseToUnicodeCMap(obj.textStream, map);
      hasCmap = Object.keys(map).length > 0;
    }
    var entry = { cmap: map, hasCmap: hasCmap };
    if (cmapCache) cmapCache[key] = entry;
    return entry;
  }

  function mergeCMapInto(srcMap, targetMap) {
    if (!srcMap || !targetMap) return;
    var keys = Object.keys(srcMap);
    for (var i = 0; i < keys.length; i++) {
      targetMap[keys[i]] = srcMap[keys[i]];
    }
  }

  function resolvePdfFontTable(objects, resDictStr, globalCmap, cmapCache) {
    var fontTable = Object.create(null);
    if (!resDictStr) return fontTable;
    var fontPos = resDictStr.indexOf('/Font');
    if (fontPos === -1) return fontTable;
    var afterFont = resDictStr.slice(fontPos + 5).trim();
    var fontDictStr = '';
    if (afterFont.indexOf('<<') === 0) {
      fontDictStr = extractPdfBalancedDict(afterFont, 0);
    } else {
      var fRefM = afterFont.match(/^(\d+)\s+\d+\s+R\b/);
      if (fRefM && objects[fRefM[1]]) {
        fontDictStr = objects[fRefM[1]].dict || '';
      }
    }
    if (!fontDictStr) return fontTable;

    var localCmapCache = cmapCache || Object.create(null);
    var entryRe = /\/([^\s\/\]><()]+)\s+(\d+)\s+\d+\s+R\b/g;
    var em;
    while ((em = entryRe.exec(fontDictStr)) !== null) {
      var fName = em[1];
      var fObj = objects[em[2]];
      if (!fObj) continue;
      var fDict = fObj.dict || '';
      var fCmap = Object.create(null);
      var hasCmap = false;
      var tuM = fDict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R\b/);
      if (tuM && objects[tuM[1]] && objects[tuM[1]].textStream) {
        var tuObjNum = tuM[1];
        var wasCached = Object.prototype.hasOwnProperty.call(localCmapCache, String(tuObjNum));
        var cached = getParsedCMapForObj(objects, tuObjNum, localCmapCache);
        fCmap = cached.cmap;
        hasCmap = cached.hasCmap;
        if (!wasCached && hasCmap && globalCmap) {
          mergeCMapInto(fCmap, globalCmap);
        }
      }
      fontTable[fName] = {
        encoding: isPdfUcs2FontDict(fDict) ? 'utf16be' : 'auto',
        cmap: fCmap,
        hasCmap: hasCmap
      };
    }
    return fontTable;
  }

  function resolvePdfResourcesDict(objects, dictStr) {
    if (!dictStr) return '';
    var rPos = dictStr.indexOf('/Resources');
    if (rPos === -1) return '';
    var after = dictStr.slice(rPos + 10).trim();
    if (after.indexOf('<<') === 0) {
      return extractPdfBalancedDict(after, 0);
    }
    var refM = after.match(/^(\d+)\s+\d+\s+R\b/);
    if (refM && objects[refM[1]]) {
      return objects[refM[1]].dict || '';
    }
    return '';
  }

  function parsePdfMediaBox(dictStr) {
    var m = String(dictStr || '').match(/\/MediaBox\s*\[\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\]/);
    if (!m) return null;
    return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), parseFloat(m[4])];
  }

  function collectPdfPages(objects, globalCmap, cmapCache) {
    var pageNodes = [];
    var visited = Object.create(null);

    function walkNode(objNum, inheritedRes, inheritedBox, inheritedRot, depth) {
      if (depth > 32 || visited[objNum] || !objects[objNum]) return;
      visited[objNum] = true;
      var dict = objects[objNum].dict || '';
      var resDict = resolvePdfResourcesDict(objects, dict) || inheritedRes;
      var box = parsePdfMediaBox(dict) || inheritedBox;
      var rotM = dict.match(/\/Rotate\s+(-?\d+)/);
      var rot = rotM ? (((parseInt(rotM[1], 10) % 360) + 360) % 360) : inheritedRot;

      if (/\/Type\s*\/Pages\b/.test(dict)) {
        var kidsM = dict.match(/\/Kids\s*\[([\s\S]*?)\]/);
        if (kidsM) {
          var kRe = /(\d+)\s+\d+\s+R\b/g;
          var km;
          while ((km = kRe.exec(kidsM[1])) !== null) {
            walkNode(parseInt(km[1], 10), resDict, box, rot, depth + 1);
          }
        }
        return;
      }

      if (/\/Type\s*\/Page(?![A-Za-z])/.test(dict)) {
        pageNodes.push({
          obj: objects[objNum],
          resDict: resDict,
          mediaBox: box || [0, 0, 595, 842],
          rotate: rot || 0
        });
      }
    }

    var allKeys = Object.keys(objects);
    var rootPagesNum = -1;
    for (var i = 0; i < allKeys.length; i++) {
      var o = objects[allKeys[i]];
      if (o && /\/Type\s*\/Catalog\b/.test(o.dict)) {
        var pm = o.dict.match(/\/Pages\s+(\d+)\s+\d+\s+R\b/);
        if (pm) {
          rootPagesNum = parseInt(pm[1], 10);
          break;
        }
      }
    }
    if (rootPagesNum > 0 && objects[rootPagesNum]) {
      walkNode(rootPagesNum, '', null, 0, 0);
    }

    if (pageNodes.length === 0) {
      var nums = allKeys.map(function (k) { return parseInt(k, 10); }).sort(function (a, b) { return a - b; });
      for (var j = 0; j < nums.length; j++) {
        var pObj = objects[nums[j]];
        if (pObj && /\/Type\s*\/Page(?![A-Za-z])/.test(pObj.dict)) {
          var pRotM = pObj.dict.match(/\/Rotate\s+(-?\d+)/);
          pageNodes.push({
            obj: pObj,
            resDict: resolvePdfResourcesDict(objects, pObj.dict),
            mediaBox: parsePdfMediaBox(pObj.dict) || [0, 0, 595, 842],
            rotate: pRotM ? (((parseInt(pRotM[1], 10) % 360) + 360) % 360) : 0
          });
        }
      }
    }

    var pages = [];
    for (var p = 0; p < pageNodes.length; p++) {
      var pn = pageNodes[p];
      var pDict = pn.obj.dict || '';
      var streamParts = [];
      var cPos = pDict.indexOf('/Contents');
      if (cPos !== -1) {
        var cAfter = pDict.slice(cPos + 9).trim();
        if (cAfter[0] === '[') {
          var cEnd = cAfter.indexOf(']');
          if (cEnd !== -1) {
            var arrStr = cAfter.slice(1, cEnd);
            var refRe = /(\d+)\s+\d+\s+R\b/g;
            var rm;
            while ((rm = refRe.exec(arrStr)) !== null) {
              var co = objects[rm[1]];
              if (co && co.textStream) streamParts.push(co.textStream);
            }
          }
        } else {
          var singleM = cAfter.match(/^(\d+)\s+\d+\s+R\b/);
          if (singleM && objects[singleM[1]] && objects[singleM[1]].textStream) {
            streamParts.push(objects[singleM[1]].textStream);
          }
        }
      }
      pages.push({
        pageIndex: p,
        content: streamParts.join('\n'),
        fonts: resolvePdfFontTable(objects, pn.resDict, globalCmap, cmapCache),
        mediaBox: pn.mediaBox,
        rotate: pn.rotate
      });
    }
    return pages;
  }

  function pdfMulMatrix(m1, m2) {
    return [
      m1[0] * m2[0] + m1[1] * m2[2],
      m1[0] * m2[1] + m1[1] * m2[3],
      m1[2] * m2[0] + m1[3] * m2[2],
      m1[2] * m2[1] + m1[3] * m2[3],
      m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
      m1[4] * m2[1] + m1[5] * m2[3] + m2[5]
    ];
  }

  function pdfApplyPoint(x, y, mat, mediaBox, rotate) {
    var px = mat[0] * x + mat[2] * y + mat[4];
    var py = mat[1] * x + mat[3] * y + mat[5];
    var x0 = mediaBox ? mediaBox[0] : 0;
    var y0 = mediaBox ? mediaBox[1] : 0;
    var x1 = mediaBox ? mediaBox[2] : 595;
    var y1 = mediaBox ? mediaBox[3] : 842;
    if (rotate === 90) {
      return { x: py - y0, y: x1 - px };
    }
    if (rotate === 270) {
      return { x: y1 - py, y: px - x0 };
    }
    if (rotate === 180) {
      return { x: x1 - px, y: y1 - py };
    }
    return { x: px, y: py };
  }

  function extractPdfPageLayout(pageInfo, globalCmap, pdfHasUcs2Font, hasGlobalCmap) {
    var content = pageInfo.content || '';
    var fonts = pageInfo.fonts || Object.create(null);
    var mediaBox = pageInfo.mediaBox || [0, 0, 595, 842];
    var rotate = pageInfo.rotate || 0;
    var resolvedHasGlobalCmap = hasGlobalCmap !== undefined
      ? Boolean(hasGlobalCmap)
      : Boolean(globalCmap && Object.keys(globalCmap).length > 0);

    var items = [];
    var rects = [];
    var stack = [];
    var ctm = [1, 0, 0, 1, 0, 0];
    var fontName = '';
    var fontSize = 0;
    var renderMode = 0;
    var tm = [1, 0, 0, 1, 0, 0];
    var tlm = [1, 0, 0, 1, 0, 0];
    var tl = 0;
    var inText = false;
    var operands = [];

    function readLiteral(str, start) {
      var depth = 1;
      var k = start + 1;
      while (k < str.length && depth > 0) {
        if (str[k] === '\\') { k += 2; continue; }
        if (str[k] === '(') depth += 1;
        else if (str[k] === ')') depth -= 1;
        k += 1;
      }
      return { bytes: unescapePdfLiteralBytes(str.slice(start + 1, k - 1)), next: k };
    }

    function readHex(str, start) {
      var closeIdx = str.indexOf('>', start + 1);
      if (closeIdx === -1) return { bytes: new Uint8Array(0), next: str.length };
      return { bytes: hexStringToBytes(str.slice(start + 1, closeIdx)), next: closeIdx + 1 };
    }

    function emitText(textStr) {
      var cleaned = String(textStr || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
      if (!cleaned.trim()) return;
      var combined = pdfMulMatrix(tm, ctm);
      var pt = pdfApplyPoint(0, 0, combined, mediaBox, rotate);
      var scaleY = Math.hypot(combined[2], combined[3]) || 1;
      var effSize = Math.abs(fontSize) * scaleY;
      items.push({
        page: pageInfo.pageIndex,
        x: pt.x,
        y: pt.y,
        text: cleaned,
        fontSize: effSize,
        isBold: renderMode === 2
      });
    }

    function numOp(idx) {
      var v = operands[idx];
      return v && v.type === 'num' ? v.val : 0;
    }

    function execOp(op) {
      if (op === 'q') {
        if (stack.length < 64) {
          stack.push({ ctm: ctm.slice(), fontName: fontName, fontSize: fontSize, renderMode: renderMode });
        }
      } else if (op === 'Q') {
        if (stack.length > 0) {
          var prev = stack.pop();
          ctm = prev.ctm;
          fontName = prev.fontName;
          fontSize = prev.fontSize;
          renderMode = prev.renderMode;
        }
      } else if (op === 'cm' && operands.length >= 6) {
        var cmM = [numOp(0), numOp(1), numOp(2), numOp(3), numOp(4), numOp(5)];
        ctm = pdfMulMatrix(cmM, ctm);
      } else if (op === 're' && operands.length >= 4) {
        var rx = numOp(0);
        var ry = numOp(1);
        var rw = numOp(2);
        var rh = numOp(3);
        var p1 = pdfApplyPoint(rx, ry, ctm, mediaBox, rotate);
        var p2 = pdfApplyPoint(rx + rw, ry + rh, ctm, mediaBox, rotate);
        rects.push({
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          w: Math.abs(p2.x - p1.x),
          h: Math.abs(p2.y - p1.y)
        });
      } else if (op === 'BT') {
        inText = true;
        tm = [1, 0, 0, 1, 0, 0];
        tlm = [1, 0, 0, 1, 0, 0];
      } else if (op === 'ET') {
        inText = false;
      } else if (op === 'Tf' && operands.length >= 2) {
        if (operands[0] && operands[0].type === 'name') fontName = operands[0].val;
        fontSize = numOp(1);
      } else if (op === 'Tr' && operands.length >= 1) {
        renderMode = Math.round(numOp(0));
      } else if (op === 'TL' && operands.length >= 1) {
        tl = numOp(0);
      } else if (op === 'Tm' && operands.length >= 6) {
        tm = [numOp(0), numOp(1), numOp(2), numOp(3), numOp(4), numOp(5)];
        tlm = tm.slice();
      } else if (op === 'Td' && operands.length >= 2) {
        tlm = pdfMulMatrix([1, 0, 0, 1, numOp(0), numOp(1)], tlm);
        tm = tlm.slice();
      } else if (op === 'TD' && operands.length >= 2) {
        tl = -numOp(1);
        tlm = pdfMulMatrix([1, 0, 0, 1, numOp(0), numOp(1)], tlm);
        tm = tlm.slice();
      } else if (op === 'T*') {
        tlm = pdfMulMatrix([1, 0, 0, 1, 0, -tl], tlm);
        tm = tlm.slice();
      } else if (inText && (op === 'Tj' || op === '\'' || op === '"')) {
        if (op === '\'' || op === '"') {
          tlm = pdfMulMatrix([1, 0, 0, 1, 0, -tl], tlm);
          tm = tlm.slice();
        }
        var strOp = operands[operands.length - 1];
        if (strOp && (strOp.type === 'str' || strOp.type === 'hex')) {
          var fInfo = fontName ? fonts[fontName] : null;
          emitText(decodePdfBytes(strOp.bytes, fInfo, globalCmap, strOp.type === 'hex', pdfHasUcs2Font, resolvedHasGlobalCmap));
        }
      } else if (inText && op === 'TJ' && operands.length >= 1) {
        var arrOp = operands[operands.length - 1];
        if (arrOp && arrOp.type === 'arr') {
          var fInfo2 = fontName ? fonts[fontName] : null;
          var joined = '';
          for (var ai = 0; ai < arrOp.items.length; ai++) {
            var it = arrOp.items[ai];
            if (it.type === 'str' || it.type === 'hex') {
              joined += decodePdfBytes(it.bytes, fInfo2, globalCmap, it.type === 'hex', pdfHasUcs2Font, resolvedHasGlobalCmap);
            } else if (it.type === 'num') {
              var spaceThresh = (fInfo2 && fInfo2.encoding === 'utf16be') ? -600 : -240;
              if (it.val <= spaceThresh && joined && !/\s$/.test(joined)) {
                joined += ' ';
              }
            }
          }
          emitText(joined);
        }
      }
      operands = [];
    }

    var i = 0;
    var len = content.length;
    while (i < len) {
      var ch = content[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\0') {
        i += 1;
        continue;
      }
      if (ch === '%') {
        var nl = content.indexOf('\n', i);
        i = nl === -1 ? len : nl + 1;
        continue;
      }
      if (ch === '(') {
        var lit = readLiteral(content, i);
        operands.push({ type: 'str', bytes: lit.bytes });
        i = lit.next;
        continue;
      }
      if (ch === '<') {
        if (content[i + 1] === '<') {
          var dictEnd = extractPdfBalancedDict(content, i);
          i += Math.max(2, dictEnd.length);
          continue;
        }
        var hx = readHex(content, i);
        operands.push({ type: 'hex', bytes: hx.bytes });
        i = hx.next;
        continue;
      }
      if (ch === '[') {
        i += 1;
        var arrItems = [];
        while (i < len) {
          var ac = content[i];
          if (ac === ' ' || ac === '\t' || ac === '\r' || ac === '\n' || ac === '\f') { i += 1; continue; }
          if (ac === ']') { i += 1; break; }
          if (ac === '(') {
            var al = readLiteral(content, i);
            arrItems.push({ type: 'str', bytes: al.bytes });
            i = al.next;
          } else if (ac === '<' && content[i + 1] !== '<') {
            var ah = readHex(content, i);
            arrItems.push({ type: 'hex', bytes: ah.bytes });
            i = ah.next;
          } else {
            var ns = i;
            while (i < len && !/[\s\[\]()<>\/]/.test(content[i])) i += 1;
            var rawN = content.slice(ns, i);
            var nv = parseFloat(rawN);
            if (!isNaN(nv)) arrItems.push({ type: 'num', val: nv });
            if (i === ns) i += 1;
          }
        }
        operands.push({ type: 'arr', items: arrItems });
        continue;
      }
      if (ch === '/') {
        i += 1;
        var nameStart = i;
        while (i < len && !/[\s\[\]()<>\/%]/.test(content[i])) i += 1;
        operands.push({ type: 'name', val: content.slice(nameStart, i) });
        continue;
      }
      if (ch === '\'' || ch === '"') {
        i += 1;
        execOp(ch);
        continue;
      }
      var tokStart = i;
      while (i < len && !/[\s\[\]()<>\/%]/.test(content[i])) i += 1;
      var tok = content.slice(tokStart, i);
      if (!tok) {
        i += 1;
        continue;
      }
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(tok)) {
        operands.push({ type: 'num', val: parseFloat(tok) });
      } else {
        execOp(tok);
      }
    }

    return { items: items, rects: rects };
  }

  function joinWrappedPdfLines(lines) {
    var out = '';
    for (var i = 0; i < lines.length; i++) {
      var seg = String(lines[i] || '').trim();
      if (!seg) continue;
      if (!out) {
        out = seg;
        continue;
      }
      var lastCh = out[out.length - 1];
      var firstCh = seg[0];
      // 仅当两段连接处均为英文字母且非连字符续行时补空格（避免把折行的中文/数字/编号拆散）
      if (/[A-Za-z]/.test(lastCh) && /[A-Za-z]/.test(firstCh)) {
        out += ' ' + seg;
      } else {
        out += seg;
      }
    }
    return out;
  }

  function buildCleanPdfRawText(pageLayouts) {
    var allLines = [];
    for (var p = 0; p < pageLayouts.length; p++) {
      var items = pageLayouts[p].items || [];
      if (items.length === 0) continue;
      var sorted = items.slice().sort(function (a, b) {
        if (Math.abs(b.y - a.y) > 2.5) return b.y - a.y;
        return a.x - b.x;
      });
      var rows = [];
      for (var i = 0; i < sorted.length; i++) {
        var it = sorted[i];
        var lastRow = rows.length > 0 ? rows[rows.length - 1] : null;
        if (lastRow && Math.abs(lastRow.y - it.y) <= 2.5) {
          lastRow.items.push(it);
        } else {
          rows.push({ y: it.y, items: [it] });
        }
      }
      for (var r = 0; r < rows.length; r++) {
        rows[r].items.sort(function (a, b) { return a.x - b.x; });
        var lineText = rows[r].items.map(function (x) { return x.text.trim(); }).filter(Boolean).join(' ');
        if (lineText) allLines.push(lineText);
      }
    }
    return allLines.join('\n').trim();
  }

  function isPdfChromeOrFooterLine(text) {
    var t = String(text || '').trim();
    if (!t) return true;
    if (/^(?:打印时间|制表时间|教务处|其他课程\s*[：:]|备注\s*[：:]|说明\s*[：:]|注\s*[：:])/.test(t)) return true;
    if (/^[★☆▲◆■〇●◇△]\s*[：:]/.test(t)) return true;
    return false;
  }

  function extractClockPairFromText(text) {
    var range = parseCustomTimeRange(text);
    if (range.customStart && range.customEnd) {
      return { start: range.customStart, end: range.customEnd };
    }
    var matches = String(text || '').match(/\b\d{1,2}:\d{2}\b/g);
    if (matches && matches.length >= 2) {
      var s = parseSingleClock(matches[0]);
      var e = parseSingleClock(matches[1]);
      if (s && e && e > s) return { start: s, end: e };
    }
    return null;
  }

  function assignClockSpanToMap(clockMap, sp, ep, startHHMM, endHHMM) {
    if (!clockMap || !startHHMM || !endHHMM || endHHMM <= startHHMM) return;
    if (sp === ep) {
      if (sp >= 1 && sp <= 12) clockMap[sp] = { start: startHHMM, end: endHHMM };
      return;
    }
    if (sp >= 1 && ep > sp && ep <= 12) {
      if (TT.store && typeof TT.store.splitClockSpanToPeriods === 'function') {
        var segs = TT.store.splitClockSpanToPeriods(sp, ep, startHHMM, endHHMM);
        if (segs) {
          for (var i = 0; i < segs.length; i++) {
            if (!clockMap[segs[i].n]) {
              clockMap[segs[i].n] = { start: segs[i].start, end: segs[i].end };
            }
          }
        }
      }
    }
  }

  // 从导入文件名或课表表头智能识别学年学期（如 2026-2027学年第2学期、(2026-2027-2)、大二下 等）
  function detectAcademicTermHint(rawText, fileName) {
    var sources = [String(fileName || ''), String(rawText || '').slice(0, 1200)];
    var yearStart = 0;
    var yearEnd = 0;
    var half = 0;
    var detectedTermKey = '';

    for (var s = 0; s < sources.length; s++) {
      var str = sources[s];
      if (!str) continue;
      if (!detectedTermKey) {
        var gradeM = str.match(/(大[一二三四五][上下]|研[一二三][上下])/);
        if (gradeM && TT.store && typeof TT.store.findTermKeyByLabel === 'function') {
          detectedTermKey = TT.store.findTermKeyByLabel(gradeM[1]) || '';
        }
      }
      if (!yearStart || !half) {
        var mFull = str.match(/(20\d{2})\s*[-–—~]\s*(20\d{2})\s*学?年?\s*第?\s*([12一二])\s*学?期/);
        if (mFull) {
          yearStart = parseInt(mFull[1], 10);
          yearEnd = parseInt(mFull[2], 10);
          half = (mFull[3] === '2' || mFull[3] === '二') ? 2 : 1;
        }
      }
      if (!yearStart || !half) {
        var mDash = str.match(/(20\d{2})\s*[-–—]\s*(20\d{2})\s*[-–—]\s*([12])(?:\D|$)/);
        if (mDash) {
          yearStart = parseInt(mDash[1], 10);
          yearEnd = parseInt(mDash[2], 10);
          half = parseInt(mDash[3], 10);
        }
      }
      if (!yearStart || !half) {
        var mSeason = str.match(/(20\d{2})\s*年?\s*(秋|春)季?学期/);
        if (mSeason) {
          var sy = parseInt(mSeason[1], 10);
          if (mSeason[2] === '秋') {
            yearStart = sy;
            yearEnd = sy + 1;
            half = 1;
          } else {
            yearStart = sy - 1;
            yearEnd = sy;
            half = 2;
          }
        }
      }
    }

    if (!yearStart && !half && !detectedTermKey) return null;
    var displayParts = [];
    if (yearStart && half) {
      displayParts.push(yearStart + '-' + (yearEnd || (yearStart + 1)) + ' 第' + half + '学期（' + (half === 1 ? '秋/上' : '春/下') + '）');
    }
    if (detectedTermKey && TT.store && typeof TT.store.getTermCatalogItem === 'function') {
      var cat = TT.store.getTermCatalogItem(detectedTermKey);
      if (cat) displayParts.push(cat.label);
    }
    return {
      academicYearStart: yearStart,
      academicYearEnd: yearEnd || (yearStart ? yearStart + 1 : 0),
      half: half,
      detectedTermKey: detectedTermKey,
      displayText: displayParts.join(' · ')
    };
  }

  function resolveImportedPeriods(clockMap, courses) {
    if (!TT.store) return null;
    var hasExplicitClock = clockMap && Object.keys(clockMap).length > 0;
    if (hasExplicitClock && typeof TT.store.buildPeriodsFromClockMap === 'function') {
      var fromMap = TT.store.buildPeriodsFromClockMap(clockMap);
      if (fromMap && fromMap.changedCount > 0) {
        return fromMap;
      }
      // 若文件已显式提供完整作息且与当前节次一致，则无需再从课程反推
      if (Object.keys(clockMap).length >= 6) return null;
    }
    if (Array.isArray(courses) && courses.length > 0 && typeof TT.store.derivePeriodsFromCourses === 'function') {
      var fromCourses = TT.store.derivePeriodsFromCourses(courses, null, { minCourses: 1 });
      if (fromCourses && fromCourses.changedCount > 0) {
        return fromCourses;
      }
    }
    return null;
  }

  function extractPdfPeriodClockMap(leftItems) {
    var clockMap = Object.create(null);
    if (!leftItems || leftItems.length === 0) return clockMap;
    var sorted = leftItems.slice().sort(function (a, b) {
      if (a.page !== b.page) return a.page - b.page;
      if (Math.abs(b.y - a.y) > 2.5) return b.y - a.y;
      return a.x - b.x;
    });
    var curRange = null;
    var clocks = [];

    function flushPeriod() {
      if (curRange && clocks.length >= 2 && clocks[1] > clocks[0]) {
        assignClockSpanToMap(clockMap, curRange.sp, curRange.ep, clocks[0], clocks[1]);
      }
      clocks = [];
    }

    for (var i = 0; i < sorted.length; i++) {
      var txt = sorted[i].text.trim();
      // 兼容单行同时包含节次与时间范围（如 "第5节 15:00-15:45" 或 "5-6节 15:00-16:40"）
      var inlinePair = extractClockPairFromText(txt);
      var inlinePr = parsePeriodRange(txt);
      if (inlinePair && inlinePr) {
        flushPeriod();
        assignClockSpanToMap(clockMap, inlinePr.startPeriod, inlinePr.endPeriod, inlinePair.start, inlinePair.end);
        curRange = null;
        continue;
      }

      var numM = txt.match(/^第?\s*(\d{1,2})\s*节?$/);
      if (numM) {
        var pn = parseInt(numM[1], 10);
        if (pn >= 1 && pn <= 12) {
          flushPeriod();
          curRange = { sp: pn, ep: pn };
          continue;
        }
      }
      var rangeNumM = txt.match(/^第?\s*(\d{1,2})\s*[-~–—到至,、]\s*第?\s*(\d{1,2})\s*节?$/);
      if (rangeNumM) {
        var spR = parseInt(rangeNumM[1], 10);
        var epR = parseInt(rangeNumM[2], 10);
        if (spR >= 1 && spR <= 12 && epR >= spR && epR <= 12) {
          flushPeriod();
          curRange = { sp: spR, ep: epR };
          continue;
        }
      }
      if (inlinePair && curRange) {
        clocks = [inlinePair.start, inlinePair.end];
        flushPeriod();
        curRange = null;
        continue;
      }
      var singleClock = parseSingleClock(txt);
      if (singleClock && curRange) {
        clocks.push(singleClock);
      }
    }
    flushPeriod();
    return clockMap;
  }

  function extractPdfLegendMap(pageLayouts) {
    var legend = Object.create(null);
    for (var p = 0; p < pageLayouts.length; p++) {
      var items = pageLayouts[p].items || [];
      for (var i = 0; i < items.length; i++) {
        var t = items[i].text.trim();
        if (!/[★☆▲◆■〇●◇△]\s*[：:]/.test(t)) continue;
        var re = /([★☆▲◆■〇●◇△])\s*[：:]\s*([^\s★☆▲◆■〇●◇△]+)/g;
        var m;
        while ((m = re.exec(t)) !== null) {
          legend[m[1]] = m[2];
        }
      }
    }
    return legend;
  }

  function parseStructuredPdfColumn(colLines, day, semEnd, periodClockMap, legendMap) {
    var anchorRe = /^[\(（]\s*第?\s*(\d{1,2})(?:\s*[-~–—到至]\s*(\d{1,2}))?\s*节\s*[\)）]/;
    var anchors = [];
    for (var i = 0; i < colLines.length; i++) {
      if (anchorRe.test(colLines[i].text)) {
        anchors.push(i);
      }
    }
    if (anchors.length === 0) return [];

    // 为每个 (X-Y节) 锚点向前回溯定位完整课程名（支持跨行折行课名与跨页续接）
    var titleStarts = [];
    for (var k = 0; k < anchors.length; k++) {
      var aIdx = anchors[k];
      var minIdx = k > 0 ? anchors[k - 1] + 1 : 0;
      if (aIdx <= minIdx) {
        titleStarts.push(aIdx);
        continue;
      }
      var tEnd = aIdx - 1;
      var tStart = tEnd;
      var titleFontSize = colLines[tEnd].fontSize || 0;
      var titleBold = Boolean(colLines[tEnd].isBold);

      for (var p = tEnd - 1; p >= minIdx && (tEnd - p) < 4; p--) {
        var cur = colLines[p];
        var next = colLines[p + 1];
        var curTxt = cur.text;
        // 字体字号或加粗状态变化，说明已跨回上一门课的详情区
        if (titleFontSize > 0 && cur.fontSize > 0 && Math.abs(cur.fontSize - titleFontSize) > 0.35) break;
        if (titleBold !== Boolean(cur.isBold)) break;
        // 同页行距过大（大于正常课名换行行距），说明已跨回上一门课
        if (cur.page === next.page) {
          var gap = cur.y - next.y;
          var maxTitleGap = Math.max(15.5, (titleFontSize || 9) * 1.75);
          if (gap > maxTitleGap) break;
        }
        // 包含教务详情键值对分隔符，必属上一门课详情尾部
        if (/[\/:：]/.test(curTxt) && /(?:学分|分[:：]|总学时|周学时|学时|考核|考试|选课|教学班|教师|场地|校区|^[:：]\d)/.test(curTxt)) {
          break;
        }
        if (/^[:：]\s*\d/.test(curTxt)) break;
        tStart = p;
      }
      titleStarts.push(tStart);
    }

    var defaultPeriods = TT.store && typeof TT.store.getPeriods === 'function' ? TT.store.getPeriods() : [];
    var courses = [];

    for (var c = 0; c < anchors.length; c++) {
      var anchorIdx = anchors[c];
      var tFrom = titleStarts[c];
      var dEnd = c + 1 < anchors.length ? titleStarts[c + 1] : colLines.length;

      var titleParts = [];
      for (var ti = tFrom; ti < anchorIdx; ti++) {
        titleParts.push(colLines[ti].text);
      }
      var rawTitle = joinWrappedPdfLines(titleParts).trim();
      if (!rawTitle) continue;

      // 提取课程性质角标（★/☆/▲/◆/■ 等）并保持课程主名称干净统一
      var symbolM = rawTitle.match(/([★☆▲◆■〇●◇△]+)\s*$/);
      var symbolNote = '';
      if (symbolM) {
        var symChar = symbolM[1][0];
        var legendLabel = legendMap && legendMap[symChar] ? legendMap[symChar] : '';
        if (legendLabel && legendLabel !== '讲课' && legendLabel !== '理论') {
          symbolNote = legendLabel;
        }
      }
      var cleanName = rawTitle.replace(/[★☆▲◆■〇●◇△]+$/g, '').trim() || rawTitle;

      var detailParts = [];
      for (var di = anchorIdx; di < dEnd; di++) {
        detailParts.push(colLines[di].text);
      }
      var detailStr = joinWrappedPdfLines(detailParts);

      var pm = detailStr.match(anchorRe);
      if (!pm) continue;
      var sp = parseInt(pm[1], 10);
      var ep = pm[2] ? parseInt(pm[2], 10) : sp;
      if (!(sp >= 1 && sp <= 10)) continue;
      if (!(ep >= sp && ep <= 10)) ep = Math.min(10, Math.max(sp, ep));

      // 节次括号后紧跟周次（到第一个 "/" 或 字段标签之前）
      var afterPeriod = detailStr.slice(pm[0].length);
      var slashIdx = afterPeriod.indexOf('/');
      var weekRaw = (slashIdx !== -1 ? afterPeriod.slice(0, slashIdx) : afterPeriod).trim();
      var wInfo = parseWeekSegments(weekRaw, semEnd);

      var locM = detailStr.match(/(?:^|\/)\s*(?:场地|教室|上课地点|地点)\s*[：:]\s*([^/]+)/);
      var location = locM ? locM[1].trim() : '';
      if (/^(?:未排地点|未安排|无|待定|暂未安排|none)$/i.test(location)) {
        location = '';
      }

      var teacherM = detailStr.match(/(?:^|\/)\s*(?:教师|任课教师|授课教师|老师)\s*[：:]\s*([^/]+)/);
      var teacher = teacherM ? teacherM[1].trim() : '';
      if (/^(?:未安排|无|待定)$/i.test(teacher)) teacher = '';

      var creditM = detailStr.match(/(?:^|\/)\s*学分\s*[：:]\s*(\d{1,2}(?:\.\d{1,2})?)/);
      var credits = creditM ? creditM[1] : '';

      var noteM = detailStr.match(/(?:^|\/)\s*(?:选课备注|备注)\s*[：:]\s*([^/]+)/);
      var noteParts = [];
      if (symbolNote) noteParts.push(symbolNote);
      if (noteM && noteM[1].trim() && !/^(?:无|未安排)$/.test(noteM[1].trim())) {
        noteParts.push(noteM[1].trim());
      }

      // 若 PDF 自带节次上下课时间且与系统默认节次不同，自动写入自定义起止时间
      var customStart = '';
      var customEnd = '';
      if (periodClockMap && periodClockMap[sp] && periodClockMap[ep]) {
        var cs = periodClockMap[sp].start;
        var ce = periodClockMap[ep].end;
        var defSp = defaultPeriods[sp - 1];
        var defEp = defaultPeriods[ep - 1];
        if (cs && ce && ce > cs && (!defSp || !defEp || defSp.start !== cs || defEp.end !== ce)) {
          customStart = cs;
          customEnd = ce;
        }
      }

      var segs = wInfo.segments || [{ startWeek: wInfo.startWeek, endWeek: wInfo.endWeek, weekType: wInfo.weekType }];
      for (var sg = 0; sg < segs.length; sg++) {
        courses.push({
          name: cleanName,
          day: day,
          startPeriod: sp,
          endPeriod: ep,
          startWeek: segs[sg].startWeek,
          endWeek: segs[sg].endWeek,
          weekType: segs[sg].weekType,
          customStart: customStart,
          customEnd: customEnd,
          location: location,
          teacher: teacher,
          credits: credits,
          notes: noteParts.join(' · ')
        });
      }
    }
    return courses;
  }

  function findPdfDayHeaderRow(pageLayouts) {
    for (var p = 0; p < Math.min(pageLayouts.length, 3); p++) {
      var items = pageLayouts[p].items || [];
      if (items.length < 4) continue;
      // 按 y 聚类找包含 >= 4 个不同星期的表头行
      var sorted = items.slice().sort(function (a, b) {
        if (Math.abs(b.y - a.y) > 4) return b.y - a.y;
        return a.x - b.x;
      });
      var bands = [];
      for (var i = 0; i < sorted.length; i++) {
        var it = sorted[i];
        var last = bands.length > 0 ? bands[bands.length - 1] : null;
        if (last && Math.abs(last.y - it.y) <= 4) {
          last.items.push(it);
        } else {
          bands.push({ y: it.y, items: [it] });
        }
      }
      for (var b = 0; b < bands.length; b++) {
        var dayMap = Object.create(null);
        var headers = [];
        for (var k = 0; k < bands[b].items.length; k++) {
          var hItem = bands[b].items[k];
          var txt = hItem.text.trim();
          if (txt.length > 10) continue;
          var d = parseDayValue(txt);
          if (d >= 1 && d <= 7 && !dayMap[d]) {
            dayMap[d] = true;
            headers.push({ day: d, x: hItem.x, y: hItem.y, text: txt });
          }
        }
        if (headers.length >= 4) {
          headers.sort(function (a, b2) { return a.x - b2.x; });
          return {
            pageIndex: p,
            headerY: bands[b].y,
            headers: headers,
            rects: pageLayouts[p].rects || []
          };
        }
      }
    }
    return null;
  }

  function computePdfDayColumnBounds(headerInfo) {
    var headers = headerInfo.headers;
    var rects = headerInfo.rects || [];
    var cols = [];
    var matchedAllRects = true;

    for (var i = 0; i < headers.length; i++) {
      var h = headers[i];
      var bestRect = null;
      for (var r = 0; r < rects.length; r++) {
        var rc = rects[r];
        if (rc.w < 25 || rc.w > 300 || rc.h < 8 || rc.h > 80) continue;
        if (h.x >= rc.x - 2 && h.x <= rc.x + rc.w + 2 && h.y >= rc.y - 4 && h.y <= rc.y + rc.h + 4) {
          if (!bestRect || rc.w < bestRect.w) bestRect = rc;
        }
      }
      if (bestRect) {
        cols.push({ day: h.day, left: bestRect.x, right: bestRect.x + bestRect.w, center: h.x });
      } else {
        matchedAllRects = false;
        break;
      }
    }

    if (matchedAllRects && cols.length === headers.length) {
      return cols;
    }

    // 无表框回退：按相邻表头中点划分列区间
    cols = [];
    var avgStep = headers.length > 1
      ? (headers[headers.length - 1].x - headers[0].x) / (headers.length - 1)
      : 100;
    for (var j = 0; j < headers.length; j++) {
      var left = j === 0
        ? headers[j].x - avgStep * 0.45
        : (headers[j - 1].x + headers[j].x) / 2;
      var right = j === headers.length - 1
        ? headers[j].x + avgStep * 0.55
        : (headers[j].x + headers[j + 1].x) / 2;
      cols.push({ day: headers[j].day, left: left, right: right, center: headers[j].x });
    }
    return cols;
  }

  function buildPdfGenericRowsGrid(pageLayouts) {
    var grid = [];
    for (var p = 0; p < pageLayouts.length; p++) {
      var items = pageLayouts[p].items || [];
      if (items.length === 0) continue;
      var sorted = items.slice().sort(function (a, b) {
        if (Math.abs(b.y - a.y) > 3) return b.y - a.y;
        return a.x - b.x;
      });
      var bands = [];
      for (var i = 0; i < sorted.length; i++) {
        var it = sorted[i];
        var last = bands.length > 0 ? bands[bands.length - 1] : null;
        if (last && Math.abs(last.y - it.y) <= 3) {
          last.items.push(it);
        } else {
          bands.push({ y: it.y, items: [it] });
        }
      }
      for (var b = 0; b < bands.length; b++) {
        var rowItems = bands[b].items.slice().sort(function (a, b2) { return a.x - b2.x; });
        var cells = [];
        for (var c = 0; c < rowItems.length; c++) {
          var t = rowItems[c].text.trim();
          if (t) cells.push({ text: t, rowSpan: 1, colSpan: 1 });
        }
        if (cells.length > 0) grid.push(cells);
      }
    }
    return grid;
  }

  function extractCoursesFromPdfPages(pageLayouts) {
    var semEnd = TT.store ? TT.store.getSemester().totalWeeks : 20;
    var headerInfo = findPdfDayHeaderRow(pageLayouts);

    if (headerInfo) {
      var colBounds = computePdfDayColumnBounds(headerInfo);
      var firstColLeft = colBounds[0].left;
      var legendMap = extractPdfLegendMap(pageLayouts);

      // 收集左侧节次列条目与 7 个星期列条目（跨页连续流）
      var leftItems = [];
      var colItemsByDay = Object.create(null);
      for (var dInit = 0; dInit < colBounds.length; dInit++) {
        colItemsByDay[colBounds[dInit].day] = [];
      }

      for (var p = headerInfo.pageIndex; p < pageLayouts.length; p++) {
        var pItems = pageLayouts[p].items || [];
        for (var i = 0; i < pItems.length; i++) {
          var it = pItems[i];
          var trimmed = it.text.trim();
          if (!trimmed || isPdfChromeOrFooterLine(trimmed)) continue;
          // 跳过首页星期表头及以上标题行
          if (p === headerInfo.pageIndex && it.y >= headerInfo.headerY - 3) continue;
          // 跳过跨页重复的星期表头行（仅限星期列内且包含星期/周/英文星期字样，避免误伤左侧节次数字 1-7）
          if (
            p > headerInfo.pageIndex &&
            it.x >= firstColLeft - 1.5 &&
            /(?:星期|周|礼拜|mon|tue|wed|thu|fri|sat|sun)/i.test(trimmed) &&
            parseDayValue(trimmed) >= 1 &&
            trimmed.length <= 10
          ) {
            continue;
          }

          if (it.x < firstColLeft - 1.5) {
            leftItems.push(it);
            continue;
          }
          // 匹配所属星期列
          var matchedDay = 0;
          for (var cb = 0; cb < colBounds.length; cb++) {
            if (it.x >= colBounds[cb].left - 2 && it.x < colBounds[cb].right - 0.5) {
              matchedDay = colBounds[cb].day;
              break;
            }
          }
          if (!matchedDay && it.x >= colBounds[colBounds.length - 1].left - 2) {
            matchedDay = colBounds[colBounds.length - 1].day;
          }
          if (matchedDay && colItemsByDay[matchedDay]) {
            colItemsByDay[matchedDay].push(it);
          }
        }
      }

      var periodClockMap = extractPdfPeriodClockMap(leftItems);
      var structuredCourses = [];

      // 策略 1a：正方/强智/青果等含 (X-Y节) 详情锚点的跨页分列课表
      for (var dc = 0; dc < colBounds.length; dc++) {
        var dayVal = colBounds[dc].day;
        var rawCol = colItemsByDay[dayVal];
        if (!rawCol || rawCol.length === 0) continue;
        rawCol.sort(function (a, b) {
          if (a.page !== b.page) return a.page - b.page;
          if (Math.abs(b.y - a.y) > 2) return b.y - a.y;
          return a.x - b.x;
        });
        // 合并同一行 (page, y±2) 碎片为完整列行
        var colLines = [];
        for (var ri = 0; ri < rawCol.length; ri++) {
          var cur = rawCol[ri];
          var prevLine = colLines.length > 0 ? colLines[colLines.length - 1] : null;
          if (prevLine && prevLine.page === cur.page && Math.abs(prevLine.y - cur.y) <= 2) {
            prevLine.text += cur.text.trim();
            if (cur.fontSize > prevLine.fontSize) prevLine.fontSize = cur.fontSize;
            if (cur.isBold) prevLine.isBold = true;
          } else {
            colLines.push({
              page: cur.page,
              x: cur.x,
              y: cur.y,
              text: cur.text.trim(),
              fontSize: cur.fontSize || 0,
              isBold: Boolean(cur.isBold)
            });
          }
        }
        structuredCourses = structuredCourses.concat(
          parseStructuredPdfColumn(colLines, dayVal, semEnd, periodClockMap, legendMap)
        );
      }

      if (structuredCourses.length > 0) {
        return { courses: structuredCourses, periodClockMap: periodClockMap };
      }

      // 策略 1b：通用矩阵 PDF（无行内 (X-Y节) 锚点，依据左侧节次行 Y 坐标重建二维矩阵表）
      var defaultPeriodsB = TT.store && typeof TT.store.getPeriods === 'function' ? TT.store.getPeriods() : [];
      var matrixCourses = [];
      for (var mp = headerInfo.pageIndex; mp < pageLayouts.length; mp++) {
        var mItems = pageLayouts[mp].items || [];
        var periodAnchors = [];
        for (var li = 0; li < mItems.length; li++) {
          var lit = mItems[li];
          if (mp === headerInfo.pageIndex && lit.y >= headerInfo.headerY - 3) continue;
          if (lit.x >= firstColLeft - 1.5) continue;
          var prTry = parsePeriodRange(lit.text);
          if (prTry) {
            periodAnchors.push({ y: lit.y, sp: prTry.startPeriod, ep: prTry.endPeriod });
          }
        }
        if (periodAnchors.length === 0) continue;
        periodAnchors.sort(function (a, b) { return b.y - a.y; });

        var rowBuckets = [];
        for (var pa = 0; pa < periodAnchors.length; pa++) {
          rowBuckets.push({ anchor: periodAnchors[pa], byDay: Object.create(null) });
        }

        for (var ci = 0; ci < mItems.length; ci++) {
          var cit = mItems[ci];
          var cTxt = cit.text.trim();
          if (!cTxt || isPdfChromeOrFooterLine(cTxt)) continue;
          if (mp === headerInfo.pageIndex && cit.y >= headerInfo.headerY - 3) continue;
          if (cit.x < firstColLeft - 1.5) continue;
          var cDay = 0;
          for (var cb2 = 0; cb2 < colBounds.length; cb2++) {
            if (cit.x >= colBounds[cb2].left - 2 && cit.x < colBounds[cb2].right - 0.5) {
              cDay = colBounds[cb2].day;
              break;
            }
          }
          if (!cDay) continue;
          var bestRow = 0;
          var bestDist = Infinity;
          for (var rb = 0; rb < rowBuckets.length; rb++) {
            var dist = Math.abs(cit.y - rowBuckets[rb].anchor.y);
            if (dist < bestDist) {
              bestDist = dist;
              bestRow = rb;
            }
          }
          if (!rowBuckets[bestRow].byDay[cDay]) rowBuckets[bestRow].byDay[cDay] = [];
          rowBuckets[bestRow].byDay[cDay].push(cit);
        }

        for (var rbi = 0; rbi < rowBuckets.length; rbi++) {
          var bkt = rowBuckets[rbi];
          var dKeys = Object.keys(bkt.byDay);
          for (var dk = 0; dk < dKeys.length; dk++) {
            var dNum = parseInt(dKeys[dk], 10);
            var cellIts = bkt.byDay[dNum].sort(function (a, b) {
              if (Math.abs(b.y - a.y) > 2) return b.y - a.y;
              return a.x - b.x;
            });
            var cellTxt = cellIts.map(function (x) { return x.text.trim(); }).join('\n');
            var parsedCell = parseMatrixCellCourses(cellTxt, dNum, bkt.anchor.sp, bkt.anchor.ep, semEnd);
            for (var pci = 0; pci < parsedCell.length; pci++) {
              var pc = parsedCell[pci];
              if (!pc.customStart && periodClockMap[pc.startPeriod] && periodClockMap[pc.endPeriod]) {
                var csB = periodClockMap[pc.startPeriod].start;
                var ceB = periodClockMap[pc.endPeriod].end;
                var defSpB = defaultPeriodsB[pc.startPeriod - 1];
                var defEpB = defaultPeriodsB[pc.endPeriod - 1];
                if (csB && ceB && ceB > csB && (!defSpB || !defEpB || defSpB.start !== csB || defEpB.end !== ceB)) {
                  pc.customStart = csB;
                  pc.customEnd = ceB;
                }
              }
            }
            matrixCourses = matrixCourses.concat(parsedCell);
          }
        }
      }
      if (matrixCourses.length > 0) {
        return { courses: matrixCourses, periodClockMap: periodClockMap };
      }
    }

    // 策略 2：重建普通列表表格交给 parseGridToCourses（兼容 Excel/Word 导出列表 PDF）
    var genericGrid = buildPdfGenericRowsGrid(pageLayouts);
    if (genericGrid.length >= 2) {
      var gridClockMap = Object.create(null);
      var gridCourses = parseGridToCourses(genericGrid, gridClockMap);
      if (gridCourses.length > 0) return { courses: gridCourses, periodClockMap: gridClockMap };
    }

    return { courses: [], periodClockMap: null };
  }

  function parsePdf(arrayBuffer) {
    var bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    var rawStr = bytesToLatin1(bytes);
    if (rawStr.indexOf('%PDF-') === -1) {
      return Promise.reject(new Error('文件不是有效的 PDF 文档'));
    }

    var pdfHasUcs2Font = isPdfUcs2FontDict(rawStr);

    return parsePdfObjectsAsync(bytes, rawStr).then(function (objects) {
      var globalCmap = Object.create(null);
      var cmapCache = Object.create(null);
      var objKeys = Object.keys(objects);
      for (var i = 0; i < objKeys.length; i++) {
        var oKey = objKeys[i];
        var o = objects[oKey];
        if (o && o.textStream && (o.textStream.indexOf('beginbfchar') !== -1 || o.textStream.indexOf('beginbfrange') !== -1)) {
          var cached = getParsedCMapForObj(objects, oKey, cmapCache);
          if (cached.hasCmap) {
            mergeCMapInto(cached.cmap, globalCmap);
          }
        }
      }

      var pages = collectPdfPages(objects, globalCmap, cmapCache);
      var hasGlobalCmap = globalCmap && Object.keys(globalCmap).length > 0;
      var pageLayouts = [];

      function processPageAt(pageIdx) {
        if (pageIdx >= pages.length) {
          return Promise.resolve();
        }
        if (pages[pageIdx].content) {
          pageLayouts.push(extractPdfPageLayout(pages[pageIdx], globalCmap, pdfHasUcs2Font, hasGlobalCmap));
        }
        if (pageIdx + 1 < pages.length) {
          return yieldToMainThread().then(function () {
            return processPageAt(pageIdx + 1);
          });
        }
        return Promise.resolve();
      }

      return processPageAt(0).then(function () {
        // 兜底：若极简 PDF 未规范声明 /Page 树，扫描全部含 BT 的对象流
        if (pageLayouts.length === 0) {
          var fallbackIdx = 0;
          for (var k = 0; k < objKeys.length; k++) {
            var fo = objects[objKeys[k]];
            if (fo && fo.textStream && fo.textStream.indexOf('BT') !== -1) {
              pageLayouts.push(
                extractPdfPageLayout(
                  { pageIndex: fallbackIdx++, content: fo.textStream, fonts: Object.create(null), mediaBox: [0, 0, 595, 842], rotate: 0 },
                  globalCmap,
                  pdfHasUcs2Font,
                  hasGlobalCmap
                )
              );
            }
          }
          if (pageLayouts.length === 0 && rawStr.indexOf('BT') !== -1) {
            pageLayouts.push(
              extractPdfPageLayout(
                { pageIndex: 0, content: rawStr, fonts: Object.create(null), mediaBox: [0, 0, 595, 842], rotate: 0 },
                globalCmap,
                pdfHasUcs2Font,
                hasGlobalCmap
              )
            );
          }
        }

        var joinedText = buildCleanPdfRawText(pageLayouts);
        var extractedPdf = extractCoursesFromPdfPages(pageLayouts);
        var courses = (extractedPdf && extractedPdf.courses) || [];
        var pdfClockMap = extractedPdf ? extractedPdf.periodClockMap : null;
        if (courses.length === 0 && joinedText) {
          courses = parseTextToCourses(joinedText);
        }

        if (courses.length === 0) {
          var hintMsg = joinedText
            ? '已提取 PDF 文字但未匹配到标准课表格式，可将文字粘贴至「文本识别」手动微调后导入。'
            : '未从该 PDF 检测到可复制文字（可能为扫描图片版或特殊字体编码）。建议复制课表文字到「文本识别」，或另存为 Word/Excel 后导入。';
          return {
            format: 'PDF (.pdf)',
            courses: [],
            periodsInfo: null,
            rawText: joinedText,
            warning: hintMsg
          };
        }
        var finalizedPdf = finalizeParsedCourses(courses);
        return {
          format: 'PDF (.pdf)',
          courses: finalizedPdf,
          periodsInfo: resolveImportedPeriods(pdfClockMap, finalizedPdf),
          termHint: detectAcademicTermHint(joinedText, ''),
          rawText: joinedText
        };
      });
    });
  }

  // ==================== 智能课表结构识别（列表表 / 7列矩阵课表 / 自由文本） ====================
  function parseDayValue(str) {
    var s = String(str || '').trim().toLowerCase();
    if (!s) return 0;
    var m = s.match(/(?:星期|周|礼拜)([一二三四五六日天七1-7])/);
    if (m && DAY_MAP[m[1]]) return DAY_MAP[m[1]];
    if (DAY_MAP[s]) return DAY_MAP[s];
    var mEn = s.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\b/);
    if (mEn && DAY_MAP[mEn[1]]) return DAY_MAP[mEn[1]];
    return 0;
  }

  function parsePeriodRange(str) {
    // 先剥离 HH:MM 时刻范围，避免将 "08:00-09:40" 误识别为节次 8-8
    var s = String(str || '')
      .replace(/\d{1,2}:\d{2}\s*[-~–—到至]\s*\d{1,2}:\d{2}/g, ' ')
      .replace(/\d{1,2}:\d{2}/g, ' ')
      .trim();
    if (!s) return null;
    // 匹配 1-2节 / 第1-2节 / 1~2 / 1,2节 / 3–4
    var m = s.match(/第?\s*(\d{1,2})\s*(?:[-~–—到至,、]\s*第?\s*(\d{1,2}))?\s*节?/);
    if (m) {
      var sp = parseInt(m[1], 10);
      var ep = m[2] ? parseInt(m[2], 10) : sp;
      if (sp >= 1 && sp <= 12 && ep >= sp && ep <= 12) {
        return { startPeriod: sp, endPeriod: ep };
      }
    }
    // 匹配中文节次：一二节 / 第三四节
    var mCn = s.match(/第?([一二三四五六七八九十])(?:[-~–—到至、]?([一二三四五六七八九十]))?节/);
    if (mCn && CN_NUM_MAP[mCn[1]]) {
      var sp2 = CN_NUM_MAP[mCn[1]];
      var ep2 = mCn[2] && CN_NUM_MAP[mCn[2]] ? CN_NUM_MAP[mCn[2]] : sp2;
      if (ep2 >= sp2) return { startPeriod: sp2, endPeriod: ep2 };
    }
    return null;
  }

  // 当导入表只提供「起止时间」如 14:00-15:40 时，按默认节次时间表反推最接近的开始/结束节次
  function inferPeriodsFromClock(customStart, customEnd) {
    if (!customStart || !customEnd || !TT.store || typeof TT.store.getPeriods !== 'function') return null;
    var periods = TT.store.getPeriods();
    if (!periods || periods.length === 0) return null;
    function toMin(hhmm) {
      var p = String(hhmm).split(':');
      return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
    }
    var sMin = toMin(customStart);
    var eMin = toMin(customEnd);
    if (isNaN(sMin) || isNaN(eMin) || eMin <= sMin) return null;

    var bestSp = 1;
    var bestSpDiff = Infinity;
    var bestEp = 1;
    var bestEpDiff = Infinity;
    for (var i = 0; i < periods.length; i++) {
      var sd = Math.abs(toMin(periods[i].start) - sMin);
      if (sd < bestSpDiff) {
        bestSpDiff = sd;
        bestSp = periods[i].n;
      }
      var ed = Math.abs(toMin(periods[i].end) - eMin);
      if (ed < bestEpDiff) {
        bestEpDiff = ed;
        bestEp = periods[i].n;
      }
    }
    if (bestEp < bestSp) bestEp = bestSp;
    return { startPeriod: bestSp, endPeriod: bestEp };
  }

  // 将离散单周数组（如 [1,3,5,7] 或 [1,2,3,8,9]）智能压缩为最少连续区间/单双周段
  function compressSingleWeeks(nums) {
    var sorted = nums
      .filter(function (n) { return n >= 1 && n <= 30; })
      .sort(function (a, b) { return a - b; });
    var unique = [];
    for (var i = 0; i < sorted.length; i++) {
      if (i === 0 || sorted[i] !== sorted[i - 1]) unique.push(sorted[i]);
    }
    if (unique.length === 0) return [];
    if (unique.length === 1) {
      return [{ startWeek: unique[0], endWeek: unique[0], weekType: 'all' }];
    }
    // 若全部为连续奇数或连续偶数（如 1,3,5,7 或 2,4,6,8），直接压缩为单/双周区间
    var allStep2 = true;
    for (var k = 1; k < unique.length; k++) {
      if (unique[k] - unique[k - 1] !== 2) {
        allStep2 = false;
        break;
      }
    }
    if (allStep2) {
      return [{
        startWeek: unique[0],
        endWeek: unique[unique.length - 1],
        weekType: unique[0] % 2 === 1 ? 'odd' : 'even'
      }];
    }
    // 否则按相邻连续步长 1 分段
    var segs = [];
    var runStart = unique[0];
    var runEnd = unique[0];
    for (var m = 1; m < unique.length; m++) {
      if (unique[m] === runEnd + 1) {
        runEnd = unique[m];
      } else {
        segs.push({ startWeek: runStart, endWeek: runEnd, weekType: 'all' });
        runStart = unique[m];
        runEnd = unique[m];
      }
    }
    segs.push({ startWeek: runStart, endWeek: runEnd, weekType: 'all' });
    return segs;
  }

  function detectWeekTypeTag(text) {
    var s = String(text || '');
    if (/(?:单周|\(单\)|（单）|\[单\]|单$)/.test(s)) return 'odd';
    if (/(?:双周|\(双\)|（双）|\[双\]|双$)/.test(s)) return 'even';
    return 'all';
  }

  // 解析单段或多段不连续周次（支持 1-8,10-16周 / 1-8周、10-16周 / 1,3,5,7周 / 1-18周(双) 等）
  function parseWeekSegments(str, defaultEndWeek) {
    var endDefault = defaultEndWeek || 20;
    var cleaned = String(str || '')
      .replace(/\d{1,2}:\d{2}\s*[-~–—到至]\s*\d{1,2}:\d{2}/g, ' ')
      .replace(/\d{1,2}:\d{2}/g, ' ')
      .replace(/第?\s*\d{1,2}\s*(?:[-~–—到至,、]\s*第?\s*\d{1,2})?\s*节/g, ' ')
      .replace(/\d{1,2}(?:\.\d{1,2})?\s*学分/g, ' ')
      .trim();

    var globalWt = detectWeekTypeTag(cleaned);
    WEEK_BLOCK_RE.lastIndex = 0;

    var matchedBlocks = [];
    var bm;
    while ((bm = WEEK_BLOCK_RE.exec(cleaned)) !== null) {
      var blk = bm[0].trim();
      if (!blk) continue;
      var hasWeekChar = /周/.test(blk);
      var isWholeBare = blk === cleaned && !/节|:/.test(cleaned) && (
        /[-~–—到至,，、;；]/.test(blk) || /^\d{1,2}(?:\s*[\(（\[]?[单双][\)）\]])?$/.test(blk)
      );
      if (hasWeekChar || isWholeBare) {
        matchedBlocks.push(blk);
      }
    }

    if (matchedBlocks.length > 0) {
      var rawParts = [];
      for (var b = 0; b < matchedBlocks.length; b++) {
        var splitParts = matchedBlocks[b].split(/[,，、;；]+/);
        for (var sp = 0; sp < splitParts.length; sp++) {
          var part = splitParts[sp].trim();
          if (part) rawParts.push(part);
        }
      }

      // 判断是否存在仅挂在整串末尾的统一单双周标注（如 "1-8,10-16周(单)"，但 "5-6周,8-10周(双)" 不向前回溯）
      var anyEarlierParity = false;
      var allEarlierBare = true;
      for (var pIdx = 0; pIdx < rawParts.length - 1; pIdx++) {
        if (detectWeekTypeTag(rawParts[pIdx]) !== 'all') {
          anyEarlierParity = true;
          break;
        }
        if (/周/.test(rawParts[pIdx])) {
          allEarlierBare = false;
        }
      }
      var trailingParity = rawParts.length > 0 ? detectWeekTypeTag(rawParts[rawParts.length - 1]) : 'all';
      var inheritedParity = (!anyEarlierParity && allEarlierBare && trailingParity !== 'all') ? trailingParity : 'all';

      var segments = [];
      var plainSingleNums = [];

      function flushSingleNums() {
        if (plainSingleNums.length > 0) {
          segments = segments.concat(compressSingleWeeks(plainSingleNums));
          plainSingleNums = [];
        }
      }

      for (var r = 0; r < rawParts.length; r++) {
        var rp = rawParts[r];
        var partWt = detectWeekTypeTag(rp);
        if (partWt === 'all' && inheritedParity !== 'all') partWt = inheritedParity;
        var rangeM = rp.match(/(\d{1,2})\s*[-~–—到至]\s*(\d{1,2})/);
        if (rangeM) {
          flushSingleNums();
          var sw = Math.max(1, Math.min(30, parseInt(rangeM[1], 10)));
          var ew = Math.max(sw, Math.min(30, parseInt(rangeM[2], 10)));
          segments.push({ startWeek: sw, endWeek: ew, weekType: partWt });
        } else {
          var oneM = rp.match(/(\d{1,2})/);
          if (oneM) {
            var w = Math.max(1, Math.min(30, parseInt(oneM[1], 10)));
            if (partWt === 'all') {
              plainSingleNums.push(w);
            } else {
              flushSingleNums();
              segments.push({ startWeek: w, endWeek: w, weekType: partWt });
            }
          }
        }
      }
      flushSingleNums();

      if (segments.length > 0) {
        return {
          startWeek: segments[0].startWeek,
          endWeek: segments[0].endWeek,
          weekType: segments[0].weekType,
          segments: segments,
          matched: true
        };
      }
    }

    var fallbackSeg = { startWeek: 1, endWeek: endDefault, weekType: globalWt };
    return {
      startWeek: fallbackSeg.startWeek,
      endWeek: fallbackSeg.endWeek,
      weekType: fallbackSeg.weekType,
      segments: [fallbackSeg],
      matched: globalWt !== 'all'
    };
  }

  function parseWeekInfo(str, defaultEndWeek) {
    return parseWeekSegments(str, defaultEndWeek);
  }

  function parseSingleClock(str) {
    var s = String(str || '').trim();
    if (!s) return '';
    var m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm))?$/i);
    if (m) {
      var h = parseInt(m[1], 10);
      var min = parseInt(m[2], 10);
      var ap = m[3] ? m[3].toLowerCase() : '';
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        return pad2(h) + ':' + pad2(min);
      }
      return '';
    }
    // 兜底：无样式表时识别 Excel 小数时间序列（0 < x < 1）
    if (/^0?\.\d+$/.test(s)) {
      var f = parseFloat(s);
      if (f > 0 && f < 1) return excelSerialToHHMM(f);
    }
    return '';
  }

  function parseCustomTimeRange(str) {
    var m = String(str || '').match(/(\d{1,2}:\d{2})(?::\d{2})?\s*[-~–—到至]\s*(\d{1,2}:\d{2})(?::\d{2})?/);
    if (!m) return { customStart: '', customEnd: '' };
    var cs = parseSingleClock(m[1]);
    var ce = parseSingleClock(m[2]);
    return cs && ce && ce > cs ? { customStart: cs, customEnd: ce } : { customStart: '', customEnd: '' };
  }

  function parseCreditsValue(str) {
    var m = String(str || '').match(/(\d{1,2}(?:\.\d{1,2})?)\s*学分/);
    if (m) return m[1];
    var mNum = String(str || '').trim().match(/^(\d{1,2}(?:\.\d{1,2})?)$/);
    return mNum ? mNum[1] : '';
  }

  // 解析列表型表格（表头包含 课程/星期/节次 或 开始/结束时间 等）
  function parseListTableGrid(grid, headerIdx) {
    var headerRow = grid[headerIdx];
    var cols = {};
    for (var c = 0; c < headerRow.length; c++) {
      var h = String(headerRow[c].text || '').trim().toLowerCase();
      if (!h) continue;
      if (/(课程名|课程|科目|course|name)/.test(h) && cols.name === undefined) cols.name = c;
      else if (/(星期|周几|礼拜|day|weekday)/.test(h) && cols.day === undefined) cols.day = c;
      else if (/(开始节|起始节)/.test(h)) cols.startPeriod = c;
      else if (/(结束节|终止节)/.test(h)) cols.endPeriod = c;
      else if (/(开始时间|起始时间|上课时刻|start\s*time|begin\s*time)/.test(h) && cols.startTime === undefined) cols.startTime = c;
      else if (/(结束时间|终止时间|下课时间|下课时刻|end\s*time)/.test(h) && cols.endTime === undefined) cols.endTime = c;
      else if (/(自定义时间|具体时间|起止时间|上课起止)/.test(h) && cols.customTime === undefined) cols.customTime = c;
      else if (/(节次|节数|上课时间|时间|period|time)/.test(h) && cols.period === undefined) cols.period = c;
      else if (/(单双周|周型|weektype)/.test(h)) cols.weekType = c;
      else if (/(周次|周数|上课周|week)/.test(h) && cols.weeks === undefined) cols.weeks = c;
      else if (/(教室|地点|上课地点|room|location)/.test(h) && cols.location === undefined) cols.location = c;
      else if (/(老师|教师|任课|teacher)/.test(h) && cols.teacher === undefined) cols.teacher = c;
      else if (/(学分|credit)/.test(h) && cols.credits === undefined) cols.credits = c;
      else if (/(备注|说明|note)/.test(h) && cols.notes === undefined) cols.notes = c;
    }

    if (cols.name === undefined || (cols.day === undefined && cols.period === undefined)) {
      return [];
    }

    var semEnd = TT.store ? TT.store.getSemester().totalWeeks : 20;
    var courses = [];
    for (var r = headerIdx + 1; r < grid.length; r++) {
      var row = grid[r];
      function cellAt(idx) {
        return idx !== undefined && row[idx] ? String(row[idx].text || '').trim() : '';
      }
      var name = cellAt(cols.name).replace(/\n+/g, ' ').trim();
      if (!name || /^(课程名|课程名称|合计|总计|备注)$/.test(name)) continue;

      var dayStr = cellAt(cols.day) || cellAt(cols.period);
      var day = parseDayValue(dayStr);
      if (!day) continue;

      var sp = 0;
      var ep = 0;
      if (cols.startPeriod !== undefined) {
        sp = parseInt(cellAt(cols.startPeriod), 10) || 0;
        ep = cols.endPeriod !== undefined ? (parseInt(cellAt(cols.endPeriod), 10) || sp) : sp;
      } else {
        var pr = parsePeriodRange(cellAt(cols.period) || cellAt(cols.day));
        if (pr) {
          sp = pr.startPeriod;
          ep = pr.endPeriod;
        }
      }
      var weekRaw = cellAt(cols.weeks) + ' ' + cellAt(cols.weekType);
      var wInfo = parseWeekSegments(weekRaw, semEnd);
      var ct = parseCustomTimeRange(cellAt(cols.customTime) || cellAt(cols.period));
      if (!ct.customStart && cols.endTime !== undefined) {
        var stClock = parseSingleClock(cols.startTime !== undefined ? cellAt(cols.startTime) : cellAt(cols.period));
        var edClock = parseSingleClock(cellAt(cols.endTime));
        if (stClock && edClock && edClock > stClock) {
          ct = { customStart: stClock, customEnd: edClock };
        }
      }

      if (!sp && ct.customStart && ct.customEnd) {
        var inferred = inferPeriodsFromClock(ct.customStart, ct.customEnd);
        if (inferred) {
          sp = inferred.startPeriod;
          ep = inferred.endPeriod;
        }
      }
      if (!sp) {
        sp = 1;
        ep = 2;
      }

      var segs = wInfo.segments || [{ startWeek: wInfo.startWeek, endWeek: wInfo.endWeek, weekType: wInfo.weekType }];
      for (var sg = 0; sg < segs.length; sg++) {
        courses.push({
          name: name,
          day: day,
          startPeriod: sp,
          endPeriod: ep,
          startWeek: segs[sg].startWeek,
          endWeek: segs[sg].endWeek,
          weekType: segs[sg].weekType,
          customStart: ct.customStart,
          customEnd: ct.customEnd,
          location: cellAt(cols.location).replace(/^@/, ''),
          teacher: cellAt(cols.teacher),
          credits: parseCreditsValue(cellAt(cols.credits)),
          notes: cellAt(cols.notes)
        });
      }
    }
    return courses;
  }

  // 解析矩阵课表单个格子里的 1 门或多门课程文本
  function parseMatrixCellCourses(cellText, day, defaultSp, defaultEp, semEnd) {
    var clean = String(cellText || '').trim();
    if (!clean || /^[-—/\s]+$/.test(clean)) return [];

    // 用双空行或分隔线拆出同格多门课（如单双周不同课）
    var chunks = clean.split(/\n\s*\n+|(?:\n|^)\s*[-=—]{3,}\s*(?:\n|$)/).filter(function (x) {
      return x.trim().length > 0;
    });

    var out = [];
    for (var i = 0; i < chunks.length; i++) {
      var lines = chunks[i].split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (lines.length === 0) continue;

      var name = '';
      var location = '';
      var teacher = '';
      var credits = '';
      var notesParts = [];
      var sp = defaultSp;
      var ep = defaultEp;
      var wInfo = { startWeek: 1, endWeek: semEnd, weekType: 'all', segments: [{ startWeek: 1, endWeek: semEnd, weekType: 'all' }] };
      var ct = { customStart: '', customEnd: '' };

      for (var li = 0; li < lines.length; li++) {
        var line = lines[li];
        // 首行通常为课程名称
        if (li === 0) {
          var nameClean = line
            .replace(/[\(\[（【]?(?:第?\d{1,2}(?:\s*[-~–—到至]\s*\d{1,2})?(?:周)?(?:\s*[,，、;；]\s*第?\d{1,2}(?:\s*[-~–—到至]\s*\d{1,2})?(?:周)?)*)\s*周?(?:[\(（\[]?[单双]周?[\)）\]])?[\)\]）】]?/g, function (m) {
              return /周/.test(m) ? '' : m;
            })
            .replace(/@\S+/g, '')
            .trim();
          name = nameClean || line;
          // 首行如果同时带有 @教室 或 周数，也提取出来
          var inlineLoc = line.match(/@([^\s]+)/);
          if (inlineLoc) location = inlineLoc[1];
          var inlineW = parseWeekInfo(line, semEnd);
          if (inlineW.matched) wInfo = inlineW;
          continue;
        }

        var wM = parseWeekInfo(line, semEnd);
        if (wM.matched) {
          wInfo = wM;
          var pInLine = parsePeriodRange(line);
          if (pInLine && /节/.test(line)) {
            sp = pInLine.startPeriod;
            ep = pInLine.endPeriod;
          }
          var leftover = line
            .replace(/(?:第?\d{1,2}(?:\s*[-~–—到至]\s*\d{1,2})?(?:周)?(?:\s*[,，、;；]\s*第?\d{1,2}(?:\s*[-~–—到至]\s*\d{1,2})?(?:周)?)*)\s*周?(?:[\(（\[][单双]周?[\)）\]])?/g, '')
            .replace(/[单双]周/g, '')
            .replace(/第?\d{1,2}[-~–—]\d{1,2}节/g, '')
            .trim();
          if (leftover && !location && /(楼|教|室|机房|操场|馆|阶|厅|\d{3,4})/.test(leftover)) {
            location = leftover.replace(/^@/, '');
          }
          continue;
        }

        var ctTry = parseCustomTimeRange(line);
        if (ctTry.customStart) {
          ct = ctTry;
          continue;
        }

        var crTry = parseCreditsValue(line);
        if (crTry && /学分/.test(line)) {
          credits = crTry;
          continue;
        }

        if (/^@/.test(line) || /^(?:教室|地点)[：:]/.test(line)) {
          location = line.replace(/^@/, '').replace(/^(?:教室|地点)[：:]\s*/, '').trim();
          continue;
        }
        if (/^(?:老师|教师|任课教师)[：:]/.test(line)) {
          teacher = line.replace(/^(?:老师|教师|任课教师)[：:]\s*/, '').trim();
          continue;
        }
        if (/^(?:备注)[：:]/.test(line)) {
          notesParts.push(line.replace(/^(?:备注)[：:]\s*/, '').trim());
          continue;
        }
        if (!location && /(?:教学楼|实验楼|综合楼|信息楼|外语楼|机房|操场|体育馆|阶梯|教[一二三四五六七八九十\d]|^[A-Z]?\d{3,4})/.test(line)) {
          location = line;
          continue;
        }
        if (!teacher && (/老师$|教授$|副教授$|讲师$/.test(line) || /^[\u4e00-\u9fa5]{2,4}$/.test(line))) {
          teacher = line;
          continue;
        }
        notesParts.push(line);
      }

      if (name) {
        var segsM = wInfo.segments || [{ startWeek: wInfo.startWeek, endWeek: wInfo.endWeek, weekType: wInfo.weekType }];
        for (var sm = 0; sm < segsM.length; sm++) {
          out.push({
            name: name,
            day: day,
            startPeriod: sp,
            endPeriod: ep,
            startWeek: segsM[sm].startWeek,
            endWeek: segsM[sm].endWeek,
            weekType: segsM[sm].weekType,
            customStart: ct.customStart,
            customEnd: ct.customEnd,
            location: location,
            teacher: teacher,
            credits: credits,
            notes: notesParts.join(' · ')
          });
        }
      }
    }
    return out;
  }

  // 识别 7 列矩阵课表（表头含 周一..周五/周日，精准兼容纵向合并单元格 rowSpan 与左侧行头作息时间）
  function parseMatrixTableGrid(grid, headerIdx, dayCols, outClockMap) {
    var semEnd = TT.store ? TT.store.getSemester().totalWeeks : 20;
    var defaultPeriods = TT.store && typeof TT.store.getPeriods === 'function' ? TT.store.getPeriods() : [];
    var maxPeriods = defaultPeriods.length || 10;
    var courses = [];
    var rowPeriods = [];
    var autoPeriodCursor = 1;
    var localClockMap = outClockMap || Object.create(null);

    // 预解析每行行头的节次范围与作息时间，便于跨行合并单元格精准计算结束节次（排除星期列内容）
    var firstDayCol = 2;
    var dayColKeys = Object.keys(dayCols);
    if (dayColKeys.length > 0) {
      firstDayCol = Math.min(4, Math.max(1, Math.min.apply(null, dayColKeys.map(function (k) { return parseInt(k, 10); }))));
    }
    for (var rPre = headerIdx + 1; rPre < grid.length; rPre++) {
      var preRow = grid[rPre];
      var headParts = [];
      for (var hc = 0; hc < Math.min(firstDayCol, preRow.length); hc++) {
        if (!dayCols[hc] && preRow[hc] && preRow[hc].text) {
          headParts.push(preRow[hc].text);
        }
      }
      var rowHeadText = headParts.join(' ');
      var pr = parsePeriodRange(rowHeadText);
      var rowSp = pr ? pr.startPeriod : autoPeriodCursor;
      var rowEp = pr ? pr.endPeriod : Math.min(maxPeriods, rowSp + 1);
      var headClock = extractClockPairFromText(rowHeadText);
      if (headClock) {
        assignClockSpanToMap(localClockMap, rowSp, rowEp, headClock.start, headClock.end);
      }
      if (pr) {
        autoPeriodCursor = Math.min(maxPeriods, rowEp + 1);
      } else {
        autoPeriodCursor = Math.min(maxPeriods, autoPeriodCursor + 1);
      }
      rowPeriods[rPre] = { pr: pr, rowSp: rowSp, rowEp: rowEp };
    }

    for (var r = headerIdx + 1; r < grid.length; r++) {
      var row = grid[r];
      var rp = rowPeriods[r];
      for (var c = 0; c < row.length; c++) {
        var cell = row[c];
        if (!cell || !cell.text) continue;
        var cSpan = Math.max(1, cell.colSpan || 1);
        var coveredDays = [];
        for (var dc = 0; dc < cSpan; dc++) {
          var dVal = dayCols[c + dc];
          if (dVal && coveredDays.indexOf(dVal) === -1) {
            coveredDays.push(dVal);
          }
        }
        if (coveredDays.length === 0) continue;
        var span = Math.max(1, cell.rowSpan || 1);
        var cellSp = rp.rowSp;
        var cellEp = rp.pr ? rp.rowEp : Math.min(maxPeriods, cellSp + span - 1);
        if (span > 1) {
          var endRowIdx = Math.min(grid.length - 1, r + span - 1);
          var endRowMeta = rowPeriods[endRowIdx];
          var spannedEp = endRowMeta && endRowMeta.pr
            ? endRowMeta.rowEp
            : (cellSp + span - 1);
          cellEp = Math.min(maxPeriods, Math.max(cellEp, spannedEp));
        }
        for (var cd = 0; cd < coveredDays.length; cd++) {
          var parsed = parseMatrixCellCourses(cell.text, coveredDays[cd], cellSp, cellEp, semEnd);
          for (var pi = 0; pi < parsed.length; pi++) {
            var pc = parsed[pi];
            if (!pc.customStart && localClockMap[pc.startPeriod] && localClockMap[pc.endPeriod]) {
              var csM = localClockMap[pc.startPeriod].start;
              var ceM = localClockMap[pc.endPeriod].end;
              var defSpM = defaultPeriods[pc.startPeriod - 1];
              var defEpM = defaultPeriods[pc.endPeriod - 1];
              if (csM && ceM && ceM > csM && (!defSpM || !defEpM || defSpM.start !== csM || defEpM.end !== ceM)) {
                pc.customStart = csM;
                pc.customEnd = ceM;
              }
            }
          }
          courses = courses.concat(parsed);
        }
      }
    }
    return courses;
  }

  function parseGridToCourses(grid, outClockMap) {
    if (!Array.isArray(grid) || grid.length < 2) return [];

    // 1. 优先检测是否为 7 列矩阵课表（某一行包含 >= 4 个星期列，兼容表头横向合并 colSpan）
    for (var r = 0; r < Math.min(grid.length, 5); r++) {
      var dayCols = {};
      var dayCount = 0;
      for (var c = 0; c < grid[r].length; c++) {
        var hCell = grid[r][c];
        if (!hCell) continue;
        var d = parseDayValue(hCell.text);
        if (d >= 1 && d <= 7) {
          var cSpan = Math.max(1, hCell.colSpan || 1);
          for (var dc = 0; dc < cSpan; dc++) {
            dayCols[c + dc] = d;
          }
          dayCount += 1;
        }
      }
      if (dayCount >= 4) {
        var matrixCourses = parseMatrixTableGrid(grid, r, dayCols, outClockMap);
        if (matrixCourses.length > 0) return matrixCourses;
      }
    }

    // 2. 检测列表型课表（某一行有 课程 + 星期/节次 表头）
    for (var hr = 0; hr < Math.min(grid.length, 5); hr++) {
      var listCourses = parseListTableGrid(grid, hr);
      if (listCourses.length > 0) return listCourses;
    }

    // 3. 退化为逐行文本解析
    var lines = grid.map(function (row) {
      return row.map(function (c) { return c.text; }).filter(Boolean).join('\t');
    });
    return parseTextToCourses(lines.join('\n'));
  }

  // 解析自由文本（每行一条课程，支持竖线/制表符/逗号/空格混排）
  function parseTextToCourses(rawText) {
    var clean = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var lines = clean.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length === 0) return [];

    // 如果包含明确的 CSV/TSV 表头，直接走表格解析
    if (/(课程|科目).*(星期|周几|节次)/.test(lines[0])) {
      var gridTry = parseCsvToGrid(clean);
      var listTry = parseGridToCourses(gridTry);
      if (listTry.length > 0) return listTry;
    }

    var semEnd = TT.store ? TT.store.getSemester().totalWeeks : 20;
    var courses = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^(?:课程名|课程名称|星期|序号|#)/.test(line)) continue;

      // 提取星期
      var dayMatch = line.match(/(?:星期|周|礼拜)([一二三四五六日天七1-7])/);
      if (!dayMatch) continue;
      var day = DAY_MAP[dayMatch[1]] || 0;
      if (!day) continue;

      // 提取节次
      var pMatch = line.match(/第?\s*(\d{1,2})\s*(?:[-~–—到至,、]\s*第?\s*(\d{1,2}))?\s*节/);
      var sp = 1;
      var ep = 2;
      if (pMatch) {
        sp = parseInt(pMatch[1], 10);
        ep = pMatch[2] ? parseInt(pMatch[2], 10) : sp;
      }

      // 提取周次 & 单双周（兼容 1-8,10-16周 / 1-8周、10-16周 / 1,3,5,7周 等不连续周次）
      var wInfo = parseWeekSegments(line, semEnd);

      // 提取自定义时间、学分、教室、老师
      var ct = parseCustomTimeRange(line);
      if (!pMatch && ct.customStart && ct.customEnd) {
        var inferred = inferPeriodsFromClock(ct.customStart, ct.customEnd);
        if (inferred) {
          sp = inferred.startPeriod;
          ep = inferred.endPeriod;
        }
      }
      var credits = parseCreditsValue(line);
      var location = '';
      var teacher = '';
      var notes = '';

      var locM = line.match(/(?:@|(?:教室|地点)[：:]\s*)([^\s,|，、;；]+)/);
      if (locM) location = locM[1];

      var teacherM = line.match(/(?:(?:老师|教师)[：:]\s*)([^\s,|，、;；]+)/);
      if (teacherM) teacher = teacherM[1];
      else {
        var tSuffix = line.match(/([\u4e00-\u9fa5]{1,4}(?:老师|教授|讲师))/);
        if (tSuffix) teacher = tSuffix[1];
      }

      var noteM = line.match(/(?:备注[：:]\s*)([^|\n]+)$/);
      if (noteM) notes = noteM[1].trim();

      // 剥离结构化片段后剩下的主词即为课程名
      var stripped = line
        .replace(/(?:星期|周|礼拜)[一二三四五六日天七1-7]/g, ' ')
        .replace(/第?\s*\d{1,2}\s*(?:[-~–—到至,、]\s*第?\s*\d{1,2})?\s*节/g, ' ')
        .replace(/(?:第?\s*\d{1,2}(?:\s*[-~–—到至]\s*\d{1,2})?(?:\s*周)?(?:\s*[\(（\[]?[单双]周?[\)）\]])?(?:\s*[,，、;；]\s*第?\s*\d{1,2}(?:\s*[-~–—到至]\s*\d{1,2})?(?:\s*周)?(?:\s*[\(（\[]?[单双]周?[\)）\]])?)*)/g, function (m) {
          return /周/.test(m) ? ' ' : m;
        })
        .replace(/[\(（\[]?[单双]周[\)）\]]?/g, ' ')
        .replace(/\d{1,2}:\d{2}\s*[-~–—到至]\s*\d{1,2}:\d{2}/g, ' ')
        .replace(/\d{1,2}(?:\.\d{1,2})?\s*学分/g, ' ')
        .replace(/(?:@|(?:教室|地点)[：:]\s*)[^\s,|，、;；]+/g, ' ')
        .replace(/(?:(?:老师|教师)[：:]\s*)[^\s,|，、;；]+/g, ' ')
        .replace(/[\u4e00-\u9fa5]{1,4}(?:老师|教授|讲师)/g, ' ')
        .replace(/备注[：:]\s*[^|\n]+$/g, ' ');

      var tokens = stripped.split(/[\t|,，;；]+|\s{2,}|\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
      var name = '';
      for (var t = 0; t < tokens.length; t++) {
        var tk = tokens[t];
        if (!name) {
          name = tk;
        } else if (!location && /(?:楼|教|室|机房|操场|馆|厅|\d{3,4})/.test(tk)) {
          location = tk;
        } else if (!teacher && /^[\u4e00-\u9fa5]{2,4}$/.test(tk)) {
          teacher = tk;
        } else if (!notes) {
          notes = tk;
        }
      }

      if (name) {
        var segsT = wInfo.segments || [{ startWeek: wInfo.startWeek, endWeek: wInfo.endWeek, weekType: wInfo.weekType }];
        for (var st = 0; st < segsT.length; st++) {
          courses.push({
            name: name.slice(0, 40),
            day: day,
            startPeriod: Math.max(1, Math.min(10, sp)),
            endPeriod: Math.max(sp, Math.min(10, ep)),
            startWeek: segsT[st].startWeek,
            endWeek: segsT[st].endWeek,
            weekType: segsT[st].weekType,
            customStart: ct.customStart,
            customEnd: ct.customEnd,
            location: location.slice(0, 40),
            teacher: teacher.slice(0, 24),
            credits: credits,
            notes: notes.slice(0, 80)
          });
        }
      }
    }
    return finalizeParsedCourses(courses);
  }

  function isValidHHMM(str) {
    return typeof str === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(str.trim());
  }

  function finalizeParsedCourses(list) {
    var colors = TT.store ? TT.store.getPresetColors() : [{ value: '#e76f51' }];
    var colorByName = Object.create(null);
    var colorCursor = 0;
    var seen = Object.create(null);
    var out = [];

    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c || !c.name) continue;
      var name = String(c.name).trim().slice(0, 40);
      var day = parseInt(c.day, 10);
      var sp = parseInt(c.startPeriod, 10);
      var ep = parseInt(c.endPeriod, 10);
      if (!name || !(day >= 1 && day <= 7) || !(sp >= 1 && sp <= 10)) continue;
      if (!(ep >= sp && ep <= 10)) ep = sp;

      var sw = parseInt(c.startWeek, 10);
      if (!(sw >= 1 && sw <= 30)) sw = 1;
      var ew = parseInt(c.endWeek, 10);
      if (!(ew >= sw && ew <= 30)) ew = Math.max(sw, 20);
      var wt = c.weekType === 'odd' || c.weekType === 'even' ? c.weekType : 'all';
      if (sw === ew && ((wt === 'odd' && sw % 2 === 0) || (wt === 'even' && sw % 2 === 1))) {
        continue;
      }

      var cs = isValidHHMM(c.customStart) ? c.customStart.trim() : '';
      var ce = isValidHHMM(c.customEnd) ? c.customEnd.trim() : '';
      if (!cs || !ce || ce <= cs) {
        cs = '';
        ce = '';
      }

      var dedupKey = [name, day, sp, ep, sw, ew, wt].join('|');
      if (seen[dedupKey]) continue;
      seen[dedupKey] = true;

      var color = c.color && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : colorByName[name];
      if (!color) {
        color = colors[colorCursor % colors.length].value;
        colorByName[name] = color;
        colorCursor += 1;
      }

      out.push({
        name: name,
        day: day,
        startPeriod: sp,
        endPeriod: ep,
        startWeek: sw,
        endWeek: ew,
        weekType: wt,
        customStart: cs,
        customEnd: ce,
        location: String(c.location || '').trim().slice(0, 40),
        teacher: String(c.teacher || '').trim().slice(0, 24),
        credits: String(c.credits || '').trim().slice(0, 8),
        notes: String(c.notes || '').trim().slice(0, 80),
        color: color
      });
    }
    return out;
  }

  // 统一文件导入入口（自动按扩展名分发 Word / Excel / CSV / PDF / TXT，含 25MB 体积安全上限）
  function parseFile(file) {
    if (!file) return Promise.reject(new Error('请先选择需要导入的课表文件'));
    if (typeof file.size === 'number' && file.size > MAX_IMPORT_FILE_BYTES) {
      return Promise.reject(new Error('文件体积超过 25MB 安全上限，请压缩文件、导出单学期课表或改用 CSV/口令导入'));
    }
    var name = String(file.name || '').toLowerCase();

    function readBuf() {
      if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = function () { reject(new Error('文件读取失败')); };
        reader.readAsArrayBuffer(file);
      });
    }

    return readBuf().then(function (buf) {
      if (buf && buf.byteLength > MAX_IMPORT_FILE_BYTES) {
        throw new Error('文件体积超过 25MB 安全上限，请压缩文件、导出单学期课表或改用 CSV/口令导入');
      }
      var parsePromise;
      if (/\.docx$/.test(name)) parsePromise = parseDocx(buf);
      else if (/\.xlsx$/.test(name)) parsePromise = parseXlsx(buf);
      else if (/\.(xls|csv|tsv)$/.test(name)) parsePromise = parseXlsOrCsv(buf, name);
      else if (/\.pdf$/.test(name)) parsePromise = parsePdf(buf);
      else if (/\.txt$/.test(name)) {
        var txt = decodeBytesSmart(new Uint8Array(buf));
        var txtCourses = parseTextToCourses(txt);
        parsePromise = Promise.resolve({
          format: '纯文本 (.txt)',
          courses: txtCourses,
          periodsInfo: resolveImportedPeriods(null, txtCourses),
          rawText: txt
        });
      } else if (/\.doc$/.test(name)) {
        throw new Error('暂不支持旧版二进制 .doc，请在 Word/WPS 中另存为 .docx 后再导入');
      } else {
        throw new Error('暂不支持该文件类型，请选择 .docx / .xlsx / .xls / .csv / .pdf / .txt');
      }
      return parsePromise.then(function (res) {
        if (res && !res.termHint) {
          res.termHint = detectAcademicTermHint(res.rawText || '', file.name || '');
        } else if (res && res.termHint && !res.termHint.detectedTermKey && file.name) {
          var fromFile = detectAcademicTermHint('', file.name);
          if (fromFile && fromFile.detectedTermKey) {
            res.termHint.detectedTermKey = fromFile.detectedTermKey;
          }
        }
        return res;
      });
    });
  }

  // 下载标准 Excel/CSV 导入模板（含 UTF-8 BOM，双击直接用 Excel 打开不乱码）
  function downloadCsvTemplate() {
    var rows = [
      ['课程名称', '星期', '节次', '周数', '教室', '老师', '学分', '自定义时间', '备注'],
      ['高等数学', '周一', '1-2节', '1-18周', '教三 201', '陈明远', '5', '', '带习题集'],
      ['大学物理', '周二', '7-8节', '1-18周(双)', '教二 108', '王建国', '3.5', '', '双周实验讲解'],
      ['体育', '周三', '5-6节', '1-18周(单)', '南区操场', '刘健', '1', '', '单周上课'],
      ['程序设计实验', '周五', '9-10节', '2-16周', '实验楼 B402', '周志强', '2', '19:00-20:50', '自定义晚课时间']
    ];
    var csv = '\uFEFF' + rows.map(function (r) {
      return r.map(function (cell) {
        return '"' + String(cell).replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');
    triggerDownload(csv, '课表小镇-导入模板.csv', 'text/csv;charset=utf-8');
  }

  // ==================== 分享口令导入与导出 (#TT1:...#) ====================
  function encodePasscode(state, options) {
    var opts = options || {};
    var hideLocation = Boolean(opts.hideLocation);
    var courses = (state && state.courses) || [];
    var sem = (state && state.semester) || (TT.store ? TT.store.getSemester() : { startDate: '2026-08-31', totalWeeks: 20 });
    var nickname = String(opts.nickname !== undefined ? opts.nickname : (state && state.nickname) || '同学').trim().slice(0, 8) || '同学';

    var payload = {
      v: 2,
      n: nickname,
      s: [sem.startDate, sem.totalWeeks],
      c: courses.map(function (c) {
        var wt = c.weekType === 'odd' ? 'o' : (c.weekType === 'even' ? 'e' : 'a');
        return [
          c.name,
          hideLocation ? '' : (c.location || ''),
          c.day,
          c.startPeriod,
          c.endPeriod,
          c.color || '#e76f51',
          c.startWeek || 1,
          c.endWeek || 20,
          wt,
          c.credits || '',
          c.teacher || '',
          c.customStart || '',
          c.customEnd || '',
          c.notes || ''
        ];
      })
    };

    var curPeriods = (state && Array.isArray(state.periods) && state.periods.length > 0)
      ? state.periods
      : (TT.store ? TT.store.getPeriods() : []);
    if (
      curPeriods.length > 0 &&
      TT.store &&
      typeof TT.store.getDefaultPeriods === 'function' &&
      typeof TT.store.periodsEqual === 'function' &&
      !TT.store.periodsEqual(curPeriods, TT.store.getDefaultPeriods())
    ) {
      payload.p = curPeriods.map(function (x) { return [x.start, x.end]; });
    }

    var activeTermMeta = TT.store && typeof TT.store.getActiveTerm === 'function' ? TT.store.getActiveTerm() : null;
    if (activeTermMeta && activeTermMeta.termKey) {
      payload.tk = activeTermMeta.termKey;
      payload.tl = activeTermMeta.label;
    }

    var token = encodeBase64Url(JSON.stringify(payload));
    var code = '#TT1:' + token + '#';
    var message = '【课表小镇分享口令】复制整段打开「课表小镇 → 导入课表 → 分享口令」，即可导入「' + nickname + '」的 ' + courses.length + ' 个课程时段：\n' + code;
    return { code: code, message: message, count: courses.length };
  }

  function decodePasscode(rawInput) {
    var str = String(rawInput || '').trim();
    if (!str) {
      return { ok: false, error: '请先粘贴同学发来的课表分享口令' };
    }

    // 兼容直接粘贴 #share=... 或大写 #SHARE=... 串门链接，一键也能当课表导入！
    var shareMatch = str.match(/#?share=([A-Za-z0-9\-_]+)/i);
    if (shareMatch && TT.share && typeof TT.share.decodeShareHash === 'function') {
      var res = TT.share.decodeShareHash('#share=' + shareMatch[1]);
      if (res && res.ok && res.state && res.state.courses) {
        var shareCourses = finalizeParsedCourses(res.state.courses);
        if (shareCourses.length === 0) {
          return { ok: false, error: '该串门链接中没有包含有效的课程安排' };
        }
        return {
          ok: true,
          nickname: res.nickname || '同学',
          semester: res.state.semester || null,
          courses: shareCourses
        };
      }
    }

    var m = str.match(/#?TT1:([A-Za-z0-9\-_]+)#?/);
    if (!m) {
      return { ok: false, error: '未识别到有效口令，请确认包含完整的 #TT1:...# 分享口令或串门链接' };
    }

    try {
      var data = JSON.parse(decodeBase64Url(m[1]));
      if (!data || typeof data !== 'object' || !Array.isArray(data.c)) {
        return { ok: false, error: '分享口令内容已损坏或版本不兼容' };
      }
      var courses = [];
      var maxImportRows = Math.min(data.c.length, 200);
      for (var i = 0; i < maxImportRows; i++) {
        var row = data.c[i];
        if (!Array.isArray(row) || row.length < 6) continue;
        var wtRaw = row[8];
        var wt = wtRaw === 'o' || wtRaw === 'odd' ? 'odd' : (wtRaw === 'e' || wtRaw === 'even' ? 'even' : 'all');
        courses.push({
          name: row[0],
          location: row[1],
          day: row[2],
          startPeriod: row[3],
          endPeriod: row[4],
          color: row[5],
          startWeek: row[6] || 1,
          endWeek: row[7] || 20,
          weekType: wt,
          credits: row[9] || '',
          teacher: row[10] || '',
          customStart: row[11] || '',
          customEnd: row[12] || '',
          notes: row[13] || ''
        });
      }
      var finalCourses = finalizeParsedCourses(courses);
      if (finalCourses.length === 0) {
        return { ok: false, error: '口令中没有包含有效的课程安排' };
      }
      var rawSem = Array.isArray(data.s) && data.s.length >= 2
        ? { startDate: String(data.s[0]), totalWeeks: parseInt(data.s[1], 10) }
        : null;
      var sem = rawSem
        ? (TT.store && typeof TT.store.sanitizeSemester === 'function'
            ? TT.store.sanitizeSemester(rawSem)
            : { startDate: /^\d{4}-\d{2}-\d{2}$/.test(rawSem.startDate) ? rawSem.startDate : '2026-08-31', totalWeeks: Math.max(1, Math.min(30, rawSem.totalWeeks || 20)) })
        : null;
      var passcodeClockMap = null;
      if (Array.isArray(data.p) && data.p.length > 0) {
        passcodeClockMap = Object.create(null);
        for (var pi = 0; pi < Math.min(12, data.p.length); pi++) {
          var prItem = data.p[pi];
          if (Array.isArray(prItem) && prItem.length >= 2 && isValidHHMM(prItem[0]) && isValidHHMM(prItem[1]) && prItem[1] > prItem[0]) {
            passcodeClockMap[pi + 1] = { start: prItem[0].trim(), end: prItem[1].trim() };
          }
        }
      }
      var passcodeTermHint = null;
      if (typeof data.tk === 'string' && data.tk && TT.store && typeof TT.store.getTermCatalogItem === 'function') {
        var catTk = TT.store.getTermCatalogItem(data.tk);
        if (catTk) {
          passcodeTermHint = {
            academicYearStart: 0,
            academicYearEnd: 0,
            half: catTk.half,
            detectedTermKey: catTk.key,
            displayText: catTk.label
          };
        }
      }
      return {
        ok: true,
        nickname: typeof data.n === 'string' && data.n.trim() ? data.n.trim().slice(0, 8) : '同学',
        semester: sem,
        periodsInfo: resolveImportedPeriods(passcodeClockMap, finalCourses),
        termHint: passcodeTermHint,
        courses: finalCourses
      };
    } catch (err) {
      return { ok: false, error: '分享口令解析失败，请确认复制完整未被截断' };
    }
  }

  // ==================== 导出标准 RFC 5545 日历文件 (.ics) ====================
  function escapeIcsText(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  function formatIcsLocalDateTime(dateObj, hhmm) {
    var parts = String(hhmm || '08:00').split(':');
    var hh = pad2(parseInt(parts[0], 10) || 0);
    var mm = pad2(parseInt(parts[1], 10) || 0);
    return (
      dateObj.getFullYear() +
      pad2(dateObj.getMonth() + 1) +
      pad2(dateObj.getDate()) +
      'T' + hh + mm + '00'
    );
  }

  function formatIcsUtcStamp(d) {
    return (
      d.getUTCFullYear() +
      pad2(d.getUTCMonth() + 1) +
      pad2(d.getUTCDate()) +
      'T' +
      pad2(d.getUTCHours()) +
      pad2(d.getUTCMinutes()) +
      pad2(d.getUTCSeconds()) +
      'Z'
    );
  }

  // 按 RFC 5545 规范在 UTF-8 75 字节边界自动折行（不截断中文多字节字符）
  function foldIcsLine(line) {
    var str = String(line || '');
    var out = [];
    var cur = '';
    var curBytes = 0;
    var limit = 75;
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      var charStr = str[i];
      var byteLen = 1;
      // 处理代理对（Emoji 等 4 字节字符）
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
        charStr += str[i + 1];
        i += 1;
        byteLen = 4;
      } else if (code >= 0x800) {
        byteLen = 3;
      } else if (code >= 0x80) {
        byteLen = 2;
      }
      if (curBytes + byteLen > limit && cur.length > 0) {
        out.push(cur);
        cur = ' ' + charStr;
        curBytes = 1 + byteLen;
      } else {
        cur += charStr;
        curBytes += byteLen;
      }
    }
    if (cur.length > 0) out.push(cur);
    return out.join('\r\n');
  }

  function generateICS(state, options) {
    var opts = options || {};
    var courses = (state && state.courses) || [];
    var periods = (state && state.periods) || (TT.store ? TT.store.getPeriods() : []);
    var rawSemIcs = (state && state.semester) || (TT.store ? TT.store.getSemester() : { startDate: '2026-08-31', totalWeeks: 20 });
    var sem = TT.store && typeof TT.store.sanitizeSemester === 'function'
      ? TT.store.sanitizeSemester(rawSemIcs)
      : rawSemIcs;
    var alarmMin = typeof opts.alarmMinutes === 'number' ? opts.alarmMinutes : 15;
    var now = opts.now || new Date();
    var dtStamp = formatIcsUtcStamp(now);
    var calName = (state && state.nickname ? state.nickname + '的课表小镇' : '课表小镇课表');

    var startParts = String(sem.startDate || '2026-08-31').split('-');
    var semStart = new Date(
      parseInt(startParts[0], 10),
      parseInt(startParts[1], 10) - 1,
      parseInt(startParts[2], 10),
      0, 0, 0, 0
    );

    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Timetable Town//Campus Schedule v1.0//ZH',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + escapeIcsText(calName),
      'X-WR-TIMEZONE:Asia/Shanghai',
      'BEGIN:VTIMEZONE',
      'TZID:Asia/Shanghai',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0800',
      'TZOFFSETTO:+0800',
      'TZNAME:CST',
      'END:STANDARD',
      'END:VTIMEZONE'
    ];

    var semTotal = Math.max(1, Math.min(30, parseInt(sem.totalWeeks, 10) || 20));
    var eventCount = 0;
    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (!c || !c.name || !(c.day >= 1 && c.day <= 7)) continue;
      var sw = Math.max(1, Math.min(30, parseInt(c.startWeek, 10) || 1));
      if (sw > semTotal) continue;
      var ew = Math.min(semTotal, Math.max(sw, Math.min(30, parseInt(c.endWeek, 10) || semTotal)));
      var wt = c.weekType === 'odd' || c.weekType === 'even' ? c.weekType : 'all';

      var firstWeek = sw;
      if (wt === 'odd' && firstWeek % 2 === 0) firstWeek += 1;
      if (wt === 'even' && firstWeek % 2 === 1) firstWeek += 1;
      if (firstWeek > ew) continue;

      var interval = wt === 'all' ? 1 : 2;
      var count = Math.floor((ew - firstWeek) / interval) + 1;
      var offsetDays = (firstWeek - 1) * 7 + (c.day - 1);
      var firstDate = new Date(semStart.getFullYear(), semStart.getMonth(), semStart.getDate() + offsetDays);

      var startP = periods[(c.startPeriod || 1) - 1];
      var endP = periods[(c.endPeriod || c.startPeriod || 1) - 1];
      var hasCustomClock = isValidHHMM(c.customStart) && isValidHHMM(c.customEnd) && c.customEnd.trim() > c.customStart.trim();
      var startClock = hasCustomClock ? c.customStart.trim() : (startP ? startP.start : '08:00');
      var endClock = hasCustomClock ? c.customEnd.trim() : (endP ? endP.end : '09:40');

      var periodDesc = c.startPeriod === c.endPeriod
        ? '第 ' + c.startPeriod + ' 节'
        : '第 ' + c.startPeriod + '–' + c.endPeriod + ' 节';
      var weekDesc = TT.store
        ? TT.store.formatWeeksLabel({ startWeek: sw, endWeek: ew, weekType: wt })
        : ('第 ' + sw + '–' + ew + ' 周');

      var descParts = ['节次：' + periodDesc, '周数：' + weekDesc];
      if (c.teacher) descParts.push('老师：' + c.teacher);
      if (c.credits) descParts.push('学分：' + c.credits);
      if (c.notes) descParts.push('备注：' + c.notes);

      var safeUid = String(c.id || ('course_' + i)).replace(/[^A-Za-z0-9_\-.]/g, '_');
      var uid = safeUid + '_' + i + '@timetable-town.local';

      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + uid);
      lines.push('DTSTAMP:' + dtStamp);
      lines.push('DTSTART;TZID=Asia/Shanghai:' + formatIcsLocalDateTime(firstDate, startClock));
      lines.push('DTEND;TZID=Asia/Shanghai:' + formatIcsLocalDateTime(firstDate, endClock));
      if (count > 1) {
        lines.push('RRULE:FREQ=WEEKLY;INTERVAL=' + interval + ';COUNT=' + count);
      }
      lines.push('SUMMARY:' + escapeIcsText(c.name));
      if (c.location) {
        lines.push('LOCATION:' + escapeIcsText(c.location));
      }
      lines.push('DESCRIPTION:' + escapeIcsText(descParts.join('\n')));

      if (alarmMin > 0) {
        lines.push('BEGIN:VALARM');
        lines.push('ACTION:DISPLAY');
        lines.push('TRIGGER:-PT' + alarmMin + 'M');
        lines.push('DESCRIPTION:' + escapeIcsText('还有 ' + alarmMin + ' 分钟上课：' + c.name + (c.location ? ' @' + c.location : '')));
        lines.push('END:VALARM');
      }

      lines.push('END:VEVENT');
      eventCount += 1;
    }

    lines.push('END:VCALENDAR');
    return {
      content: lines.map(foldIcsLine).join('\r\n') + '\r\n',
      eventCount: eventCount
    };
  }

  function triggerDownload(content, filename, mimeType, shareTitle) {
    if (TT.native && typeof TT.native.isNative === 'function' && TT.native.isNative()) {
      TT.native.exportTextFile(content, filename, mimeType, shareTitle || filename);
      return true;
    }
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
    var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  }

  function downloadICS(state, options) {
    var res = generateICS(state, options);
    if (res.eventCount === 0) return res;
    var nick = state && state.nickname ? state.nickname + '-' : '';
    triggerDownload(res.content, nick + '课表小镇日历.ics', 'text/calendar;charset=utf-8', '导出课表日历 (.ics)');
    return res;
  }

  TT.io = {
    parseFile: parseFile,
    parseDocx: parseDocx,
    parseXlsx: parseXlsx,
    parseXlsOrCsv: parseXlsOrCsv,
    parsePdf: parsePdf,
    parseTextToCourses: parseTextToCourses,
    parseGridToCourses: parseGridToCourses,
    resolveImportedPeriods: resolveImportedPeriods,
    detectAcademicTermHint: detectAcademicTermHint,
    downloadCsvTemplate: downloadCsvTemplate,
    encodePasscode: encodePasscode,
    decodePasscode: decodePasscode,
    generateICS: generateICS,
    downloadICS: downloadICS
  };
})(window.TT = window.TT || {});
