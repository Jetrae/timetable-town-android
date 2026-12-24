(function (TT) {
  'use strict';

  var LOGICAL_W = 320;
  var LOGICAL_H = 240;

  // 11 个主地块（避开四角，预留宿舍/图书馆/食堂/操场空地）
  var PRIME_SLOTS = [
    { id: 'r1c1', cx: 96, baseY: 90, row: 0 },
    { id: 'r1c2', cx: 160, baseY: 90, row: 0 },
    { id: 'r1c3', cx: 224, baseY: 90, row: 0 },
    { id: 'r2c1', cx: 36, baseY: 149, row: 1 },
    { id: 'r2c2', cx: 98, baseY: 149, row: 1 },
    { id: 'r2c3', cx: 160, baseY: 149, row: 1 },
    { id: 'r2c4', cx: 222, baseY: 149, row: 1 },
    { id: 'r2c5', cx: 284, baseY: 149, row: 1 },
    { id: 'r3c1', cx: 96, baseY: 207, row: 2 },
    { id: 'r3c2', cx: 160, baseY: 207, row: 2 },
    { id: 'r3c3', cx: 224, baseY: 207, row: 2 }
  ];

  // 当不同课程数超过 11 门时的备用扩展地块（完全避开四角固定设施）
  var OVERFLOW_SLOTS = [
    { id: 'ov1', cx: 128, baseY: 90, row: 0 },
    { id: 'ov2', cx: 192, baseY: 90, row: 0 },
    { id: 'ov3', cx: 128, baseY: 207, row: 2 },
    { id: 'ov4', cx: 192, baseY: 207, row: 2 },
    { id: 'ov5', cx: 67, baseY: 149, row: 1 },
    { id: 'ov6', cx: 129, baseY: 149, row: 1 },
    { id: 'ov7', cx: 191, baseY: 149, row: 1 },
    { id: 'ov8', cx: 253, baseY: 149, row: 1 }
  ];

  // 空状态牌子点击区域（逻辑坐标）
  var EMPTY_SIGN_HIT = {
    type: 'empty-sign',
    x: 102,
    y: 102,
    w: 116,
    h: 58
  };

  // 左下角固定建筑：宿舍（v0.3 新增）
  var DORM_SLOT = {
    cx: 34,
    baseY: 207,
    w: 32,
    h: 28,
    hitBox: { x: 14, y: 176, w: 40, h: 46 }
  };

  // 夜晚固定星星坐标（逻辑画布天空区）
  var NIGHT_STARS = [
    [18, 7], [42, 16], [68, 9], [95, 20], [118, 6],
    [146, 15], [174, 8], [198, 19], [222, 10], [248, 17],
    [296, 12], [308, 24], [82, 26], [160, 27]
  ];

  // FNV-1a 32位稳定字符串哈希
  function hashString(str) {
    var hash = 2166136261;
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  // 按周总课时决定建筑规模：1-2节小屋，3-4节中楼，5节以上大楼
  function getBuildingSize(totalPeriods) {
    if (totalPeriods >= 5) {
      return { size: 'large', label: '大楼', w: 38, h: 38 };
    }
    if (totalPeriods >= 3) {
      return { size: 'medium', label: '中楼', w: 34, h: 30 };
    }
    return { size: 'small', label: '小屋', w: 28, h: 24 };
  }

  // 返回各建筑规模在 1:1 比例下的真实绘制外框（按等级含 Lv2 加高/烟囱、Lv3 花园、Lv4 屋顶荣誉旗）
  function getBuildingDrawExtents(size, level) {
    var lv = level !== undefined ? level : 4;
    var hasGarden = lv >= 3;
    var hasExtra = lv >= 2;
    var hasFlag = lv >= 4;
    if (size === 'large') {
      var topL = 38 + (hasExtra ? 5 : 0) + (hasFlag ? 9 : 2);
      return {
        left: hasGarden ? 23 : 20,
        right: hasGarden ? 24 : 20,
        top: topL,
        bottom: 2
      };
    }
    if (size === 'medium') {
      var topM = 30 + (hasExtra ? 6 : 0) + (hasFlag ? 7 : 0);
      return {
        left: hasGarden ? 21 : 18,
        right: hasGarden ? 22 : 18,
        top: topM,
        bottom: 2
      };
    }
    var topS = 24 + (hasExtra ? 6 : 0) + (hasFlag ? 6 : 0);
    return {
      left: hasGarden ? 18 : 15,
      right: hasGarden ? 19 : 15,
      top: topS,
      bottom: 2
    };
  }

  // 计算单栋建筑在指定等级下（默认 Lv4 满级极限）的逻辑像素绘制边界框
  function getBuildingDrawBounds(b, level) {
    var ext = getBuildingDrawExtents(b.size, level !== undefined ? level : 4);
    var s = b.drawScale || 1;
    var left = Math.floor(b.cx - ext.left * s);
    var top = Math.floor(b.baseY - ext.top * s);
    var right = Math.ceil(b.cx + ext.right * s);
    var bottom = Math.ceil(b.baseY + ext.bottom * s);
    return { x: left, y: top, w: right - left, h: bottom - top };
  }

  // 按课程名去重并聚合同一门课的所有上课时段（无原型链防 constructor/__proto__ 等保留字碰撞）
  function groupCoursesByName(courses) {
    var list = Array.isArray(courses) ? courses : [];
    var map = Object.create(null);
    var groups = [];

    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c || !c.name) continue;
      var key = c.name.trim();
      if (!key) continue;

      var span = Math.max(1, (c.endPeriod || 1) - (c.startPeriod || 1) + 1);
      if (!map[key]) {
        map[key] = {
          key: key,
          name: key,
          color: c.color || '#e76f51',
          courses: [],
          locations: [],
          totalPeriods: 0
        };
        groups.push(map[key]);
      }

      var grp = map[key];
      grp.courses.push(c);
      grp.totalPeriods += span;
      if (c.location && grp.locations.indexOf(c.location) === -1) {
        grp.locations.push(c.location);
      }
    }

    for (var j = 0; j < groups.length; j++) {
      var g = groups[j];
      g.courses.sort(function (a, b) {
        if (a.day !== b.day) return a.day - b.day;
        return a.startPeriod - b.startPeriod;
      });
      var spec = getBuildingSize(g.totalPeriods);
      g.size = spec.size;
      g.sizeLabel = spec.label;
      g.width = spec.w;
      g.height = spec.h;
    }

    return groups;
  }

  // 预计算建筑立体明暗调色板（在 computeLayout 中算一次，绘制帧零 shadeHex 开销）
  function computeBuildingPalette(color, size) {
    var wall = color || '#e76f51';
    var isLarge = size === 'large';
    return {
      wall: wall,
      wallLight: shadeHex(wall, 1.15),
      wallDark: shadeHex(wall, 0.82),
      roof: shadeHex(wall, isLarge ? 0.64 : 0.65),
      roofLight: shadeHex(wall, 0.78),
      roofDark: shadeHex(wall, isLarge ? 0.46 : 0.48)
    };
  }

  // 基于稳定哈希把建筑分配到网格：<=11 门走固定黄金地块；>11 门切换为无重叠自适应网格（支持 60+ 门不重合）
  function computeLayoutUncached(courses) {
    var groups = groupCoursesByName(courses);
    var buildings = [];

    if (groups.length <= PRIME_SLOTS.length) {
      var usedPrime = {};
      for (var i = 0; i < groups.length; i++) {
        var grp = groups[i];
        var h = hashString(grp.key);
        var slot = null;
        var primeStart = h % PRIME_SLOTS.length;
        for (var p = 0; p < PRIME_SLOTS.length; p++) {
          var idx = (primeStart + p) % PRIME_SLOTS.length;
          if (!usedPrime[idx]) {
            usedPrime[idx] = true;
            slot = PRIME_SLOTS[idx];
            break;
          }
        }
        var halfW = Math.ceil(grp.width / 2);
        var primeObj = {
          key: grp.key,
          name: grp.name,
          color: grp.color,
          palette: computeBuildingPalette(grp.color, grp.size),
          courses: grp.courses,
          locations: grp.locations,
          totalPeriods: grp.totalPeriods,
          size: grp.size,
          sizeLabel: grp.sizeLabel,
          width: grp.width,
          height: grp.height,
          drawScale: 1,
          isAdaptive: false,
          cellW: 60,
          slotId: slot.id,
          cx: slot.cx,
          baseY: slot.baseY,
          row: slot.row,
          hitBox: {
            x: slot.cx - Math.max(halfW + 6, 26),
            y: slot.baseY - grp.height - 4,
            w: Math.max((halfW + 6) * 2, 52),
            h: grp.height + 20
          }
        };
        primeObj.maxDrawBox = getBuildingDrawBounds(primeObj, 4);
        buildings.push(primeObj);
      }
    } else {
      // 超出 11 门不同课程：按稳定哈希排序，并为每栋楼计算等比 drawScale，确保 Lv1–Lv4 实际绘制外框与 hitBox 均 0 重叠且避开四角设施
      var sortedGroups = groups.slice().sort(function (a, b) {
        var ha = hashString(a.key);
        var hb = hashString(b.key);
        if (ha !== hb) return ha - hb;
        return a.key < b.key ? -1 : 1;
      });

      var total = sortedGroups.length;
      var rowSpecs = [];
      var weightSum = 0;

      if (total <= 17) {
        // 12–17 门常见重课表：3 行舒展纵距，中行严格落在 y∈[104,168] 享全宽
        var rows3 = [
          { bandTop: 48, bandBottom: 95, safeLeft: 58, safeRight: 262 },
          { bandTop: 104, bandBottom: 168, safeLeft: 10, safeRight: 310 },
          { bandTop: 175, bandBottom: 218, safeLeft: 56, safeRight: 258 }
        ];
        for (var r3 = 0; r3 < rows3.length; r3++) {
          var p3 = rows3[r3];
          var sp3 = p3.safeRight - p3.safeLeft;
          rowSpecs.push({
            row: r3,
            bandTop: p3.bandTop,
            bandBottom: p3.bandBottom,
            safeLeft: p3.safeLeft,
            safeRight: p3.safeRight,
            spanW: sp3,
            count: 0
          });
          weightSum += sp3;
        }
      } else if (total <= 26) {
        // 18–26 门高频重载课表：4 行无重叠分带，中间 2 行严格落在 y∈[104,172] 避开四角设施
        var presetRows = [
          { bandTop: 48, bandBottom: 96, safeLeft: 58, safeRight: 262 },
          { bandTop: 104, bandBottom: 136, safeLeft: 10, safeRight: 310 },
          { bandTop: 139, bandBottom: 171, safeLeft: 10, safeRight: 310 },
          { bandTop: 176, bandBottom: 218, safeLeft: 56, safeRight: 258 }
        ];
        for (var pr = 0; pr < presetRows.length; pr++) {
          var pRow = presetRows[pr];
          var pSpan = pRow.safeRight - pRow.safeLeft;
          rowSpecs.push({
            row: pr,
            bandTop: pRow.bandTop,
            bandBottom: pRow.bandBottom,
            safeLeft: pRow.safeLeft,
            safeRight: pRow.safeRight,
            spanW: pSpan,
            count: 0
          });
          weightSum += pSpan;
        }
      } else {
        var numRows = Math.max(5, Math.ceil(Math.sqrt(total * 0.72)));
        var yTop = 48;
        var yBottom = 218;
        var rowGap = 2;
        var bandH = Math.max(12, Math.floor((yBottom - yTop - (numRows - 1) * rowGap) / numRows));

        for (var r = 0; r < numRows; r++) {
          var bTop = yTop + r * (bandH + rowGap);
          var bBot = bTop + bandH;
          var safeLeft = 10;
          var safeRight = 310;
          // 图书馆 x:[10,56] y:[54,102]、食堂 x:[264,310] y:[54,102]
          if (bTop < 104) {
            safeLeft = Math.max(safeLeft, 58);
            safeRight = Math.min(safeRight, 262);
          }
          // 宿舍 x:[14,54] y:[176,222]、操场 x:[260,310] y:[175,221]
          if (bBot > 173) {
            safeLeft = Math.max(safeLeft, 56);
            safeRight = Math.min(safeRight, 258);
          }
          var spanW = Math.max(40, safeRight - safeLeft);
          rowSpecs.push({
            row: r,
            bandTop: bTop,
            bandBottom: bBot,
            safeLeft: safeLeft,
            safeRight: safeRight,
            spanW: spanW,
            count: 0
          });
          weightSum += spanW;
        }
      }

      var assigned = 0;
      for (var r1 = 0; r1 < rowSpecs.length; r1++) {
        var quota = Math.max(1, Math.floor((total * rowSpecs[r1].spanW) / weightSum));
        rowSpecs[r1].count = quota;
        assigned += quota;
      }
      var cursorRow = 0;
      while (assigned < total) {
        var bestIdx = cursorRow % rowSpecs.length;
        var bestCellW = -1;
        for (var rr = 0; rr < rowSpecs.length; rr++) {
          var cw = rowSpecs[rr].spanW / (rowSpecs[rr].count + 1);
          if (cw > bestCellW) {
            bestCellW = cw;
            bestIdx = rr;
          }
        }
        rowSpecs[bestIdx].count += 1;
        assigned += 1;
        cursorRow += 1;
      }
      while (assigned > total) {
        var maxIdx = 0;
        for (var r2 = 1; r2 < rowSpecs.length; r2++) {
          if (rowSpecs[r2].count > rowSpecs[maxIdx].count) maxIdx = r2;
        }
        if (rowSpecs[maxIdx].count <= 1) break;
        rowSpecs[maxIdx].count -= 1;
        assigned -= 1;
      }

      var gPtr = 0;
      for (var rIdx = 0; rIdx < rowSpecs.length && gPtr < total; rIdx++) {
        var spec = rowSpecs[rIdx];
        var cols = spec.count;
        var cellW = spec.spanW / cols;
        var bandHeight = spec.bandBottom - spec.bandTop;
        for (var col = 0; col < cols && gPtr < total; col++) {
          var gItem = sortedGroups[gPtr];
          var cellLeft = spec.safeLeft + col * cellW;
          var cellRight = cellLeft + cellW;
          var maxExt = getBuildingDrawExtents(gItem.size, 4);
          var fullW = maxExt.left + maxExt.right;
          var fullH = maxExt.top + maxExt.bottom;
          // 留出 >=2px 纵横间隙并吸收整数取整误差，确保 Lv4 满级建筑（含花园/烟囱/顶旗）绘制外框严格零重叠
          var availW = Math.max(4, cellW - 4);
          var availH = Math.max(6, bandHeight - 2);
          var drawScale = Math.min(1, availW / fullW, availH / fullH);
          drawScale = Math.max(0.15, Math.floor(drawScale * 1000) / 1000);

          var scaledLeft = maxExt.left * drawScale;
          var scaledRight = maxExt.right * drawScale;
          var scaledBottom = maxExt.bottom * drawScale;
          var cx = Math.round(cellLeft + cellW / 2);
          if (cx - scaledLeft < cellLeft + 1) cx = Math.ceil(cellLeft + 1 + scaledLeft);
          if (cx + scaledRight > cellRight - 1) cx = Math.floor(cellRight - 1 - scaledRight);
          var baseY = Math.floor(spec.bandBottom - scaledBottom);

          var adObj = {
            key: gItem.key,
            name: gItem.name,
            color: gItem.color,
            palette: computeBuildingPalette(gItem.color, gItem.size),
            courses: gItem.courses,
            locations: gItem.locations,
            totalPeriods: gItem.totalPeriods,
            size: gItem.size,
            sizeLabel: gItem.sizeLabel,
            width: gItem.width,
            height: gItem.height,
            drawScale: drawScale,
            isAdaptive: true,
            cellW: cellW,
            slotId: 'ad_' + rIdx + '_' + col,
            cx: cx,
            baseY: baseY,
            row: rIdx,
            hitBox: null,
            maxDrawBox: null
          };
          var maxBox = getBuildingDrawBounds(adObj, 4);
          adObj.maxDrawBox = maxBox;
          adObj.hitBox = { x: maxBox.x, y: maxBox.y, w: maxBox.w, h: maxBox.h };
          buildings.push(adObj);
          gPtr += 1;
        }
      }
    }

    // 按纵坐标从上到下排序绘制，确保透视遮挡自然
    buildings.sort(function (a, b) {
      if (a.baseY !== b.baseY) return a.baseY - b.baseY;
      return a.cx - b.cx;
    });

    return buildings;
  }

  // ==================== 像素绘制工具 ====================
  var EMPTY_ARRAY = [];
  var PIXEL_THROTTLE_SEC = 0.14; // ~7.1Hz 量化分桶（匹配 3.2–5Hz 环境像素动画，高清小人与雨层保持原生 vsync）
  var pixelBuffer = null;

  function getPixelBuffer() {
    if (!pixelBuffer) {
      pixelBuffer = document.createElement('canvas');
      pixelBuffer.width = LOGICAL_W;
      pixelBuffer.height = LOGICAL_H;
    }
    return pixelBuffer;
  }

  var staticGroundBuffer = null;
  var labelCacheCanvas = null;
  var labelCacheKey = '';
  var labelCacheFast = {
    valid: false,
    targetW: 0,
    targetH: 0,
    cssWidth: 0,
    dpr: 0,
    stateVersion: -1,
    coursesRef: null,
    coursesLen: -1,
    buildingsRef: null,
    isEmpty: false,
    isNight: false,
    dayPhaseName: '',
    hoveredKey: '',
    activeCourseKey: '',
    readOnly: false,
    growthMapRef: null
  };

  var layoutCacheRef = null;
  var layoutCacheLen = -1;
  var layoutCacheSig = '';
  var layoutCacheValue = null;

  var sortedDecosRef = null;
  var sortedDecosLen = -1;
  var sortedDecosVer = -1;
  var sortedDecosCache = EMPTY_ARRAY;

  var pixelBufCache = {
    valid: false,
    animBucket: -1,
    stateVersion: -1,
    coursesRef: null,
    coursesLen: -1,
    buildingsRef: null,
    decosRef: null,
    decosLen: -1,
    growthMapRef: null,
    dayPhaseName: '',
    lightsOn: false,
    isSleepTime: false,
    weatherType: '',
    hoveredKey: '',
    activeCourseKey: '',
    placingActive: false,
    ppType: '',
    ppX: -9999,
    ppY: -9999,
    ppValid: false,
    hadLevelUpFx: false
  };

  function getCachedLayout(courses) {
    var list = Array.isArray(courses) ? courses : EMPTY_ARRAY;
    if (layoutCacheValue && list === layoutCacheRef && list.length === layoutCacheLen) {
      return layoutCacheValue;
    }
    var sig = String(list.length);
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c) continue;
      sig += '|' + c.id + ':' + (c.name || '') + ':' + (c.day || 0) + ':' +
        c.startPeriod + '-' + c.endPeriod + ':' + (c.color || '') + ':' +
        (c.location || '') + ':' + (c.startWeek || 1) + '-' + (c.endWeek || 20) + ':' +
        (c.weekType || 'all') + ':' + (c.customStart || '') + '-' + (c.customEnd || '') + ':' +
        (c.teacher || '') + ':' + (c.credits || '') + ':' + (c.notes || '');
    }
    if (layoutCacheValue && sig === layoutCacheSig) {
      layoutCacheRef = list;
      layoutCacheLen = list.length;
      return layoutCacheValue;
    }
    layoutCacheRef = list;
    layoutCacheLen = list.length;
    layoutCacheSig = sig;
    layoutCacheValue = computeLayoutUncached(list);
    return layoutCacheValue;
  }

  function getSortedDecorations(decos, stateVersion) {
    if (!Array.isArray(decos) || decos.length === 0) {
      return EMPTY_ARRAY;
    }
    var ver = typeof stateVersion === 'number' ? stateVersion : -1;
    if (decos === sortedDecosRef && decos.length === sortedDecosLen && ver === sortedDecosVer) {
      return sortedDecosCache;
    }
    sortedDecosRef = decos;
    sortedDecosLen = decos.length;
    sortedDecosVer = ver;
    sortedDecosCache = decos.slice().sort(function (a, b) {
      return (a ? a.y : 0) - (b ? b.y : 0);
    });
    return sortedDecosCache;
  }

  function getStaticGroundBuffer() {
    if (!staticGroundBuffer) {
      staticGroundBuffer = document.createElement('canvas');
      staticGroundBuffer.width = LOGICAL_W;
      staticGroundBuffer.height = LOGICAL_H;
      var gctx = staticGroundBuffer.getContext('2d');
      drawGroundAndPaths(gctx);
      drawSceneryTrees(gctx);
    }
    return staticGroundBuffer;
  }

  function getLabelCacheCanvas(targetW, targetH, buildings, isEmpty, opts, activeCourseKey, dayPhase, growthMap, dpr, cssW, courses) {
    var isNight = dayPhase.phase === 'night';
    var dayPhaseName = dayPhase.phase || 'day';
    var stateVer = typeof opts.stateVersion === 'number' ? opts.stateVersion : -1;
    var hoveredKey = opts.hoveredKey || '';
    var activeKey = activeCourseKey || '';
    var readOnly = Boolean(opts.readOnly);
    var cRef = Array.isArray(courses) ? courses : EMPTY_ARRAY;
    var cLen = cRef.length;

    // 极速引用/版本号快路径：跳过所有字符串拼接与数组分配
    if (
      labelCacheCanvas &&
      labelCacheFast.valid &&
      labelCacheCanvas.width === targetW &&
      labelCacheCanvas.height === targetH &&
      labelCacheFast.targetW === targetW &&
      labelCacheFast.targetH === targetH &&
      labelCacheFast.cssWidth === cssW &&
      labelCacheFast.dpr === dpr &&
      labelCacheFast.stateVersion === stateVer &&
      labelCacheFast.coursesRef === cRef &&
      labelCacheFast.coursesLen === cLen &&
      labelCacheFast.buildingsRef === buildings &&
      labelCacheFast.isEmpty === isEmpty &&
      labelCacheFast.isNight === isNight &&
      labelCacheFast.dayPhaseName === dayPhaseName &&
      labelCacheFast.hoveredKey === hoveredKey &&
      labelCacheFast.activeCourseKey === activeKey &&
      labelCacheFast.readOnly === readOnly &&
      labelCacheFast.growthMapRef === growthMap
    ) {
      return labelCacheCanvas;
    }

    var parts = [
      targetW,
      targetH,
      Math.round((dpr || 1) * 100),
      isEmpty ? '1' : '0',
      isNight ? '1' : '0',
      hoveredKey,
      activeKey,
      readOnly ? '1' : '0'
    ];
    if (!isEmpty) {
      for (var i = 0; i < buildings.length; i++) {
        var b = buildings[i];
        var gInfo = growthMap && Object.prototype.hasOwnProperty.call(growthMap, b.key) ? growthMap[b.key] : null;
        var lv = gInfo && gInfo.levelInfo ? gInfo.levelInfo.level : 1;
        parts.push(b.key + '@' + Math.round(b.cx) + ',' + Math.round(b.baseY) + '#' + lv);
      }
    }
    var key = parts.join('|');
    if (labelCacheCanvas && labelCacheKey === key && labelCacheCanvas.width === targetW && labelCacheCanvas.height === targetH) {
      labelCacheFast.valid = true;
      labelCacheFast.targetW = targetW;
      labelCacheFast.targetH = targetH;
      labelCacheFast.cssWidth = cssW;
      labelCacheFast.dpr = dpr;
      labelCacheFast.stateVersion = stateVer;
      labelCacheFast.coursesRef = cRef;
      labelCacheFast.coursesLen = cLen;
      labelCacheFast.buildingsRef = buildings;
      labelCacheFast.isEmpty = isEmpty;
      labelCacheFast.isNight = isNight;
      labelCacheFast.dayPhaseName = dayPhaseName;
      labelCacheFast.hoveredKey = hoveredKey;
      labelCacheFast.activeCourseKey = activeKey;
      labelCacheFast.readOnly = readOnly;
      labelCacheFast.growthMapRef = growthMap;
      return labelCacheCanvas;
    }

    if (!labelCacheCanvas) {
      labelCacheCanvas = document.createElement('canvas');
    }
    var lctx;
    if (labelCacheCanvas.width !== targetW || labelCacheCanvas.height !== targetH) {
      labelCacheCanvas.width = targetW;
      labelCacheCanvas.height = targetH;
      lctx = labelCacheCanvas.getContext('2d');
    } else {
      lctx = labelCacheCanvas.getContext('2d');
      lctx.clearRect(0, 0, targetW, targetH);
    }

    var scaleX = targetW / LOGICAL_W;
    var scaleY = targetH / LOGICAL_H;
    if (isEmpty) {
      drawFacilityLabels(lctx, scaleX, scaleY, hoveredKey, isNight, dpr);
      drawEmptySignText(lctx, scaleX, scaleY, dpr, readOnly);
    } else {
      drawBuildingLabels(lctx, buildings, scaleX, scaleY, hoveredKey, activeKey, isNight, growthMap, dpr);
    }
    labelCacheKey = key;
    labelCacheFast.valid = true;
    labelCacheFast.targetW = targetW;
    labelCacheFast.targetH = targetH;
    labelCacheFast.cssWidth = cssW;
    labelCacheFast.dpr = dpr;
    labelCacheFast.stateVersion = stateVer;
    labelCacheFast.coursesRef = cRef;
    labelCacheFast.coursesLen = cLen;
    labelCacheFast.buildingsRef = buildings;
    labelCacheFast.isEmpty = isEmpty;
    labelCacheFast.isNight = isNight;
    labelCacheFast.dayPhaseName = dayPhaseName;
    labelCacheFast.hoveredKey = hoveredKey;
    labelCacheFast.activeCourseKey = activeKey;
    labelCacheFast.readOnly = readOnly;
    labelCacheFast.growthMapRef = growthMap;
    return labelCacheCanvas;
  }

  // 明暗调色（factor < 1 变暗，> 1 变亮）
  function shadeHex(hex, factor) {
    var clean = (hex || '#e76f51').replace('#', '');
    if (clean.length !== 6) clean = 'e76f51';
    var r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
    var g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
    var b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
    return '#' +
      ('0' + r.toString(16)).slice(-2) +
      ('0' + g.toString(16)).slice(-2) +
      ('0' + b.toString(16)).slice(-2);
  }

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  // 解析昼夜时段（未传时默认白天）
  function resolveDayPhase(options) {
    if (options && options.dayPhase) return options.dayPhase;
    if (TT.walker && typeof TT.walker.getDayPhase === 'function') {
      return TT.walker.getDayPhase(options && options.now);
    }
    return { phase: 'day', label: '白天', icon: '☀️', lightsOn: false, isSleepTime: false };
  }

  // 解析本周天气（未传时默认晴天）
  function resolveWeather(state, options) {
    if (options && options.weather) return options.weather;
    if (TT.growth && typeof TT.growth.getWeeklyWeather === 'function') {
      return TT.growth.getWeeklyWeather(options && options.now, state);
    }
    return { type: 'sunny', label: '晴天', icon: '☀️', rate: null, attended: 0, totalEnded: 0 };
  }

  // 绘制天空、云朵、日月星辰与远处丘陵（随昼夜与本周天气变化）
  function drawSkyAndHills(ctx, dayPhase, weather, animTime) {
    var phase = dayPhase.phase || 'day';
    var weatherType = (weather && weather.type) || 'sunny';
    var t = animTime || 0;
    var cloudDrift = Math.round((t * 3.5) % 340);

    if (phase === 'night') {
      px(ctx, 0, 0, LOGICAL_W, 14, '#141c33');
      px(ctx, 0, 14, LOGICAL_W, 15, '#1d2a4a');
      px(ctx, 0, 29, LOGICAL_W, 15, '#2b3d66');

      // 晴朗或多云夜晚可见闪烁星星
      if (weatherType !== 'rainy') {
        for (var s = 0; s < NIGHT_STARS.length; s++) {
          if (weatherType === 'cloudy' && s % 2 === 1) continue;
          var sx = NIGHT_STARS[s][0];
          var sy = NIGHT_STARS[s][1];
          var bright = Math.sin(t * 2.4 + s * 1.3) > -0.25;
          px(ctx, sx, sy, 2, 2, bright ? '#fff7cf' : '#8fa5cf');
          if (bright && s % 3 === 0) {
            px(ctx, sx - 1, sy, 4, 1, 'rgba(255, 247, 207, 0.55)');
            px(ctx, sx, sy - 1, 1, 4, 'rgba(255, 247, 207, 0.55)');
          }
        }
      }

      // 纯像素弯月（不覆盖底色，完美融入夜空色带）
      px(ctx, 279, 7, 5, 2, '#fff2b2');
      px(ctx, 277, 9, 4, 2, '#fff2b2');
      px(ctx, 276, 11, 4, 4, '#fff2b2');
      px(ctx, 277, 15, 4, 2, '#fff2b2');
      px(ctx, 279, 17, 6, 2, '#fff2b2');
      px(ctx, 283, 15, 2, 2, '#ffe588');

      // 多云/小雨夜间的柔云
      if (weatherType === 'cloudy' || weatherType === 'rainy') {
        var nightClouds = [
          { x: (20 + cloudDrift) % 340 - 30, y: 11, w: 42 },
          { x: (140 + cloudDrift) % 340 - 30, y: 8, w: 48 },
          { x: (248 + cloudDrift) % 340 - 30, y: 14, w: 44 }
        ];
        var ncMain = weatherType === 'rainy' ? '#3d517a' : '#35486e';
        var ncHi = weatherType === 'rainy' ? '#506794' : '#465c87';
        for (var nc = 0; nc < nightClouds.length; nc++) {
          var ncl = nightClouds[nc];
          px(ctx, ncl.x, ncl.y + 4, ncl.w, 7, ncMain);
          px(ctx, ncl.x + 5, ncl.y + 1, ncl.w - 12, 5, ncHi);
        }
      }

      // 夜色远山
      px(ctx, 0, 38, LOGICAL_W, 8, '#2d4745');
      px(ctx, 10, 35, 68, 5, '#2d4745');
      px(ctx, 22, 33, 42, 3, '#365552');
      px(ctx, 104, 34, 88, 6, '#2d4745');
      px(ctx, 122, 31, 52, 4, '#365552');
      px(ctx, 218, 35, 92, 5, '#2d4745');
      px(ctx, 238, 33, 48, 3, '#365552');
      return;
    }

    var skyTop = '#79bce0';
    var skyMid = '#8ecae6';
    var skyLow = '#b6e2f5';
    var cloudMain = '#fdf6e3';
    var cloudHi = '#fffdf7';
    var cloudSh = '#dceef7';
    var hillMain = '#6ca95b';
    var hillHi = '#74b362';
    var sunX = 276;
    var sunY = 8;
    var sunOuter = '#ffe89c';
    var sunInner = '#fff7cf';

    if (phase === 'dawn') {
      skyTop = '#8da7d9';
      skyMid = '#e6b29a';
      skyLow = '#fbe0b6';
      cloudMain = '#ffe7cf';
      cloudHi = '#fff6eb';
      cloudSh = '#dfb8a8';
      hillMain = '#6c9c5e';
      hillHi = '#7cad68';
      sunX = 36;
      sunY = 23;
      sunOuter = '#ffd185';
      sunInner = '#fff1be';
    } else if (phase === 'dusk') {
      skyTop = '#575a8a';
      skyMid = '#c77268';
      skyLow = '#f4a261';
      cloudMain = '#f8be95';
      cloudHi = '#ffe0bf';
      cloudSh = '#b06467';
      hillMain = '#57824e';
      hillHi = '#689357';
      sunX = 266;
      sunY = 22;
      sunOuter = '#ff9f5a';
      sunInner = '#ffe18c';
    }

    // 多云或小雨时柔和调低天空饱和度，保持温和不压抑的粉蓝调
    if (weatherType === 'rainy' && phase === 'day') {
      skyTop = '#7da0bd';
      skyMid = '#9ab7cf';
      skyLow = '#c1d5e3';
      cloudMain = '#d5e0ea';
      cloudHi = '#ebf1f7';
      cloudSh = '#9fb4c7';
    } else if (weatherType === 'cloudy' && phase === 'day') {
      skyTop = '#86bad6';
      skyMid = '#a3cee3';
      skyLow = '#c7e3f0';
    }

    px(ctx, 0, 0, LOGICAL_W, 14, skyTop);
    px(ctx, 0, 14, LOGICAL_W, 15, skyMid);
    px(ctx, 0, 29, LOGICAL_W, 15, skyLow);

    // 晴天与多云绘制太阳（晴天附温和光芒像素）
    if (weatherType !== 'rainy') {
      px(ctx, sunX, sunY, 12, 12, sunOuter);
      px(ctx, sunX + 2, sunY - 2, 8, 16, sunOuter);
      px(ctx, sunX - 2, sunY + 2, 16, 8, sunOuter);
      px(ctx, sunX + 2, sunY + 2, 8, 8, sunInner);

      if (weatherType === 'sunny') {
        var rayAlpha = Math.sin(t * 2.5) > 0 ? '#fff5c2' : '#ffe89c';
        px(ctx, sunX + 5, sunY - 5, 2, 2, rayAlpha);
        px(ctx, sunX + 5, sunY + 15, 2, 2, rayAlpha);
        px(ctx, sunX - 5, sunY + 5, 2, 2, rayAlpha);
        px(ctx, sunX + 15, sunY + 5, 2, 2, rayAlpha);
      }
    }

    // 像素云朵（多云和小雨增加云量并缓慢飘移）
    var clouds = [
      { x: 24, y: 11, w: 28 },
      { x: 118, y: 8, w: 34 },
      { x: 204, y: 14, w: 26 }
    ];
    if (weatherType === 'cloudy') {
      clouds = [
        { x: (16 + cloudDrift) % 340 - 34, y: 11, w: 38 },
        { x: (96 + cloudDrift) % 340 - 34, y: 7, w: 46 },
        { x: (184 + cloudDrift) % 340 - 34, y: 13, w: 40 },
        { x: (264 + cloudDrift) % 340 - 34, y: 10, w: 36 }
      ];
    } else if (weatherType === 'rainy') {
      clouds = [
        { x: (10 + cloudDrift) % 340 - 40, y: 8, w: 50 },
        { x: (82 + cloudDrift) % 340 - 40, y: 12, w: 48 },
        { x: (162 + cloudDrift) % 340 - 40, y: 7, w: 54 },
        { x: (242 + cloudDrift) % 340 - 40, y: 11, w: 50 }
      ];
    }

    for (var i = 0; i < clouds.length; i++) {
      var cl = clouds[i];
      px(ctx, cl.x, cl.y + 4, cl.w, 6, cloudMain);
      px(ctx, cl.x + 4, cl.y + 1, cl.w - 10, 5, cloudHi);
      px(ctx, cl.x + 10, cl.y - 1, cl.w - 20, 4, cloudHi);
      px(ctx, cl.x + 2, cl.y + 9, cl.w - 4, 1, cloudSh);
    }

    // 远处连绵小山丘
    px(ctx, 0, 38, LOGICAL_W, 8, hillMain);
    px(ctx, 10, 35, 68, 5, hillMain);
    px(ctx, 22, 33, 42, 3, hillHi);
    px(ctx, 104, 34, 88, 6, hillMain);
    px(ctx, 122, 31, 52, 4, hillHi);
    px(ctx, 218, 35, 92, 5, hillMain);
    px(ctx, 238, 33, 48, 3, hillHi);
  }

  // 在高清画布层绘制 60fps 浮点平滑斜雨与水花（避免 320×240 逻辑取整导致的跳格卡顿）
  function drawRainOverlayHD(ctx, animTime, isNight, scaleX, scaleY) {
    var t = animTime || 0;
    var sx = scaleX || 1;
    var sy = scaleY || 1;
    var spanH = LOGICAL_H - 22;

    ctx.save();
    ctx.lineCap = 'butt';

    // 远景细雨层（柔和层次感）
    ctx.beginPath();
    ctx.strokeStyle = isNight ? 'rgba(176, 208, 242, 0.28)' : 'rgba(218, 240, 255, 0.42)';
    ctx.lineWidth = Math.max(1, sx * 0.45);
    for (var b = 0; b < 24; b++) {
      var bSeedX = ((b * 43 + 7) % LOGICAL_W);
      var bSpeed = 62 + (b % 3) * 10;
      var by = ((t * bSpeed + b * 31.7) % spanH) + 14;
      var bx = ((bSeedX - by * 0.17) % LOGICAL_W + LOGICAL_W) % LOGICAL_W;
      ctx.moveTo(bx * sx, by * sy);
      ctx.lineTo((bx - 0.85) * sx, (by + 4.8) * sy);
    }
    ctx.stroke();

    // 近景主雨丝层（利落流畅）
    ctx.beginPath();
    ctx.strokeStyle = isNight ? 'rgba(198, 224, 252, 0.52)' : 'rgba(232, 246, 255, 0.72)';
    ctx.lineWidth = Math.max(1.2, sx * 0.65);
    for (var i = 0; i < 28; i++) {
      var seedX = ((i * 37 + 13) % LOGICAL_W);
      var speed = 92 + (i % 4) * 14;
      var y = ((t * speed + i * 27.3) % spanH) + 16;
      var x = ((seedX - y * 0.18) % LOGICAL_W + LOGICAL_W) % LOGICAL_W;
      ctx.moveTo(x * sx, y * sy);
      ctx.lineTo((x - 1.2) * sx, (y + 6.5) * sy);
    }
    ctx.stroke();

    // 地面水花涟漪（连续淡出，使用 globalAlpha + 常量色值避免每帧 rgba 字符串分配）
    ctx.fillStyle = isNight ? '#c4defa' : '#ecf8ff';
    var splashMaxAlpha = isNight ? 0.36 : 0.5;
    var rh = Math.max(1, 0.7 * sy);
    for (var s = 0; s < 14; s++) {
      var cycle = (t * 1.6 + s * 0.47) % 1;
      var rx = ((s * 53 + 21) % (LOGICAL_W - 20)) + 10;
      var ry = 108 + ((s * 29) % 116);
      ctx.globalAlpha = (1 - cycle) * splashMaxAlpha;
      var rw = (1.0 + cycle * 3.4) * sx;
      ctx.fillRect(rx * sx - rw * 0.5, ry * sy, rw, rh);
    }

    ctx.restore();
  }

  // 绘制草地、碎石小路、花草与保留空地
  function drawGroundAndPaths(ctx) {
    // 草地底色与层次色带
    px(ctx, 0, 44, LOGICAL_W, LOGICAL_H - 44, '#7bb661');
    px(ctx, 0, 44, LOGICAL_W, 14, '#84bf6a');
    px(ctx, 0, 224, LOGICAL_W, 16, '#6ea855');

    // 预留四角功能区轻草坪（为 v0.3 宿舍、v0.5 图书馆/食堂/操场留位）
    var clearings = [
      { x: 10, y: 54, w: 46, h: 42 },   // 左上：未来图书馆
      { x: 264, y: 54, w: 46, h: 42 },  // 右上：未来食堂
      { x: 10, y: 178, w: 46, h: 40 },  // 左下：未来宿舍
      { x: 264, y: 178, w: 46, h: 40 }  // 右下：未来操场
    ];
    for (var c = 0; c < clearings.length; c++) {
      var z = clearings[c];
      px(ctx, z.x, z.y, z.w, z.h, '#88c26e');
      px(ctx, z.x + 2, z.y + 2, z.w - 4, z.h - 4, '#8ec874');
    }

    // 主干道（两条横向大道 + 两条纵向连廊）
    // 横向主路 1（第一排下方）
    px(ctx, 14, 105, 292, 8, '#d4bd8c');
    px(ctx, 14, 106, 292, 6, '#ead9b3');
    // 横向主路 2（第二排下方）
    px(ctx, 14, 164, 292, 8, '#d4bd8c');
    px(ctx, 14, 165, 292, 6, '#ead9b3');

    // 纵向连廊（左右两条，贯通三排并避开建筑中心）
    px(ctx, 63, 72, 7, 152, '#d4bd8c');
    px(ctx, 64, 72, 5, 152, '#ead9b3');
    px(ctx, 250, 72, 7, 152, '#d4bd8c');
    px(ctx, 251, 72, 5, 152, '#ead9b3');

    // 底部林荫小道（连通宿舍、第三排教学楼与右下角操场）
    px(ctx, 30, 221, 258, 5, '#d4bd8c');
    px(ctx, 30, 222, 258, 3, '#ead9b3');

    // 交叉口铺平
    px(ctx, 63, 106, 7, 6, '#ead9b3');
    px(ctx, 250, 106, 7, 6, '#ead9b3');
    px(ctx, 63, 165, 7, 6, '#ead9b3');
    px(ctx, 250, 165, 7, 6, '#ead9b3');
    px(ctx, 63, 222, 7, 3, '#ead9b3');
    px(ctx, 250, 222, 7, 3, '#ead9b3');

    // 道路碎石质感点缀
    for (var rx = 24; rx < 296; rx += 18) {
      px(ctx, rx, 108, 2, 1, '#d8c395');
      px(ctx, rx + 7, 110, 2, 1, '#f4e7c8');
      px(ctx, rx + 4, 167, 2, 1, '#d8c395');
      px(ctx, rx + 11, 169, 2, 1, '#f4e7c8');
    }

    // 草丛纹理与小花
    var tufts = [
      [18, 120], [50, 66], [126, 62], [192, 60], [282, 68],
      [130, 124], [190, 126], [302, 130], [22, 192], [126, 186],
      [194, 188], [288, 196], [84, 228], [160, 229], [238, 227]
    ];
    for (var t = 0; t < tufts.length; t++) {
      var tx = tufts[t][0];
      var ty = tufts[t][1];
      px(ctx, tx, ty, 2, 2, '#649e4b');
      px(ctx, tx + 3, ty + 1, 2, 1, '#92cb78');
    }

    var flowers = [
      [26, 78, '#fff7cc'], [44, 198, '#ffd1dc'], [274, 82, '#fff7cc'],
      [292, 206, '#ffe08a'], [128, 229, '#ffd1dc'], [196, 230, '#fff7cc'],
      [54, 184, '#ffe08a'], [266, 184, '#fff7cc']
    ];
    for (var f = 0; f < flowers.length; f++) {
      px(ctx, flowers[f][0], flowers[f][1], 2, 2, flowers[f][2]);
      px(ctx, flowers[f][0], flowers[f][1] + 2, 1, 1, '#588e42');
    }

    // 底部校园木栅栏
    px(ctx, 12, 232, 296, 2, '#c89b6e');
    for (var fx = 14; fx <= 306; fx += 14) {
      px(ctx, fx, 229, 3, 7, '#a8784d');
      px(ctx, fx + 1, 229, 1, 6, '#d9b186');
    }
  }

  // 绘制像素小树（支持松树与圆冠树两种造型）
  function drawPixelTree(ctx, x, y, type) {
    // 地面投影
    px(ctx, x - 5, y, 10, 2, '#5c9346');
    // 树干
    px(ctx, x - 1, y - 5, 3, 6, '#7c5036');
    px(ctx, x - 1, y - 5, 1, 5, '#966547');

    if (type === 'pine') {
      px(ctx, x - 5, y - 8, 11, 4, '#447a3a');
      px(ctx, x - 4, y - 12, 9, 4, '#518d43');
      px(ctx, x - 3, y - 15, 7, 3, '#63a351');
      px(ctx, x - 1, y - 17, 3, 2, '#75b860');
    } else {
      px(ctx, x - 5, y - 12, 11, 7, '#4f8a42');
      px(ctx, x - 4, y - 14, 9, 9, '#5e9d4e');
      px(ctx, x - 3, y - 13, 4, 3, '#78ba64');
    }
  }

  function drawSceneryTrees(ctx) {
    // 顶部山坡树线与边缘树木（避开全部建筑地块与标签）
    var trees = [
      [14, 48, 'pine'], [28, 46, 'oak'], [48, 49, 'pine'],
      [74, 47, 'oak'], [128, 46, 'pine'], [192, 46, 'oak'],
      [246, 47, 'pine'], [274, 46, 'oak'], [296, 48, 'pine'],
      [310, 49, 'oak'],
      [8, 104, 'oak'], [312, 104, 'pine'],
      [12, 226, 'pine'], [308, 226, 'oak']
    ];
    for (var i = 0; i < trees.length; i++) {
      drawPixelTree(ctx, trees[i][0], trees[i][1], trees[i][2]);
    }
  }

  // 绘制建筑门前连接大道的小石板路（自适应多行布局采用紧凑门前石阶，避免跨行穿楼）
  function drawDoorstepPath(ctx, b) {
    if (b.isAdaptive) {
      var s = b.drawScale || 1;
      var padW = Math.max(3, Math.round(6 * s));
      var padH = Math.max(2, Math.round(3 * s));
      px(ctx, Math.round(b.cx - padW / 2), b.baseY, padW, padH, '#e2cfa7');
      return;
    }
    var targetRoadY = b.row === 0 ? 105 : (b.row === 1 ? 164 : 210);
    var startY = b.baseY;
    var h = Math.max(4, Math.min(16, targetRoadY - startY));
    px(ctx, b.cx - 3, startY, 6, h, '#e2cfa7');
    px(ctx, b.cx - 2, startY + 2, 4, Math.max(1, h - 3), '#efe0be');
  }

  // 绘制单个像素窗户（支持白天玻璃 / 夜晚亮灯 / 宿舍熄灯）
  function drawWindow(ctx, x, y, w, h, lightMode, litList) {
    px(ctx, x, y, w, h, '#3d2c2e');
    var glassColor = '#dff4ff';
    var hiColor = '#ffffff';
    if (lightMode === 'lit') {
      glassColor = '#ffd966';
      hiColor = '#fff7cc';
      if (litList) litList.push({ x: x + 1, y: y + 1, w: w - 2, h: h - 2 });
    } else if (lightMode === 'off') {
      glassColor = '#2f3c57';
      hiColor = '#435478';
    }
    px(ctx, x + 1, y + 1, w - 2, h - 2, glassColor);
    px(ctx, x + 1, y + 1, 1, 1, hiColor);
    // 窗台
    px(ctx, x - 1, y + h, w + 2, 1, '#efe4cc');
  }

  // 绘制左上角固定建筑：图书馆（穹顶立柱风，点击打开番茄钟自习室）
  function drawLibrary(ctx, dayPhase, litList, isHovered) {
    var cx = 33;
    var baseY = 89;
    var x = cx - 18;
    var y = baseY - 30;
    var winMode = dayPhase.lightsOn ? 'lit' : 'day';

    // 门前连向主路的石阶
    px(ctx, cx - 3, baseY, 6, 16, '#e2cfa7');
    px(ctx, cx - 2, baseY + 2, 4, 14, '#efe0be');

    if (isHovered) {
      px(ctx, x - 3, y - 2, 42, 34, 'rgba(255, 246, 189, 0.45)');
    }

    px(ctx, x - 1, baseY - 1, 38, 3, '#5c9346');
    px(ctx, x, baseY - 2, 36, 2, '#d6ccb8');

    // 奶白色古典石材主体
    px(ctx, x + 1, y + 10, 34, 18, '#3d2c2e');
    px(ctx, x + 2, y + 11, 32, 17, '#f7efdc');
    px(ctx, x + 2, y + 11, 2, 17, '#fffdf7');
    px(ctx, x + 30, y + 11, 4, 17, '#dfd3ba');

    // 屋檐与古典蓝灰穹顶
    px(ctx, x - 1, y + 9, 38, 3, '#3d2c2e');
    px(ctx, x, y + 10, 36, 2, '#5a8bb0');
    px(ctx, cx - 9, y + 4, 18, 6, '#3d2c2e');
    px(ctx, cx - 8, y + 5, 16, 5, '#6da0c4');
    px(ctx, cx - 6, y + 2, 12, 3, '#3d2c2e');
    px(ctx, cx - 5, y + 3, 10, 2, '#86b7d9');
    px(ctx, cx - 1, y, 2, 3, '#f4d35e');

    // 书本徽章与四根立柱
    px(ctx, cx - 3, y + 6, 6, 3, '#fffdf7');
    px(ctx, cx, y + 6, 1, 3, '#5a8bb0');
    px(ctx, x + 4, y + 12, 2, 15, '#e8dec8');
    px(ctx, x + 12, y + 12, 2, 15, '#e8dec8');
    px(ctx, x + 22, y + 12, 2, 15, '#e8dec8');
    px(ctx, x + 30, y + 12, 2, 15, '#e8dec8');

    // 两侧高窗与中央拱门
    drawWindow(ctx, x + 7, y + 14, 4, 9, winMode, litList);
    drawWindow(ctx, x + 25, y + 14, 4, 9, winMode, litList);
    px(ctx, cx - 4, baseY - 11, 8, 10, '#3d2c2e');
    px(ctx, cx - 3, baseY - 10, 6, 9, '#8c5636');
    px(ctx, cx, baseY - 10, 1, 9, '#5e361e');
  }

  // 绘制右上角固定建筑：食堂（暖橙条纹雨棚，点击打开「今天吃什么」转盘）
  function drawCanteen(ctx, dayPhase, litList, isHovered, animTime) {
    var cx = 287;
    var baseY = 89;
    var x = cx - 18;
    var y = baseY - 26;
    var winMode = dayPhase.lightsOn ? 'lit' : 'day';

    // 门前石板路
    px(ctx, cx - 3, baseY, 6, 16, '#e2cfa7');
    px(ctx, cx - 2, baseY + 2, 4, 14, '#efe0be');

    if (isHovered) {
      px(ctx, x - 3, y - 2, 42, 30, 'rgba(255, 246, 189, 0.45)');
    }

    px(ctx, x - 1, baseY - 1, 38, 3, '#5c9346');
    px(ctx, x, baseY - 2, 36, 2, '#d6ccb8');

    // 暖杏黄主墙
    px(ctx, x + 1, y + 7, 34, 17, '#3d2c2e');
    px(ctx, x + 2, y + 8, 32, 16, '#fbe4c4');
    px(ctx, x + 2, y + 8, 2, 16, '#fff5e4');
    px(ctx, x + 30, y + 8, 4, 16, '#e0c5a0');

    // 暖橘平坡顶与小排烟口炊烟
    px(ctx, x - 1, y + 3, 38, 5, '#3d2c2e');
    px(ctx, x, y + 4, 36, 4, '#e07a5f');
    px(ctx, x + 1, y + 4, 34, 1, '#f4a261');
    px(ctx, x + 27, y, 4, 4, '#3d2c2e');
    px(ctx, x + 28, y + 1, 2, 3, '#9a8c98');
    var steamOff = Math.round(((animTime || 0) * 3.5) % 4);
    px(ctx, x + 28, y - 2 - steamOff, 2, 2, 'rgba(255, 253, 247, 0.78)');

    // 红白相间条纹小雨棚
    for (var ax = 0; ax < 34; ax += 4) {
      px(ctx, x + 1 + ax, y + 8, 2, 4, '#d64933');
      px(ctx, x + 3 + ax, y + 8, 2, 4, '#fffdf7');
    }
    px(ctx, x + 1, y + 12, 34, 1, '#3d2c2e');

    // 明亮餐厅玻璃窗与入口
    drawWindow(ctx, x + 4, y + 14, 8, 6, winMode, litList);
    drawWindow(ctx, x + 24, y + 14, 8, 6, winMode, litList);
    px(ctx, cx - 4, baseY - 10, 8, 9, '#3d2c2e');
    px(ctx, cx - 3, baseY - 9, 6, 8, '#f4a261');
    px(ctx, cx - 2, baseY - 8, 4, 4, winMode === 'lit' ? '#ffe07a' : '#dff4ff');
  }

  // 绘制右下角固定建筑：操场（红塑胶环形跑道 + 迷你足球草坪）
  function drawPlayground(ctx, isHovered) {
    var cx = 286;
    var baseY = 207;
    var x = cx - 22;
    var y = baseY - 28;

    // 入口连向底部小道
    px(ctx, cx - 3, baseY, 6, 15, '#e2cfa7');

    if (isHovered) {
      px(ctx, x - 2, y - 2, 48, 32, 'rgba(255, 246, 189, 0.45)');
    }

    // 外圈红棕塑胶跑道（圆角像素椭圆）
    px(ctx, x + 3, y, 38, 28, '#3d2c2e');
    px(ctx, x, y + 3, 44, 22, '#3d2c2e');
    px(ctx, x + 4, y + 1, 36, 26, '#d97852');
    px(ctx, x + 1, y + 4, 42, 20, '#d97852');

    // 白色跑道分道线
    px(ctx, x + 6, y + 3, 32, 1, '#f7ede2');
    px(ctx, x + 6, y + 24, 32, 1, '#f7ede2');
    px(ctx, x + 3, y + 7, 1, 14, '#f7ede2');
    px(ctx, x + 40, y + 7, 1, 14, '#f7ede2');

    // 中央绿茵足球场
    px(ctx, x + 7, y + 6, 30, 16, '#5ea847');
    px(ctx, x + 8, y + 7, 28, 14, '#6cb854');
    // 中线与球门
    px(ctx, cx, y + 7, 1, 14, '#eef7eb');
    px(ctx, cx - 2, y + 12, 5, 4, '#eef7eb');
    px(ctx, cx - 1, y + 13, 3, 2, '#6cb854');
    px(ctx, x + 7, y + 11, 2, 6, '#ffffff');
    px(ctx, x + 35, y + 11, 2, 6, '#ffffff');
  }

  // 绘制 10 种小镇装饰（支持悬停高亮与放置预览虚影）
  function drawDecoration(ctx, deco, dayPhase, litList, animTime, isHovered, isPreview, isValid) {
    var x = Math.round(deco.x);
    var y = Math.round(deco.y);
    var t = animTime || 0;
    var shadowCol = 'rgba(38, 72, 28, 0.38)';

    if (isPreview) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      px(ctx, x - 7, y - 10, 14, 13, isValid ? 'rgba(123, 182, 97, 0.45)' : 'rgba(214, 73, 51, 0.5)');
    } else if (isHovered) {
      px(ctx, x - 7, y - 12, 14, 14, 'rgba(255, 246, 189, 0.45)');
    }

    switch (deco.type) {
      case 'tree':
        drawPixelTree(ctx, x, y, 'pine');
        break;
      case 'flowerbed':
        // 开满粉黄小花的木框花圃
        px(ctx, x - 7, y + 1, 14, 1, shadowCol);
        px(ctx, x - 7, y - 4, 14, 5, '#3d2c2e');
        px(ctx, x - 6, y - 3, 12, 3, '#a87143');
        px(ctx, x - 6, y - 3, 12, 1, '#c98d59');
        px(ctx, x - 3, y - 3, 1, 3, '#7d4f2d');
        px(ctx, x + 2, y - 3, 1, 3, '#7d4f2d');
        px(ctx, x - 6, y - 7, 12, 3, '#4f943e');
        px(ctx, x - 5, y - 8, 10, 3, '#63b04e');
        px(ctx, x - 5, y - 8, 2, 2, '#ff8fab');
        px(ctx, x - 4, y - 7, 1, 1, '#ffe066');
        px(ctx, x - 1, y - 9, 2, 2, '#ffe066');
        px(ctx, x, y - 8, 1, 1, '#fffdf7');
        px(ctx, x + 3, y - 8, 2, 2, '#ff8fab');
        px(ctx, x + 3, y - 7, 1, 1, '#ffe066');
        px(ctx, x - 2, y - 6, 2, 1, '#ffd166');
        px(ctx, x + 1, y - 6, 2, 1, '#ffb3c6');
        break;
      case 'lamp':
        // 校园复古路灯（傍晚与夜晚亮起暖光）
        var lampLit = Boolean(dayPhase && dayPhase.lightsOn);
        var lampColor = lampLit ? '#ffe07a' : '#dff4ff';
        var lampCore = lampLit ? '#fff8d1' : '#ffffff';
        px(ctx, x - 3, y, 8, 2, shadowCol);
        px(ctx, x - 2, y - 2, 6, 3, '#3d2c2e');
        px(ctx, x - 1, y - 2, 4, 2, '#5c4b4e');
        px(ctx, x, y - 10, 2, 9, '#3d2c2e');
        px(ctx, x, y - 9, 1, 7, '#5c4b4e');
        px(ctx, x - 3, y - 14, 8, 5, '#3d2c2e');
        px(ctx, x - 2, y - 13, 6, 3, lampColor);
        px(ctx, x - 1, y - 13, 4, 2, lampCore);
        px(ctx, x - 4, y - 15, 10, 1, '#3d2c2e');
        px(ctx, x - 2, y - 16, 6, 1, '#3d2c2e');
        px(ctx, x, y - 17, 2, 1, '#3d2c2e');
        if (lampLit && litList && !isPreview) {
          litList.push({ x: x - 2, y: y - 13, w: 6, h: 3 });
        }
        break;
      case 'bench':
        // 木质休闲校园长椅（铁艺支脚 + 镂空靠背）
        px(ctx, x - 7, y, 14, 2, shadowCol);
        px(ctx, x - 6, y - 7, 2, 8, '#3d2c2e');
        px(ctx, x + 4, y - 7, 2, 8, '#3d2c2e');
        px(ctx, x - 7, y - 11, 14, 4, '#3d2c2e');
        px(ctx, x - 6, y - 10, 12, 1, '#e09e67');
        px(ctx, x - 6, y - 9, 12, 1, '#c9854f');
        px(ctx, x - 7, y - 6, 14, 4, '#3d2c2e');
        px(ctx, x - 6, y - 5, 12, 1, '#e5aa73');
        px(ctx, x - 6, y - 4, 12, 1, '#b87644');
        break;
      case 'cat':
        // 橘色小猫 + 尖尖猫耳与轻轻摇动的小尾巴
        var tailDx = Math.sin(t * 4) > 0 ? 1 : 0;
        px(ctx, x - 4, y, 10, 2, shadowCol);
        // 右侧翘起的橘色小尾巴
        px(ctx, x + 4, y - 3, 3, 2, '#3d2c2e');
        px(ctx, x + 5 + tailDx, y - 7, 3, 5, '#3d2c2e');
        px(ctx, x + 4, y - 2, 2, 1, '#e0823d');
        px(ctx, x + 6 + tailDx, y - 6, 1, 4, '#f4a261');
        px(ctx, x + 5 + tailDx, y - 8, 2, 2, '#3d2c2e');
        px(ctx, x + 5 + tailDx, y - 7, 1, 1, '#f4a261');
        // 坐姿身体与奶白胸毛
        px(ctx, x - 4, y - 5, 9, 6, '#3d2c2e');
        px(ctx, x - 3, y - 4, 7, 4, '#f4a261');
        px(ctx, x - 1, y - 3, 3, 3, '#fff3dc');
        px(ctx, x, y - 1, 1, 1, '#d98a4e');
        // 头部、尖耳朵、虎斑额纹、眼睛与小粉鼻
        px(ctx, x - 4, y - 10, 9, 6, '#3d2c2e');
        px(ctx, x - 3, y - 9, 7, 4, '#f4a261');
        px(ctx, x - 4, y - 11, 3, 1, '#3d2c2e');
        px(ctx, x - 3, y - 12, 1, 1, '#3d2c2e');
        px(ctx, x - 3, y - 11, 1, 2, '#f4a261');
        px(ctx, x - 3, y - 10, 1, 1, '#ff9eb5');
        px(ctx, x + 2, y - 11, 3, 1, '#3d2c2e');
        px(ctx, x + 3, y - 12, 1, 1, '#3d2c2e');
        px(ctx, x + 3, y - 11, 1, 2, '#f4a261');
        px(ctx, x + 3, y - 10, 1, 1, '#ff9eb5');
        px(ctx, x, y - 9, 1, 1, '#c96524');
        px(ctx, x - 2, y - 8, 1, 1, '#3d2c2e');
        px(ctx, x + 2, y - 8, 1, 1, '#3d2c2e');
        px(ctx, x, y - 7, 1, 1, '#ff7b9c');
        break;
      case 'balloon':
        // 随微风轻晃的三色圆润彩色气球
        var bob = Math.round(Math.sin(t * 3.2));
        px(ctx, x - 1, y - 1, 3, 2, '#3d2c2e');
        px(ctx, x, y - 10 - bob, 1, 9 + bob, '#7b6668');
        px(ctx, x - 3, y - 7 + bob, 1, 3, '#7b6668');
        px(ctx, x - 2, y - 4, 1, 2, '#7b6668');
        px(ctx, x - 1, y - 2, 1, 1, '#7b6668');
        px(ctx, x + 3, y - 6 + bob, 1, 2, '#7b6668');
        px(ctx, x + 2, y - 4, 1, 2, '#7b6668');
        px(ctx, x + 1, y - 2, 1, 1, '#7b6668');
        // 左红气球（像素圆角）
        px(ctx, x - 5, y - 13 + bob, 4, 6, '#3d2c2e');
        px(ctx, x - 6, y - 12 + bob, 6, 4, '#3d2c2e');
        px(ctx, x - 5, y - 12 + bob, 4, 4, '#e76f51');
        px(ctx, x - 4, y - 11 + bob, 1, 1, '#ffffff');
        // 右黄气球（像素圆角）
        px(ctx, x + 2, y - 12 + bob, 4, 6, '#3d2c2e');
        px(ctx, x + 1, y - 11 + bob, 6, 4, '#3d2c2e');
        px(ctx, x + 2, y - 11 + bob, 4, 4, '#ffe066');
        px(ctx, x + 3, y - 10 + bob, 1, 1, '#ffffff');
        // 中蓝气球（像素圆角）
        px(ctx, x - 2, y - 17 - bob, 5, 7, '#3d2c2e');
        px(ctx, x - 3, y - 16 - bob, 7, 5, '#3d2c2e');
        px(ctx, x - 2, y - 16 - bob, 5, 5, '#4ea8de');
        px(ctx, x - 1, y - 15 - bob, 1, 1, '#ffffff');
        break;
      case 'flag':
        // 迎风飘扬的校园社团彩旗
        var fw = Math.sin(t * 5) > 0 ? 0 : 1;
        px(ctx, x - 5, y, 6, 2, shadowCol);
        px(ctx, x - 4, y - 15, 2, 16, '#3d2c2e');
        px(ctx, x - 4, y - 17, 2, 2, '#f4d35e');
        px(ctx, x - 2, y - 16, 8, 8, '#3d2c2e');
        px(ctx, x - 2, y - 15, 7, 6, '#e76f51');
        px(ctx, x - 1, y - 13, 5, 2, '#ffe066');
        px(ctx, x + 5, y - 15 + fw, 4, 6, '#3d2c2e');
        px(ctx, x + 5, y - 14 + fw, 3, 4, '#e76f51');
        px(ctx, x + 5, y - 13 + fw, 2, 2, '#ffe066');
        break;
      case 'swing':
        // 草地边的木质休闲小秋千
        var sw = Math.round(Math.sin(t * 2.8));
        px(ctx, x - 7, y, 15, 2, shadowCol);
        px(ctx, x - 7, y - 14, 15, 3, '#3d2c2e');
        px(ctx, x - 6, y - 13, 13, 1, '#c4814c');
        px(ctx, x - 7, y - 11, 3, 12, '#3d2c2e');
        px(ctx, x - 6, y - 11, 1, 11, '#a86b42');
        px(ctx, x + 5, y - 11, 3, 12, '#3d2c2e');
        px(ctx, x + 6, y - 11, 1, 11, '#a86b42');
        px(ctx, x - 2 + sw, y - 11, 1, 7, '#594238');
        px(ctx, x + 2 + sw, y - 11, 1, 7, '#594238');
        px(ctx, x - 3 + sw, y - 5, 7, 3, '#3d2c2e');
        px(ctx, x - 2 + sw, y - 4, 5, 1, '#f4a261');
        break;
      case 'windmill':
        // 缓缓转动的校园小风车
        px(ctx, x - 4, y, 9, 2, shadowCol);
        px(ctx, x - 3, y - 10, 7, 11, '#3d2c2e');
        px(ctx, x - 2, y - 9, 5, 9, '#fffdf7');
        px(ctx, x - 1, y - 3, 3, 3, '#a87143');
        px(ctx, x, y - 2, 1, 2, '#7d4f2d');
        px(ctx, x - 3, y - 13, 7, 3, '#3d2c2e');
        px(ctx, x - 2, y - 12, 5, 2, '#e76f51');
        px(ctx, x - 1, y - 14, 3, 1, '#3d2c2e');
        var rot = Math.floor(t * 3.2) % 2;
        if (rot === 0) {
          px(ctx, x - 6, y - 12, 13, 3, '#3d2c2e');
          px(ctx, x - 1, y - 17, 3, 13, '#3d2c2e');
          px(ctx, x - 5, y - 11, 11, 1, '#f4d35e');
          px(ctx, x, y - 16, 1, 11, '#f4d35e');
        } else {
          for (var wd = 2; wd <= 5; wd++) {
            px(ctx, x - wd - 1, y - 11 - wd - 1, 4, 3, '#3d2c2e');
            px(ctx, x + wd - 2, y - 11 - wd - 1, 4, 3, '#3d2c2e');
            px(ctx, x - wd - 1, y - 11 + wd - 1, 4, 3, '#3d2c2e');
            px(ctx, x + wd - 2, y - 11 + wd - 1, 4, 3, '#3d2c2e');
          }
          for (var wf = 1; wf <= 5; wf++) {
            px(ctx, x - wf, y - 11 - wf, 2, 1, '#f4d35e');
            px(ctx, x + wf - 1, y - 11 - wf, 2, 1, '#f4d35e');
            px(ctx, x - wf, y - 11 + wf, 2, 1, '#f4d35e');
            px(ctx, x + wf - 1, y - 11 + wf, 2, 1, '#f4d35e');
          }
        }
        px(ctx, x - 1, y - 12, 3, 3, '#3d2c2e');
        px(ctx, x, y - 11, 1, 1, '#e76f51');
        break;
      case 'fountain':
        // 水花闪烁的校园广场喷泉
        var sp = Math.floor(t * 5) % 2;
        px(ctx, x - 7, y - 4, 15, 6, '#3d2c2e');
        px(ctx, x - 6, y - 3, 13, 4, '#cfc7ba');
        px(ctx, x - 5, y - 3, 11, 2, '#48a9db');
        px(ctx, x - 3, y - 3, 4, 1, '#bce9ff');
        px(ctx, x - 2, y - 9, 5, 6, '#3d2c2e');
        px(ctx, x - 1, y - 8, 3, 5, '#e8e2d5');
        px(ctx, x - 4, y - 10, 9, 2, '#3d2c2e');
        px(ctx, x - 3, y - 10, 7, 1, '#e8e2d5');
        px(ctx, x - 1, y - 13 - sp, 3, 3, '#3fa3d9');
        px(ctx, x, y - 13 - sp, 1, 2, '#ffffff');
        px(ctx, x - 4, y - 11 + sp, 2, 2, '#48a9db');
        px(ctx, x - 4, y - 11 + sp, 1, 1, '#ffffff');
        px(ctx, x - 5, y - 8, 1, 4, '#6ec1e4');
        px(ctx, x + 3, y - 11 + sp, 2, 2, '#48a9db');
        px(ctx, x + 4, y - 11 + sp, 1, 1, '#ffffff');
        px(ctx, x + 5, y - 8, 1, 4, '#6ec1e4');
        break;
      default:
        px(ctx, x - 3, y - 6, 6, 6, '#f4a261');
    }

    if (isPreview) {
      ctx.restore();
    }
  }

  // 在商店卡片、放置横幅和详情弹窗中绘制与小镇完全一致的像素风装饰预览图
  function drawDecorationPreview(canvas, type) {
    if (!canvas) return;
    var logicalSize = 22;
    var scale = 4;
    var pxSize = logicalSize * scale;
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, pxSize, pxSize);
    ctx.scale(scale, scale);

    var isLamp = type === 'lamp';
    if (isLamp) {
      // 傍晚暖光天空与草地，直观呈现「傍晚与夜晚会自动亮起暖光」
      px(ctx, 0, 0, 22, 7, '#344775');
      px(ctx, 0, 7, 22, 4, '#505b8a');
      px(ctx, 0, 11, 22, 3, '#b8766d');
      px(ctx, 0, 14, 22, 2, '#e8a274');
      px(ctx, 3, 2, 1, 1, '#fff5cc');
      px(ctx, 18, 4, 1, 1, '#fff5cc');
      px(ctx, 0, 16, 22, 1, '#588750');
      px(ctx, 0, 17, 22, 5, '#477343');
      // 像素圆角暖光光晕
      px(ctx, 6, 3, 10, 9, 'rgba(255, 224, 122, 0.14)');
      px(ctx, 5, 4, 12, 7, 'rgba(255, 224, 122, 0.14)');
      px(ctx, 7, 4, 8, 7, 'rgba(255, 224, 122, 0.22)');
      px(ctx, 6, 5, 10, 5, 'rgba(255, 224, 122, 0.22)');
    } else {
      // 晴朗校园天空与草地缩略景框
      px(ctx, 0, 0, 22, 10, '#d8f0ff');
      px(ctx, 0, 10, 22, 4, '#e8f6ff');
      px(ctx, 0, 14, 22, 2, '#f4fbff');
      px(ctx, 0, 16, 22, 1, '#8ec973');
      px(ctx, 0, 17, 22, 5, '#7bb661');
      px(ctx, 2, 19, 1, 1, '#96d17b');
      px(ctx, 19, 18, 1, 1, '#6ba353');
    }

    var anchor = { x: 11, y: 19, t: 0 };
    if (type === 'flowerbed' || type === 'bench') {
      anchor = { x: 11, y: 18, t: 0 };
    } else if (type === 'lamp') {
      anchor = { x: 10, y: 19, t: 0 };
    } else if (type === 'cat' || type === 'flag') {
      anchor = { x: 9, y: 19, t: 0 };
    } else if (type === 'windmill') {
      anchor = { x: 11, y: 19, t: 0.4 };
    }

    drawDecoration(
      ctx,
      { type: type, x: anchor.x, y: anchor.y },
      { lightsOn: isLamp, isNight: isLamp },
      null,
      anchor.t,
      false,
      false,
      false
    );
    ctx.restore();
  }

  // 共享 88×88 离屏画布懒渲染并缓存 10 种装饰的静态 PNG DataURL，避免商店/弹窗反复创建 GPU canvas
  var decoPreviewCanvas = null;
  var decoPreviewUrlCache = Object.create(null);

  function getDecorationPreviewDataUrl(type) {
    var key = String(type || '');
    if (!key) return '';
    if (decoPreviewUrlCache[key]) {
      return decoPreviewUrlCache[key];
    }
    if (typeof document === 'undefined') return '';
    if (!decoPreviewCanvas) {
      decoPreviewCanvas = document.createElement('canvas');
      decoPreviewCanvas.width = 88;
      decoPreviewCanvas.height = 88;
    }
    drawDecorationPreview(decoPreviewCanvas, key);
    var url = decoPreviewCanvas.toDataURL('image/png');
    decoPreviewUrlCache[key] = url;
    return url;
  }

  // 绘制左下角固定建筑：宿舍（22:00–06:30 熄灯，傍晚与晚间未熄灯前亮暖灯）
  function drawDormitory(ctx, dayPhase, litList, isHovered) {
    var cx = DORM_SLOT.cx;
    var baseY = DORM_SLOT.baseY;
    var x = Math.round(cx - 16);
    var y = Math.round(baseY - 28);
    var winMode = 'day';
    if (dayPhase.isSleepTime) {
      winMode = 'off';
    } else if (dayPhase.lightsOn) {
      winMode = 'lit';
    }

    // 门前连向小路的石板
    px(ctx, cx - 3, baseY, 6, 15, '#e2cfa7');
    px(ctx, cx - 2, baseY + 2, 4, 13, '#efe0be');

    if (isHovered) {
      px(ctx, x - 3, y - 2, 38, 32, 'rgba(255, 246, 189, 0.45)');
    }

    // 地面投影与石阶
    px(ctx, x - 1, baseY - 1, 34, 3, '#5c9346');
    px(ctx, x + 1, baseY - 2, 30, 2, '#cfc3ae');

    // 温暖米杏色宿舍墙体
    px(ctx, x + 1, y + 8, 30, 18, '#3d2c2e');
    px(ctx, x + 2, y + 9, 28, 17, '#f2dcc2');
    px(ctx, x + 2, y + 9, 2, 17, '#fcf0e0');
    px(ctx, x + 26, y + 9, 4, 17, '#d8be9e');
    px(ctx, x + 2, y + 17, 28, 1, '#c9ab88');

    // 蓝灰斜坡屋顶
    for (var r = 0; r < 8; r++) {
      var inset = Math.max(0, 6 - Math.floor(r * 0.85));
      var rw = 32 - inset * 2;
      px(ctx, x + inset - 1, y + 1 + r, rw + 2, 1, '#3d2c2e');
      px(ctx, x + inset, y + 1 + r, rw, 1, r < 3 ? '#5e7f99' : '#4a6880');
    }
    px(ctx, x - 1, y + 9, 34, 1, '#364d61');

    // 二楼小阳台栏杆与窗
    drawWindow(ctx, x + 5, y + 11, 5, 5, winMode, litList);
    drawWindow(ctx, cx - 2, y + 11, 5, 5, winMode, litList);
    drawWindow(ctx, x + 22, y + 11, 5, 5, winMode, litList);
    px(ctx, x + 4, y + 16, 24, 1, '#a67b56');

    // 一楼两侧窗与宿舍大门
    drawWindow(ctx, x + 5, y + 19, 5, 5, winMode, litList);
    drawWindow(ctx, x + 22, y + 19, 5, 5, winMode, litList);

    px(ctx, cx - 3, baseY - 9, 6, 8, '#3d2c2e');
    px(ctx, cx - 2, baseY - 8, 4, 7, '#8d5b3c');
    px(ctx, cx + 1, baseY - 5, 1, 1, '#f4d35e');
  }

  // 绘制像素小人（使用浮点高清锚点 + 4 相位连贯步态，保留纯正像素造型同时 60fps 丝滑行走）
  function drawWalkerSprite(ctx, walker, dayPhase, scaleX, scaleY) {
    if (!walker) return;
    var sx = scaleX || 1;
    var sy = scaleY || 1;
    var originX = walker.x * sx;
    var originY = walker.y * sy;
    var facing = walker.facing >= 0 ? 1 : -1;
    var phase = walker.animPhase || 0;
    var stride = walker.moving ? Math.sin(phase * Math.PI * 0.5) : 0;
    var stepBob = walker.moving
      ? -Math.abs(Math.sin(phase * Math.PI * 0.5)) * 0.95
      : Math.sin(phase * 1.2) * 0.22;

    function rpx(dx, dy, lw, lh, color) {
      ctx.fillStyle = color;
      ctx.fillRect(
        originX + dx * sx,
        originY + dy * sy,
        Math.max(1, lw * sx),
        Math.max(1, lh * sy)
      );
    }

    // 脚下柔和投影（随脚步轻盈缩放）
    var shadowPad = walker.moving ? Math.abs(stride) * 0.45 : 0;
    rpx(-3 + shadowPad * 0.5, 0, 6 - shadowPad, 2, 'rgba(32, 48, 28, 0.42)');

    // 两条像素小腿（连续前后迈步 + 轻微提脚，走路更连贯自然）
    var leftLift = walker.moving ? Math.max(0, stride) * 1.15 : 0;
    var rightLift = walker.moving ? Math.max(0, -stride) * 1.15 : 0;
    var leftShift = walker.moving ? stride * 0.75 * facing : 0;
    var rightShift = walker.moving ? -stride * 0.75 * facing : 0;
    rpx(-2 + leftShift, -2 - leftLift, 2, 3, '#334663');
    rpx(1 + rightShift, -2 - rightLift, 2, 3, '#334663');

    // 身体（温暖卫衣 + 轻晃小背包）
    var bodyY = -6 + stepBob;
    var packSway = walker.moving ? stride * 0.3 : 0;
    var packX = facing > 0 ? -4 : 3;
    rpx(packX, bodyY + 1 + packSway * 0.4, 2, 3, '#2a9d8f');
    rpx(-3, bodyY - 1, 7, 5, '#3d2c2e');
    rpx(-2, bodyY, 5, 4, '#f4a261');
    rpx(-1, bodyY, 3, 1, '#fffdf7');

    // 头部与头发
    var headY = -11 + stepBob;
    rpx(-3, headY, 7, 5, '#3d2c2e');
    rpx(-2, headY + 2, 5, 3, '#ffe0bd');
    rpx(-2, headY + 1, 5, 1, '#3d2c2e');
    // 朝向小眼睛
    var eyeX = facing > 0 ? 1 : -1;
    rpx(eyeX, headY + 3, 1, 1, '#3d2c2e');

    // 状态微图标（睡着 / 上课 / 赶课 / 干饭）
    var floatY = Math.sin(phase * 1.4) * 0.9;
    if (walker.badge === 'sleep' || (dayPhase && dayPhase.isSleepTime && walker.mode === 'night')) {
      var zy = headY - 6 + floatY;
      rpx(3, zy, 3, 1, '#fff2b2');
      rpx(4, zy + 1, 1, 1, '#fff2b2');
      rpx(3, zy + 2, 3, 1, '#fff2b2');
      rpx(6, zy - 3, 2, 1, '#b6d0f5');
      rpx(6, zy - 1, 2, 1, '#b6d0f5');
    } else if (walker.badge === 'study') {
      var by = headY - 6 + floatY;
      rpx(-3, by, 7, 4, '#3d2c2e');
      rpx(-2, by + 1, 2, 2, '#fffdf7');
      rpx(1, by + 1, 2, 2, '#fffdf7');
    } else if (walker.badge === 'hurry') {
      var hy = headY - 7 + floatY;
      rpx(-2, hy, 5, 5, '#3d2c2e');
      rpx(-1, hy + 1, 3, 3, '#ffe07a');
      rpx(0, hy + 1, 1, 2, '#d64933');
    } else if (walker.badge === 'eat') {
      var ey = headY - 6 + floatY;
      rpx(-3, ey + 1, 7, 3, '#3d2c2e');
      rpx(-2, ey + 2, 5, 2, '#fffdf7');
      rpx(-2, ey + 1, 5, 1, '#f4a261');
      rpx(-1, ey - 1, 1, 1, '#ffffff');
      rpx(1, ey - 1, 1, 1, '#ffffff');
    }
  }

  // 绘制 Lv2+ 暖烟囱与轻盈炊烟
  function drawChimney(ctx, x, y, animTime) {
    px(ctx, x, y, 4, 7, '#3d2c2e');
    px(ctx, x + 1, y + 1, 2, 6, '#c47b54');
    px(ctx, x - 1, y, 6, 2, '#3d2c2e');

    var t = animTime || 0;
    var puff1 = Math.round((t * 4) % 5);
    var puff2 = Math.round(((t * 4) + 2.5) % 5);
    px(ctx, x + 1 + (puff1 > 2 ? 1 : 0), y - 2 - puff1, 2, 2, 'rgba(255, 253, 247, 0.85)');
    px(ctx, x + 2, y - 4 - puff2, 2, 2, 'rgba(255, 253, 247, 0.55)');
  }

  // 绘制 Lv3+ 门前小花园（缤纷花丛）
  function drawGarden(ctx, b) {
    var hw = Math.ceil(b.width / 2);
    var leftX = b.cx - hw - 4;
    var rightX = b.cx + hw - 1;
    var y = b.baseY - 3;

    // 左侧小花坛
    px(ctx, leftX, y, 6, 4, '#4e8c40');
    px(ctx, leftX + 1, y - 1, 4, 3, '#68b051');
    px(ctx, leftX + 1, y, 1, 1, '#ffd1dc');
    px(ctx, leftX + 3, y - 1, 1, 1, '#fff3a8');
    px(ctx, leftX + 4, y + 1, 1, 1, '#ffffff');

    // 右侧小花坛
    px(ctx, rightX, y, 6, 4, '#4e8c40');
    px(ctx, rightX + 1, y - 1, 4, 3, '#68b051');
    px(ctx, rightX + 1, y - 1, 1, 1, '#fff3a8');
    px(ctx, rightX + 3, y, 1, 1, '#ff9eb5');
    px(ctx, rightX + 4, y + 1, 1, 1, '#ffffff');
  }

  // 绘制 Lv4 屋顶飘扬荣誉小旗
  function drawRoofFlag(ctx, cx, peakY, animTime) {
    var wave = Math.sin((animTime || 0) * 5) > 0 ? 0 : 1;
    px(ctx, cx, peakY - 8, 1, 9, '#3d2c2e');
    px(ctx, cx + 1, peakY - 8, 6, 4, '#e76f51');
    px(ctx, cx + 2, peakY - 7, 3, 2, '#ffe07a');
    px(ctx, cx + 6, peakY - 7 + wave, 2, 2, '#e76f51');
  }

  // 绘制连续缺勤时的柔和杂草丛
  function drawBuildingWeeds(ctx, b) {
    var hw = Math.ceil(b.width / 2);
    var y = b.baseY - 1;
    var spots = [
      b.cx - hw - 3,
      b.cx - hw + 2,
      b.cx + hw - 5,
      b.cx + hw
    ];
    for (var i = 0; i < spots.length; i++) {
      var wx = spots[i];
      px(ctx, wx, y - 3, 1, 4, '#4f7a38');
      px(ctx, wx + 1, y - 2, 1, 3, '#6b9446');
      px(ctx, wx + 2, y - 4, 1, 5, '#466e32');
      px(ctx, wx + 3, y - 2, 1, 3, '#83ab54');
      if (i === 0 || i === 3) {
        // 小蒲公英绒球，温和不压抑
        px(ctx, wx + 2, y - 5, 1, 1, '#f4f1de');
      }
    }
  }

  // 绘制升级庆祝金星特效
  function drawLevelUpSparkles(ctx, b, progress) {
    var lift = Math.round(progress * 18);
    var alpha = Math.max(0, 1 - progress);
    var color = 'rgba(255, 224, 122, ' + alpha.toFixed(2) + ')';
    var hi = 'rgba(255, 253, 247, ' + alpha.toFixed(2) + ')';
    var offsets = [
      [-16, -8], [-8, -22], [0, -28], [10, -20], [16, -10], [-12, -16], [12, -14]
    ];
    for (var i = 0; i < offsets.length; i++) {
      var sx = b.cx + offsets[i][0];
      var sy = b.baseY + offsets[i][1] - lift;
      px(ctx, sx - 1, sy, 3, 1, color);
      px(ctx, sx, sy - 1, 1, 3, color);
      px(ctx, sx, sy, 1, 1, hi);
    }
  }

  // 小屋（1–2 节；Lv2+ 加高一层与烟囱，Lv3+ 小花园，Lv4 顶旗）
  function drawSmallCottage(ctx, b, winMode, litList, level, animTime) {
    var extraH = level >= 2 ? 6 : 0;
    var x = Math.round(b.cx - 14);
    var y = Math.round(b.baseY - 24 - extraH);
    var pal = b.palette || computeBuildingPalette(b.color, 'small');
    var wall = pal.wall;
    var wallLight = pal.wallLight;
    var wallDark = pal.wallDark;
    var roof = pal.roof;
    var roofLight = pal.roofLight;
    var roofDark = pal.roofDark;

    // 投影与地基
    px(ctx, x - 1, b.baseY - 1, 30, 3, '#5c9346');
    px(ctx, x + 1, b.baseY - 2, 26, 2, '#cfc3ae');

    // 墙体与立体明暗
    px(ctx, x + 1, y + 10, 26, 12 + extraH, '#3d2c2e');
    px(ctx, x + 2, y + 11, 24, 11 + extraH, wall);
    px(ctx, x + 2, y + 11, 2, 11 + extraH, wallLight);
    px(ctx, x + 22, y + 11, 4, 11 + extraH, wallDark);

    // Lv2+ 加装小烟囱
    if (level >= 2) {
      drawChimney(ctx, x + 20, y + 1, animTime);
    }

    // 像素尖屋顶（逐层收窄）
    for (var row = 0; row < 10; row++) {
      var inset = Math.max(0, 9 - row);
      var rw = 28 - inset * 2;
      var rx = x + inset;
      var ry = y + 2 + row;
      px(ctx, rx - 1, ry, rw + 2, 1, '#3d2c2e');
      px(ctx, rx, ry, rw, 1, row < 3 ? roofLight : roof);
    }
    px(ctx, x - 1, y + 11, 30, 1, roofDark);
    px(ctx, x + 2, y + 12, 24, 1, wallDark);

    // Lv2+ 增高二层腰线与上层窗
    if (level >= 2) {
      px(ctx, x + 2, y + 18, 24, 1, '#efe4cc');
      drawWindow(ctx, x + 5, y + 13, 4, 4, winMode, litList);
      drawWindow(ctx, b.cx - 2, y + 13, 4, 4, winMode, litList);
      drawWindow(ctx, x + 19, y + 13, 4, 4, winMode, litList);
    }

    // 门与一层两扇窗
    px(ctx, b.cx - 3, b.baseY - 9, 6, 8, '#3d2c2e');
    px(ctx, b.cx - 2, b.baseY - 8, 4, 7, '#a86b42');
    px(ctx, b.cx + 1, b.baseY - 5, 1, 1, '#f4d35e');

    drawWindow(ctx, x + 4, b.baseY - 10, 5, 5, winMode, litList);
    drawWindow(ctx, x + 19, b.baseY - 10, 5, 5, winMode, litList);

    if (level >= 4) {
      drawRoofFlag(ctx, b.cx, y + 2, animTime);
    }
  }

  // 中楼（3–4 节；Lv2+ 加高一层与烟囱，Lv3+ 小花园，Lv4 顶旗）
  function drawMediumHall(ctx, b, winMode, litList, level, animTime) {
    var extraH = level >= 2 ? 6 : 0;
    var x = Math.round(b.cx - 17);
    var y = Math.round(b.baseY - 30 - extraH);
    var pal = b.palette || computeBuildingPalette(b.color, 'medium');
    var wall = pal.wall;
    var wallLight = pal.wallLight;
    var wallDark = pal.wallDark;
    var roof = pal.roof;
    var roofLight = pal.roofLight;
    var roofDark = pal.roofDark;

    // 投影与石材基座
    px(ctx, x - 1, b.baseY - 1, 36, 3, '#5c9346');
    px(ctx, x, b.baseY - 2, 34, 2, '#cfc3ae');

    // 主墙体
    px(ctx, x + 1, y + 9, 32, 19 + extraH, '#3d2c2e');
    px(ctx, x + 2, y + 10, 30, 18 + extraH, wall);
    px(ctx, x + 2, y + 10, 2, 18 + extraH, wallLight);
    px(ctx, x + 27, y + 10, 5, 18 + extraH, wallDark);

    if (level >= 2) {
      drawChimney(ctx, x + 26, y, animTime);
    }

    // 梯形坡顶
    for (var r = 0; r < 9; r++) {
      var inset = Math.max(0, 6 - Math.floor(r * 0.8));
      var rw = 34 - inset * 2;
      px(ctx, x + inset - 1, y + 1 + r, rw + 2, 1, '#3d2c2e');
      px(ctx, x + inset, y + 1 + r, rw, 1, r < 3 ? roofLight : roof);
    }
    px(ctx, x - 1, y + 10, 36, 1, roofDark);
    px(ctx, b.cx - 4, y + 3, 8, 5, roofDark);
    px(ctx, b.cx - 3, y + 4, 6, 4, '#fdf6e3');
    px(ctx, b.cx - 1, y + 5, 2, 2, '#e0823d');

    // Lv2+ 新增阁楼层
    if (level >= 2) {
      px(ctx, x + 2, y + 16, 30, 1, '#efe4cc');
      drawWindow(ctx, x + 5, y + 11, 5, 4, winMode, litList);
      drawWindow(ctx, b.cx - 2, y + 11, 5, 4, winMode, litList);
      drawWindow(ctx, x + 24, y + 11, 5, 4, winMode, litList);
    }

    // 中层与下层窗户
    px(ctx, x + 2, b.baseY - 11, 30, 1, '#efe4cc');
    drawWindow(ctx, x + 5, b.baseY - 18, 5, 5, winMode, litList);
    drawWindow(ctx, b.cx - 2, b.baseY - 18, 5, 5, winMode, litList);
    drawWindow(ctx, x + 24, b.baseY - 18, 5, 5, winMode, litList);

    drawWindow(ctx, x + 5, b.baseY - 9, 5, 5, winMode, litList);
    drawWindow(ctx, x + 24, b.baseY - 9, 5, 5, winMode, litList);

    px(ctx, b.cx - 4, b.baseY - 10, 8, 9, '#3d2c2e');
    px(ctx, b.cx - 3, b.baseY - 9, 6, 8, '#965c38');
    px(ctx, b.cx, b.baseY - 9, 1, 8, '#6e4024');
    px(ctx, b.cx - 5, b.baseY - 11, 10, 2, '#efe4cc');

    if (level >= 4) {
      drawRoofFlag(ctx, b.cx, y + 1, animTime);
    }
  }

  // 大楼（5 节以上；Lv2+ 加高一层与烟囱，Lv3+ 小花园，Lv4 顶旗）
  function drawLargeTower(ctx, b, winMode, litList, level, animTime) {
    var extraH = level >= 2 ? 5 : 0;
    var x = Math.round(b.cx - 19);
    var y = Math.round(b.baseY - 38 - extraH);
    var pal = b.palette || computeBuildingPalette(b.color, 'large');
    var wall = pal.wall;
    var wallLight = pal.wallLight;
    var wallDark = pal.wallDark;
    var roof = pal.roof;
    var roofLight = pal.roofLight;
    var roofDark = pal.roofDark;

    // 投影与双阶台阶
    px(ctx, x - 1, b.baseY - 1, 40, 3, '#5c9346');
    px(ctx, x, b.baseY - 2, 38, 2, '#cfc3ae');
    px(ctx, b.cx - 6, b.baseY - 1, 12, 2, '#e8dec8');

    // 主教学楼墙体
    px(ctx, x + 1, y + 11, 36, 25 + extraH, '#3d2c2e');
    px(ctx, x + 2, y + 12, 34, 24 + extraH, wall);
    px(ctx, x + 2, y + 12, 3, 24 + extraH, wallLight);
    px(ctx, x + 31, y + 12, 5, 24 + extraH, wallDark);

    if (level >= 2) {
      drawChimney(ctx, x + 30, y + 3, animTime);
    }

    // 主屋顶
    for (var r = 0; r < 6; r++) {
      var inset = Math.max(0, 4 - Math.floor(r * 0.8));
      var rw = 38 - inset * 2;
      px(ctx, x + inset - 1, y + 6 + r, rw + 2, 1, '#3d2c2e');
      px(ctx, x + inset, y + 6 + r, rw, 1, r < 2 ? roofLight : roof);
    }
    px(ctx, x - 1, y + 12, 40, 1, roofDark);

    // 顶部钟楼尖顶
    px(ctx, b.cx - 6, y + 3, 12, 8, '#3d2c2e');
    px(ctx, b.cx - 5, y + 4, 10, 7, wallLight);
    for (var tr = 0; tr < 4; tr++) {
      var tw = 12 - tr * 2;
      px(ctx, b.cx - tw / 2 - 1, y + 3 - tr, tw + 2, 1, '#3d2c2e');
      px(ctx, b.cx - tw / 2, y + 3 - tr, tw, 1, roof);
    }
    px(ctx, b.cx - 1, y - 2, 2, 2, '#f4d35e');
    px(ctx, b.cx - 2, y + 5, 4, 4, '#fdf6e3');
    px(ctx, b.cx - 1, y + 6, 2, 2, '#3d2c2e');

    // Lv2+ 顶层加高窗排
    if (level >= 2) {
      px(ctx, x + 2, y + 17, 34, 1, '#efe4cc');
      drawWindow(ctx, x + 5, y + 13, 5, 3, winMode, litList);
      drawWindow(ctx, b.cx - 2, y + 13, 5, 3, winMode, litList);
      drawWindow(ctx, x + 28, y + 13, 5, 3, winMode, litList);
    }

    // 基础三层楼层线与窗户
    px(ctx, x + 2, b.baseY - 18, 34, 1, '#efe4cc');
    px(ctx, x + 2, b.baseY - 10, 34, 1, '#efe4cc');

    drawWindow(ctx, x + 5, b.baseY - 24, 5, 4, winMode, litList);
    drawWindow(ctx, b.cx - 2, b.baseY - 24, 5, 4, winMode, litList);
    drawWindow(ctx, x + 28, b.baseY - 24, 5, 4, winMode, litList);

    drawWindow(ctx, x + 5, b.baseY - 16, 5, 4, winMode, litList);
    drawWindow(ctx, b.cx - 2, b.baseY - 16, 5, 4, winMode, litList);
    drawWindow(ctx, x + 28, b.baseY - 16, 5, 4, winMode, litList);

    drawWindow(ctx, x + 5, b.baseY - 8, 5, 4, winMode, litList);
    drawWindow(ctx, x + 28, b.baseY - 8, 5, 4, winMode, litList);

    // 气派双开大门与立柱
    px(ctx, b.cx - 6, b.baseY - 10, 2, 9, '#efe4cc');
    px(ctx, b.cx + 4, b.baseY - 10, 2, 9, '#efe4cc');
    px(ctx, b.cx - 4, b.baseY - 10, 8, 9, '#3d2c2e');
    px(ctx, b.cx - 3, b.baseY - 9, 6, 8, '#8d5230');
    px(ctx, b.cx, b.baseY - 9, 1, 8, '#5f341b');
    px(ctx, b.cx - 7, b.baseY - 11, 14, 2, '#efe4cc');

    if (level >= 4) {
      drawRoofFlag(ctx, b.cx, y - 1, animTime);
    }
  }

  function drawBuilding(ctx, b, isHovered, isActiveTarget, winMode, litList, growthInfo, animTime) {
    var level = growthInfo && growthInfo.levelInfo ? growthInfo.levelInfo.level : 1;
    var hasWeeds = Boolean(growthInfo && growthInfo.hasWeeds);
    var scale = b.drawScale || 1;
    var localLit = (litList && scale < 1) ? [] : litList;

    drawDoorstepPath(ctx, b);

    if (scale < 1) {
      ctx.save();
      ctx.translate(b.cx, b.baseY);
      ctx.scale(scale, scale);
      ctx.translate(-b.cx, -b.baseY);
    }

    if (isActiveTarget) {
      var ahw = Math.ceil(b.width / 2) + 3;
      px(ctx, b.cx - ahw, b.baseY - 2, ahw * 2, 5, 'rgba(255, 224, 122, 0.52)');
    }
    if (isHovered) {
      var hw = Math.ceil(b.width / 2) + 4;
      var extraH = level >= 2 ? 6 : 0;
      px(ctx, b.cx - hw, b.baseY - b.height - extraH - 3, hw * 2, b.height + extraH + 6, 'rgba(255, 246, 189, 0.45)');
      px(ctx, b.cx - hw, b.baseY - b.height - extraH - 3, hw * 2, 1, '#fff3b0');
      px(ctx, b.cx - hw, b.baseY + 2, hw * 2, 1, '#fff3b0');
    }

    if (b.size === 'large') {
      drawLargeTower(ctx, b, winMode, localLit, level, animTime);
    } else if (b.size === 'medium') {
      drawMediumHall(ctx, b, winMode, localLit, level, animTime);
    } else {
      drawSmallCottage(ctx, b, winMode, localLit, level, animTime);
    }

    // Lv3+ 门前花园与连续缺勤柔和杂草
    if (level >= 3 && !hasWeeds) {
      drawGarden(ctx, b);
    }
    if (hasWeeds) {
      drawBuildingWeeds(ctx, b);
    }

    if (scale < 1) {
      ctx.restore();
      if (litList && localLit.length > 0) {
        for (var li = 0; li < localLit.length; li++) {
          var lw = localLit[li];
          litList.push({
            x: Math.round(b.cx + (lw.x - b.cx) * scale),
            y: Math.round(b.baseY + (lw.y - b.baseY) * scale),
            w: Math.max(1, Math.round(lw.w * scale)),
            h: Math.max(1, Math.round(lw.h * scale))
          });
        }
      }
    }
  }

  // 空状态：草地中央的预留施工空地 + 木牌
  function drawEmptyLotAndSign(ctx, isHovered) {
    // 沙土空地
    px(ctx, 102, 120, 116, 40, '#cbb487');
    px(ctx, 104, 122, 112, 36, '#e3d0a4');
    px(ctx, 108, 126, 104, 28, '#ebdcb6');

    // 四角木桩与围绳
    var stakes = [[104, 120], [213, 120], [104, 155], [213, 155]];
    for (var s = 0; s < stakes.length; s++) {
      px(ctx, stakes[s][0], stakes[s][1], 3, 6, '#7c5036');
    }
    for (var dx = 110; dx < 210; dx += 6) {
      px(ctx, dx, 122, 3, 1, '#b58d5b');
      px(ctx, dx, 157, 3, 1, '#b58d5b');
    }

    // 木牌立柱与阴影
    px(ctx, 154, 150, 12, 3, '#c7b084');
    px(ctx, 157, 134, 6, 18, '#3d2c2e');
    px(ctx, 158, 134, 4, 17, '#8f5d3c');
    px(ctx, 158, 134, 1, 17, '#ab7652');

    // 木牌面板
    var boardColor = isHovered ? '#f7b277' : '#f4a261';
    px(ctx, 108, 104, 104, 34, '#3d2c2e');
    px(ctx, 110, 106, 100, 30, boardColor);
    px(ctx, 112, 108, 96, 26, '#fff8e7');
    // 四角小铆钉
    px(ctx, 113, 109, 2, 2, '#c89b6e');
    px(ctx, 205, 109, 2, 2, '#c89b6e');
    px(ctx, 113, 131, 2, 2, '#c89b6e');
    px(ctx, 205, 131, 2, 2, '#c89b6e');
  }

  // ==================== 高清中文文字叠加层 ====================
  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function truncateText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    var ellipsis = '…';
    var len = text.length;
    while (len > 1) {
      len -= 1;
      var candidate = text.slice(0, len) + ellipsis;
      if (ctx.measureText(candidate).width <= maxWidth) {
        return candidate;
      }
    }
    return text.slice(0, 1) + ellipsis;
  }

  function drawSingleLabelPill(ctx, text, cxLogical, topYLogical, scaleX, scaleY, maxSlotWidth, isHighlight, isNight, dpr) {
    // 按 CSS 像素限幅（10–14 CSS px）后再乘以 DPR，确保 2x/3x 高分手机屏名牌字号清晰不缩小
    var effDpr = Math.max(1, dpr || 1);
    var cssScaleY = scaleY / effDpr;
    var cssScaleX = scaleX / effDpr;
    var cssFontSize = Math.max(10, Math.min(14, Math.round(7.2 * cssScaleY)));
    var fontSize = Math.round(cssFontSize * effDpr);
    var fontFamily = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.font = '700 ' + fontSize + 'px ' + fontFamily;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    var padX = Math.round(Math.max(4, Math.round(3.2 * cssScaleX)) * effDpr);
    var pillH = Math.round(fontSize * 1.44);
    var label = truncateText(ctx, text, Math.max(fontSize, maxSlotWidth - padX * 2));
    var textW = ctx.measureText(label).width;
    var pillW = Math.min(maxSlotWidth, Math.ceil(textW + padX * 2));
    var cx = Math.round(cxLogical * scaleX);
    var topY = Math.round(topYLogical * scaleY);
    var edgeMargin = Math.round(2 * effDpr);
    var maxLeft = ctx.canvas ? Math.max(edgeMargin, ctx.canvas.width - pillW - edgeMargin) : (cx - pillW / 2);
    var leftX = Math.max(edgeMargin, Math.min(maxLeft, Math.round(cx - pillW / 2)));
    var textCenterX = Math.round(leftX + pillW / 2);

    drawRoundedRectPath(ctx, leftX, topY, pillW, pillH, Math.round(Math.max(4, Math.round(3 * cssScaleY)) * effDpr));
    if (isHighlight) {
      ctx.fillStyle = '#fff0c2';
      ctx.strokeStyle = '#e0823d';
    } else if (isNight) {
      ctx.fillStyle = 'rgba(28, 38, 66, 0.9)';
      ctx.strokeStyle = 'rgba(255, 226, 122, 0.65)';
    } else {
      ctx.fillStyle = 'rgba(253, 246, 227, 0.94)';
      ctx.strokeStyle = 'rgba(61, 44, 46, 0.55)';
    }
    ctx.fill();
    ctx.lineWidth = Math.max(1, Math.round(0.8 * effDpr));
    ctx.stroke();

    ctx.fillStyle = (!isHighlight && isNight) ? '#fdf6e3' : '#3d2c2e';
    ctx.fillText(label, textCenterX, Math.round(topY + pillH / 2 + 0.5));
  }

  // 绘制四角固定设施名牌（宿舍 / 图书馆 / 食堂 / 操场）
  function drawFacilityLabels(ctx, scaleX, scaleY, hoveredKey, isNight, dpr) {
    var effDpr = Math.max(1, dpr || 1);
    var fixedW = Math.max(Math.round(44 * effDpr), Math.round(50 * scaleX));
    drawSingleLabelPill(ctx, '宿舍', DORM_SLOT.cx, DORM_SLOT.baseY + 2.2, scaleX, scaleY, fixedW, hoveredKey === '__dorm__', isNight, effDpr);
    drawSingleLabelPill(ctx, '图书馆', 33, 91.2, scaleX, scaleY, fixedW, hoveredKey === '__library__', isNight, effDpr);
    drawSingleLabelPill(ctx, '食堂', 287, 91.2, scaleX, scaleY, fixedW, hoveredKey === '__canteen__', isNight, effDpr);
    drawSingleLabelPill(ctx, '操场', 286, 209.2, scaleX, scaleY, fixedW, hoveredKey === '__playground__', isNight, effDpr);
  }

  function drawBuildingLabels(ctx, buildings, scaleX, scaleY, hoveredKey, activeCourseKey, isNight, growthMap, dpr) {
    var effDpr = Math.max(1, dpr || 1);
    drawFacilityLabels(ctx, scaleX, scaleY, hoveredKey, isNight, effDpr);

    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      var isHi = (hoveredKey && hoveredKey === b.key) || (activeCourseKey && activeCourseKey === b.key);
      var gInfo = growthMap && Object.prototype.hasOwnProperty.call(growthMap, b.key) ? growthMap[b.key] : null;
      var lv = gInfo && gInfo.levelInfo ? gInfo.levelInfo.level : 1;
      var labelText = lv >= 2 ? b.name + '·' + lv : b.name;
      var slotLogicalW = b.isAdaptive && b.cellW
        ? Math.max(16, Math.min(54, Math.floor(b.cellW - 2)))
        : 56;
      var maxSlotWidth = Math.max(Math.round(22 * effDpr), Math.round(slotLogicalW * scaleX));
      var labelOffsetY = b.isAdaptive ? Math.max(1.2, 2.2 * (b.drawScale || 1)) : 2.2;
      drawSingleLabelPill(ctx, labelText, b.cx, b.baseY + labelOffsetY, scaleX, scaleY, maxSlotWidth, isHi, isNight, effDpr);
    }
  }

  function drawEmptySignText(ctx, scaleX, scaleY, dpr, readOnly) {
    var effDpr = Math.max(1, dpr || 1);
    var fontFamily = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    var titleSize = Math.max(Math.round(12 * effDpr), Math.round(9.5 * scaleY));
    var subSize = Math.max(Math.round(9 * effDpr), Math.round(6.2 * scaleY));
    var cx = Math.round(160 * scaleX);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = '800 ' + titleSize + 'px ' + fontFamily;
    ctx.fillStyle = '#3d2c2e';
    ctx.fillText('还没有课程', cx, Math.round(117.5 * scaleY));

    ctx.font = '600 ' + subSize + 'px ' + fontFamily;
    ctx.fillStyle = '#7b6668';
    ctx.fillText(readOnly ? '对方暂未添加课程' : '点击牌子添加第一门课', cx, Math.round(128 * scaleY));
  }

  // 主渲染入口：可复用在交互视图与海报导出中（已优化为 60fps 离屏缓存 + 7Hz 像素缓冲节流管线）
  function render(canvas, state, options) {
    if (!canvas || !canvas.getContext) return { buildings: [], isEmpty: true };
    var opts = options || {};
    var courses = state && Array.isArray(state.courses) ? state.courses : EMPTY_ARRAY;
    var buildings = getCachedLayout(courses);
    var isEmpty = buildings.length === 0;
    var dayPhase = resolveDayPhase(opts);
    var weather = resolveWeather(state, opts);
    var growthMap = opts.growthMap || (TT.growth ? TT.growth.getAllBuildingGrowth(state, opts.now) : Object.create(null));
    var isNight = dayPhase.phase === 'night';
    var winMode = dayPhase.lightsOn ? 'lit' : 'day';
    var activeCourseKey = opts.activeCourseKey || null;
    var animTime = opts.animTime || 0;
    var isPoster = !!(opts.posterMode || (opts.width && opts.height && opts.useLabelCache !== true));

    // 交互视图限制 DPR 至 2.5，兼顾 560dpi 超清锐度与 GPU 显存开销（海报导出则按调用方指定 DPR）
    var dpr = opts.dpr || Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2.5);
    var cssW;
    if (opts.cssWidth > 0) {
      cssW = opts.cssWidth;
    } else if (opts.width > 0) {
      cssW = opts.width;
    } else {
      cssW = canvas.clientWidth || 640;
    }
    var cssH = opts.height > 0 ? opts.height : Math.round(cssW * LOGICAL_H / LOGICAL_W);
    var targetW = Math.max(LOGICAL_W, Math.round(cssW * dpr));
    var targetH = Math.max(LOGICAL_H, Math.round(cssH * dpr));

    var canvasResized = canvas.width !== targetW || canvas.height !== targetH;
    if (canvasResized) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    // 1. 320×240 像素艺术离屏缓冲：节流至 ~7Hz，但状态/交互/天气/昼夜/升级特效/尺寸变化或海报模式立即直通重绘
    var buf = getPixelBuffer();
    var rawDecos = state && Array.isArray(state.decorations) ? state.decorations : EMPTY_ARRAY;
    var stateVer = typeof opts.stateVersion === 'number' ? opts.stateVersion : -1;
    var hoveredKey = opts.hoveredKey || '';
    var activeKey = activeCourseKey || '';
    var dayPhaseName = dayPhase.phase || 'day';
    var lightsOn = Boolean(dayPhase.lightsOn);
    var isSleepTime = Boolean(dayPhase.isSleepTime);
    var weatherType = weather.type || 'sunny';
    var pp = opts.placingPreview;
    var placingActive = Boolean(opts.placingMode || pp);
    var ppType = pp ? (pp.type || '') : '';
    var ppX = pp ? Math.round(pp.x) : -9999;
    var ppY = pp ? Math.round(pp.y) : -9999;
    var ppValid = pp ? (pp.valid !== false) : false;
    var hasLevelUpFx = Boolean(opts.levelUpFx && opts.levelUpFx.courseName && !isEmpty);
    var animBucket = Math.floor(animTime / PIXEL_THROTTLE_SEC);

    var needPixelRedraw =
      isPoster ||
      Boolean(opts.forceFullRedraw) ||
      canvasResized ||
      !pixelBufCache.valid ||
      hasLevelUpFx ||
      pixelBufCache.hadLevelUpFx ||
      pixelBufCache.animBucket !== animBucket ||
      pixelBufCache.stateVersion !== stateVer ||
      pixelBufCache.coursesRef !== courses ||
      pixelBufCache.coursesLen !== courses.length ||
      pixelBufCache.buildingsRef !== buildings ||
      pixelBufCache.decosRef !== rawDecos ||
      pixelBufCache.decosLen !== rawDecos.length ||
      pixelBufCache.growthMapRef !== growthMap ||
      pixelBufCache.dayPhaseName !== dayPhaseName ||
      pixelBufCache.lightsOn !== lightsOn ||
      pixelBufCache.isSleepTime !== isSleepTime ||
      pixelBufCache.weatherType !== weatherType ||
      pixelBufCache.hoveredKey !== hoveredKey ||
      pixelBufCache.activeCourseKey !== activeKey ||
      pixelBufCache.placingActive !== placingActive ||
      pixelBufCache.ppType !== ppType ||
      pixelBufCache.ppX !== ppX ||
      pixelBufCache.ppY !== ppY ||
      pixelBufCache.ppValid !== ppValid;

    if (needPixelRedraw) {
      var bctx = buf.getContext('2d');
      bctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

      drawSkyAndHills(bctx, dayPhase, weather, animTime);
      bctx.drawImage(getStaticGroundBuffer(), 0, 0);

      var litWindows = lightsOn ? [] : null;
      drawLibrary(bctx, dayPhase, litWindows, hoveredKey === '__library__');
      drawCanteen(bctx, dayPhase, litWindows, hoveredKey === '__canteen__', animTime);
      drawDormitory(bctx, dayPhase, litWindows, hoveredKey === '__dorm__');
      drawPlayground(bctx, hoveredKey === '__playground__');

      if (isEmpty) {
        drawEmptyLotAndSign(bctx, hoveredKey === '__empty_sign__');
      } else {
        for (var i = 0; i < buildings.length; i++) {
          var b = buildings[i];
          var bGrowth = Object.prototype.hasOwnProperty.call(growthMap, b.key) ? growthMap[b.key] : null;
          drawBuilding(
            bctx,
            b,
            hoveredKey === b.key,
            activeKey === b.key,
            winMode,
            litWindows,
            bGrowth,
            animTime
          );
        }
      }

      // 绘制已放置的小镇装饰（按 y 坐标从上到下排序，引用未变时直接复用排序缓存）
      var decos = getSortedDecorations(rawDecos, stateVer);
      for (var dIdx = 0; dIdx < decos.length; dIdx++) {
        var deco = decos[dIdx];
        drawDecoration(
          bctx,
          deco,
          dayPhase,
          litWindows,
          animTime,
          hoveredKey === 'deco:' + deco.id,
          false,
          true
        );
      }

      // 放置/移动预览虚影
      if (pp) {
        drawDecoration(
          bctx,
          pp,
          dayPhase,
          null,
          animTime,
          false,
          true,
          ppValid
        );
      }

      // 昼夜环境光罩（在草地与建筑上叠加，再重绘亮灯窗户确保夜里灯光通透）
      if (dayPhaseName === 'night') {
        px(bctx, 0, 44, LOGICAL_W, LOGICAL_H - 44, 'rgba(15, 23, 50, 0.36)');
      } else if (dayPhaseName === 'dusk') {
        px(bctx, 0, 44, LOGICAL_W, LOGICAL_H - 44, 'rgba(190, 92, 54, 0.13)');
      } else if (dayPhaseName === 'dawn') {
        px(bctx, 0, 44, LOGICAL_W, LOGICAL_H - 44, 'rgba(255, 206, 155, 0.10)');
      }

      if (weatherType === 'rainy') {
        px(bctx, 0, 44, LOGICAL_W, LOGICAL_H - 44, 'rgba(56, 86, 118, 0.12)');
      }

      // 傍晚与夜晚窗户暖光高亮（不受环境暗罩压暗）
      if (lightsOn && litWindows && litWindows.length > 0) {
        for (var w = 0; w < litWindows.length; w++) {
          var win = litWindows[w];
          px(bctx, win.x - 1, win.y - 1, win.w + 2, win.h + 2, 'rgba(255, 224, 122, 0.24)');
          px(bctx, win.x, win.y, win.w, win.h, '#ffe07a');
          px(bctx, win.x, win.y, 1, 1, '#fff9db');
        }
      }

      // 建筑升级庆祝星光动画
      if (hasLevelUpFx) {
        for (var f = 0; f < buildings.length; f++) {
          if (buildings[f].key === opts.levelUpFx.courseName) {
            drawLevelUpSparkles(bctx, buildings[f], opts.levelUpFx.progress || 0);
            break;
          }
        }
      }

      if (isPoster) {
        // 海报主题渲染不污染交互缓冲状态，确保回到小镇立刻刷新
        pixelBufCache.valid = false;
      } else {
        pixelBufCache.valid = true;
        pixelBufCache.animBucket = animBucket;
        pixelBufCache.stateVersion = stateVer;
        pixelBufCache.coursesRef = courses;
        pixelBufCache.coursesLen = courses.length;
        pixelBufCache.buildingsRef = buildings;
        pixelBufCache.decosRef = rawDecos;
        pixelBufCache.decosLen = rawDecos.length;
        pixelBufCache.growthMapRef = growthMap;
        pixelBufCache.dayPhaseName = dayPhaseName;
        pixelBufCache.lightsOn = lightsOn;
        pixelBufCache.isSleepTime = isSleepTime;
        pixelBufCache.weatherType = weatherType;
        pixelBufCache.hoveredKey = hoveredKey;
        pixelBufCache.activeCourseKey = activeKey;
        pixelBufCache.placingActive = placingActive;
        pixelBufCache.ppType = ppType;
        pixelBufCache.ppX = ppX;
        pixelBufCache.ppY = ppY;
        pixelBufCache.ppValid = ppValid;
        pixelBufCache.hadLevelUpFx = hasLevelUpFx;
      }
    }

    // 2. 禁用平滑缩放，将像素画放大铺满主画布
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, 0, 0, targetW, targetH);

    // 3. 在高清层叠加缓存后的中文名牌（仅在状态变化时重绘文字，省去每帧大量文字测量）
    var scaleX = targetW / LOGICAL_W;
    var scaleY = targetH / LOGICAL_H;
    if (isPoster) {
      // 海报导出等固定尺寸离屏渲染直接绘制，不污染交互缓存
      if (isEmpty) {
        drawFacilityLabels(ctx, scaleX, scaleY, hoveredKey, isNight, dpr);
        drawEmptySignText(ctx, scaleX, scaleY, dpr, Boolean(opts.readOnly));
      } else {
        drawBuildingLabels(ctx, buildings, scaleX, scaleY, hoveredKey, activeKey, isNight, growthMap, dpr);
      }
    } else {
      var labelLayer = getLabelCacheCanvas(targetW, targetH, buildings, isEmpty, opts, activeKey, dayPhase, growthMap, dpr, cssW, courses);
      ctx.drawImage(labelLayer, 0, 0);
    }

    // 4. 在名牌之上绘制高清连续步态像素小人（全帧率原生 vsync）
    if (opts.walker) {
      drawWalkerSprite(ctx, opts.walker, dayPhase, scaleX, scaleY);
    }

    // 5. 本周小雨时在高清层叠加原生 vsync 丝滑细雨与水花
    if (weatherType === 'rainy') {
      drawRainOverlayHD(ctx, animTime, isNight, scaleX, scaleY);
    }

    return {
      buildings: buildings,
      isEmpty: isEmpty,
      dayPhase: dayPhase,
      weather: weather
    };
  }

  // 视口坐标转换为 320×240 逻辑画布坐标
  function clientToLogical(canvas, clientX, clientY) {
    if (!canvas) return null;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H
    };
  }

  // 根据视口坐标（clientX, clientY）做精准点击命中检测
  function hitTest(canvas, clientX, clientY, state) {
    var pt = clientToLogical(canvas, clientX, clientY);
    if (!pt) return null;
    var lx = pt.x;
    var ly = pt.y;

    // 1. 优先检测已放置的小镇装饰（便于点击移动或回收）
    var decos = state && Array.isArray(state.decorations) ? state.decorations : [];
    for (var d = decos.length - 1; d >= 0; d--) {
      if (Math.abs(lx - decos[d].x) <= 11 && ly >= decos[d].y - 16 && ly <= decos[d].y + 6) {
        return { type: 'decoration', decoration: decos[d] };
      }
    }

    // 2. 检测课程建筑或空地牌子
    var courses = state && Array.isArray(state.courses) ? state.courses : [];
    if (courses.length === 0) {
      var sign = EMPTY_SIGN_HIT;
      if (lx >= sign.x && lx <= sign.x + sign.w && ly >= sign.y && ly <= sign.y + sign.h) {
        return { type: 'empty-sign' };
      }
    } else {
      var buildings = getCachedLayout(courses);
      for (var i = buildings.length - 1; i >= 0; i--) {
        var box = buildings[i].hitBox;
        if (lx >= box.x && lx <= box.x + box.w && ly >= box.y && ly <= box.y + box.h) {
          return { type: 'building', building: buildings[i] };
        }
      }
    }

    // 3. 检测四角固定设施（图书馆、食堂、操场、宿舍）
    if (TT.campus && TT.campus.FACILITIES) {
      var facKeys = ['library', 'canteen', 'playground'];
      for (var f = 0; f < facKeys.length; f++) {
        var fac = TT.campus.FACILITIES[facKeys[f]];
        var fb = fac.hitBox;
        if (lx >= fb.x && lx <= fb.x + fb.w && ly >= fb.y && ly <= fb.y + fb.h) {
          return { type: fac.id };
        }
      }
    }

    var dh = DORM_SLOT.hitBox;
    if (lx >= dh.x && lx <= dh.x + dh.w && ly >= dh.y && ly <= dh.y + dh.h) {
      return { type: 'dorm' };
    }
    return null;
  }

  TT.town = {
    LOGICAL_W: LOGICAL_W,
    LOGICAL_H: LOGICAL_H,
    EMPTY_SIGN_HIT: EMPTY_SIGN_HIT,
    DORM_SLOT: DORM_SLOT,
    hashString: hashString,
    groupCoursesByName: groupCoursesByName,
    getBuildingDrawBounds: getBuildingDrawBounds,
    computeLayout: getCachedLayout,
    getCachedLayout: getCachedLayout,
    clientToLogical: clientToLogical,
    drawDecorationPreview: drawDecorationPreview,
    getDecorationPreviewDataUrl: getDecorationPreviewDataUrl,
    render: render,
    hitTest: hitTest
  };
})(window.TT = window.TT || {});
