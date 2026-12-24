(function (TT) {
  'use strict';

  // 三座新增固定建筑的逻辑坐标与点击区域（与左下角宿舍对称占四角）
  var FACILITIES = {
    library: {
      id: 'library',
      name: '图书馆',
      cx: 33,
      baseY: 89,
      hitBox: { x: 10, y: 54, w: 46, h: 48 }
    },
    canteen: {
      id: 'canteen',
      name: '食堂',
      cx: 287,
      baseY: 89,
      hitBox: { x: 264, y: 54, w: 46, h: 48 }
    },
    playground: {
      id: 'playground',
      name: '操场',
      cx: 286,
      baseY: 207,
      hitBox: { x: 260, y: 175, w: 50, h: 46 }
    }
  };

  // 10 种小镇装饰商品（价格 5–40 金币；界面图标由 town.js 像素画预览实时绘制，icon 仅作纯文本兜底）
  var DECORATION_CATALOG = [
    { type: 'tree', name: '小树', icon: '🌲', price: 5, desc: '给校园添一抹常青绿意' },
    { type: 'flowerbed', name: '花坛', icon: '💐', price: 8, desc: '开满粉黄小花的木框花圃' },
    { type: 'lamp', name: '路灯', icon: '💡', price: 10, desc: '傍晚与夜晚会自动亮起暖光' },
    { type: 'bench', name: '长椅', icon: '🪵', price: 12, desc: '课间晒太阳发呆的好地方' },
    { type: 'cat', name: '小猫', icon: '🐱', price: 15, desc: '亲人的校园橘猫常驻巡逻' },
    { type: 'balloon', name: '气球', icon: '🎈', price: 18, desc: '随微风轻轻晃动的彩色气球' },
    { type: 'flag', name: '旗帜', icon: '🚩', price: 20, desc: '迎风飘扬的校园社团彩旗' },
    { type: 'swing', name: '秋千', icon: '🌿', price: 25, desc: '草地边的木质休闲小秋千' },
    { type: 'windmill', name: '风车', icon: '🌀', price: 30, desc: '会不停缓缓转动的小风车' },
    { type: 'fountain', name: '喷泉', icon: '⛲', price: 40, desc: '水花闪烁的校园广场喷泉' }
  ];

  // 转盘柔和复古扇区配色
  var WHEEL_COLORS = [
    '#f4a261', '#8ecae6', '#95c97a', '#f28482',
    '#e9c46a', '#84a59d', '#b892e0', '#f6bd60'
  ];

  function getCatalog() {
    return DECORATION_CATALOG.slice();
  }

  function getCatalogItem(type) {
    for (var i = 0; i < DECORATION_CATALOG.length; i++) {
      if (DECORATION_CATALOG[i].type === type) return DECORATION_CATALOG[i];
    }
    return null;
  }

  function getCoinsForMinutes(minutes) {
    return Math.floor(Math.max(0, Number(minutes) || 0) / 5);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatDateKey(date) {
    if (TT.growth && typeof TT.growth.formatDateKey === 'function') {
      return TT.growth.formatDateKey(date);
    }
    var d = date && typeof date.getTime === 'function' ? date : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatElapsed(ms) {
    var totalSec = Math.max(0, Math.floor(ms / 1000));
    var hours = Math.floor(totalSec / 3600);
    var mins = Math.floor((totalSec % 3600) / 60);
    var secs = totalSec % 60;
    if (hours > 0) {
      return pad2(hours) + ':' + pad2(mins) + ':' + pad2(secs);
    }
    return pad2(mins) + ':' + pad2(secs);
  }

  // ==================== 图书馆正计时自习（专注后才可切换休息，刷新不丢失） ====================
  function startStudy(nowMs) {
    var base = typeof nowMs === 'number' ? nowMs : Date.now();
    var session = {
      state: 'focus',
      startedAt: base,
      phaseStartedAt: base,
      accumulatedFocusMs: 0,
      accumulatedBreakMs: 0
    };
    TT.store.setActiveStudy(session);
    return session;
  }

  function toggleBreak(nowMs) {
    var active = TT.store.getActiveStudy();
    if (!active) return null;
    var curMs = typeof nowMs === 'number' ? nowMs : Date.now();
    var delta = Math.max(0, curMs - active.phaseStartedAt);
    var next;
    if (active.state === 'focus') {
      next = {
        state: 'break',
        startedAt: active.startedAt,
        phaseStartedAt: curMs,
        accumulatedFocusMs: (active.accumulatedFocusMs || 0) + delta,
        accumulatedBreakMs: active.accumulatedBreakMs || 0
      };
    } else {
      next = {
        state: 'focus',
        startedAt: active.startedAt,
        phaseStartedAt: curMs,
        accumulatedFocusMs: active.accumulatedFocusMs || 0,
        accumulatedBreakMs: (active.accumulatedBreakMs || 0) + delta
      };
    }
    TT.store.setActiveStudy(next);
    return next;
  }

  function cancelStudy() {
    var cur = TT.store.getActiveStudy();
    TT.store.setActiveStudy(null);
    return Boolean(cur);
  }

  var MAX_SINGLE_STUDY_MS = 24 * 60 * 60 * 1000;

  function computeLiveStudyMetrics(active, nowMs) {
    var curMs = typeof nowMs === 'number' ? nowMs : Date.now();
    var delta = Math.min(MAX_SINGLE_STUDY_MS, Math.max(0, curMs - active.phaseStartedAt));
    var focusMs = Math.min(MAX_SINGLE_STUDY_MS, (active.accumulatedFocusMs || 0) + (active.state === 'focus' ? delta : 0));
    var breakMs = Math.min(MAX_SINGLE_STUDY_MS, (active.accumulatedBreakMs || 0) + (active.state === 'break' ? delta : 0));
    var focusMinutes = Math.floor(focusMs / 60000);
    var rawCoins = getCoinsForMinutes(focusMinutes);
    var maxCoins = TT.store.getMaxCoins ? TT.store.getMaxCoins() : 99999;
    var curCoins = TT.store.getCoins ? TT.store.getCoins() : 0;
    var room = Math.max(0, maxCoins - curCoins);
    var estimatedCoins = Math.min(room, rawCoins);
    return {
      focusMs: focusMs,
      breakMs: breakMs,
      focusMinutes: focusMinutes,
      rawCoins: rawCoins,
      estimatedCoins: estimatedCoins,
      atCoinCap: curCoins >= maxCoins
    };
  }

  // 读取当前正计时状态（专注时长与休息时长均正数递增）
  function tickStudy(nowDate, nowMs) {
    var active = TT.store.getActiveStudy();
    if (!active) {
      return { active: false, completed: false };
    }
    var metrics = computeLiveStudyMetrics(active, nowMs);
    return {
      active: true,
      completed: false,
      mode: active.state,
      focusMs: metrics.focusMs,
      breakMs: metrics.breakMs,
      focusText: formatElapsed(metrics.focusMs),
      breakText: formatElapsed(metrics.breakMs),
      focusMinutes: metrics.focusMinutes,
      estimatedCoins: metrics.estimatedCoins,
      atCoinCap: metrics.atCoinCap
    };
  }

  // 结束专注并按实际专注时长结算金币（批处理单次落盘；达到金币上限时不再增加）
  function finishStudy(nowDate, nowMs) {
    var active = TT.store.getActiveStudy();
    if (!active) {
      return { ok: false, recorded: false, minutes: 0, coinsEarned: 0, capped: false };
    }
    var metrics = computeLiveStudyMetrics(active, nowMs);
    var run = function () {
      TT.store.setActiveStudy(null);

      if (metrics.focusMinutes < 1) {
        return {
          ok: true,
          recorded: false,
          minutes: 0,
          coinsEarned: 0,
          capped: metrics.atCoinCap,
          focusMs: metrics.focusMs,
          breakMs: metrics.breakMs
        };
      }

      var dateKey = formatDateKey(nowDate || new Date());
      var coinRes = TT.store.addCoinsDetailed(metrics.rawCoins);
      TT.store.addStudySession(dateKey, metrics.focusMinutes, coinRes.added);
      return {
        ok: true,
        recorded: true,
        minutes: metrics.focusMinutes,
        coinsEarned: coinRes.added,
        rawCoins: metrics.rawCoins,
        capped: coinRes.capped,
        totalCoins: coinRes.coins,
        focusMs: metrics.focusMs,
        breakMs: metrics.breakMs
      };
    };
    return typeof TT.store.batch === 'function' ? TT.store.batch(run) : run();
  }

  function getStudyStats(state, nowDate) {
    var sessions = (state && state.studySessions) || [];
    var todayKey = formatDateKey(nowDate || new Date());
    var todayMinutes = 0;
    var totalMinutes = 0;
    for (var i = 0; i < sessions.length; i++) {
      totalMinutes += sessions[i].minutes || 0;
      if (sessions[i].date === todayKey) {
        todayMinutes += sessions[i].minutes || 0;
      }
    }
    return {
      todayMinutes: todayMinutes,
      totalMinutes: totalMinutes,
      sessionCount: sessions.length
    };
  }

  // ==================== 装饰商店：空地校验、购买、移动与全额回收 ====================
  function rectContains(box, x, y, pad) {
    var p = pad || 0;
    return x >= box.x - p && x <= box.x + box.w + p && y >= box.y - p && y <= box.y + box.h + p;
  }

  function canPlaceAt(lx, ly, state, ignoreDecoId) {
    if (lx < 16 || lx > 304 || ly < 52 || ly > 226) {
      return { ok: false, reason: '请放置在小镇草地区域内' };
    }

    // 避开四座固定校园建筑
    var fixedBoxes = [
      FACILITIES.library.hitBox,
      FACILITIES.canteen.hitBox,
      FACILITIES.playground.hitBox
    ];
    if (TT.town && TT.town.DORM_SLOT) {
      fixedBoxes.push(TT.town.DORM_SLOT.hitBox);
    }
    for (var f = 0; f < fixedBoxes.length; f++) {
      if (rectContains(fixedBoxes[f], lx, ly, 2)) {
        return { ok: false, reason: '这里已有固定校园设施，换一块空地试试吧' };
      }
    }

    // 避开已有课程建筑（优先复用布局缓存）
    if (TT.town && (typeof TT.town.getCachedLayout === 'function' || typeof TT.town.computeLayout === 'function')) {
      var courses = (state && state.courses) || [];
      var buildings = typeof TT.town.getCachedLayout === 'function'
        ? TT.town.getCachedLayout(courses)
        : TT.town.computeLayout(courses);
      for (var b = 0; b < buildings.length; b++) {
        var bBox = buildings[b].hitBox;
        if (rectContains(bBox, lx, ly, -2)) {
          return { ok: false, reason: '这里已有课程建筑，请放到周围草地上' };
        }
      }
    }

    // 避开其他已放置装饰，避免完全叠在一起
    var decos = (state && state.decorations) || [];
    for (var d = 0; d < decos.length; d++) {
      if (ignoreDecoId && decos[d].id === ignoreDecoId) continue;
      if (Math.hypot(decos[d].x - lx, decos[d].y - ly) < 13) {
        return { ok: false, reason: '离另一件装饰太近了，稍微挪开一点吧' };
      }
    }

    return { ok: true };
  }

  function buyAndPlaceDecoration(type, lx, ly) {
    var item = getCatalogItem(type);
    if (!item) return { ok: false, reason: '未找到该装饰商品' };
    if (TT.store.getCoins() < item.price) {
      return { ok: false, reason: '金币不足，去图书馆专注自习赚金币吧' };
    }
    var curState = typeof TT.store.getStateRef === 'function' ? TT.store.getStateRef() : TT.store.getStateSnapshot();
    var check = canPlaceAt(lx, ly, curState, null);
    if (!check.ok) return check;

    var run = function () {
      if (!TT.store.spendCoins(item.price)) {
        return { ok: false, reason: '金币不足' };
      }
      var deco = TT.store.addDecoration(item.type, lx, ly);
      return {
        ok: true,
        deco: deco,
        item: item,
        coins: TT.store.getCoins()
      };
    };
    return typeof TT.store.batch === 'function' ? TT.store.batch(run) : run();
  }

  function movePlacedDecoration(id, lx, ly) {
    var curState = typeof TT.store.getStateRef === 'function' ? TT.store.getStateRef() : TT.store.getStateSnapshot();
    var check = canPlaceAt(lx, ly, curState, id);
    if (!check.ok) return check;
    var updated = TT.store.moveDecoration(id, lx, ly);
    if (!updated) return { ok: false, reason: '未找到该装饰' };
    return { ok: true, deco: updated };
  }

  function recycleDecoration(id) {
    var run = function () {
      var removed = TT.store.removeDecoration(id);
      if (!removed) return { ok: false, reason: '未找到该装饰' };
      var item = getCatalogItem(removed.type);
      var refund = item ? item.price : 0;
      var actualRefunded = 0;
      var capped = false;
      if (refund > 0) {
        var coinRes = TT.store.addCoinsDetailed(refund);
        actualRefunded = coinRes.added;
        capped = coinRes.capped;
      }
      return {
        ok: true,
        item: item,
        refunded: actualRefunded,
        requestedRefund: refund,
        capped: capped,
        coins: TT.store.getCoins()
      };
    };
    return typeof TT.store.batch === 'function' ? TT.store.batch(run) : run();
  }

  // ==================== 食堂「今天吃什么」转盘绘制与中奖计算 ====================
  var wheelDiscCanvas = null;
  var wheelDiscCacheKey = '';

  function pickWheelIndex(options, angleRad) {
    var list = Array.isArray(options) ? options : [];
    if (list.length === 0) return -1;
    var twoPi = Math.PI * 2;
    var step = twoPi / list.length;
    var rel = ((-Math.PI / 2 - angleRad) % twoPi + twoPi) % twoPi;
    return Math.floor(rel / step) % list.length;
  }

  function getCachedWheelDisc(list, dpr, size, radius) {
    var cacheKey = list.join('|') + '@' + dpr + '@' + size;
    var discCssHalf = radius + 6;
    var discCssSize = discCssHalf * 2;
    var discPxSize = Math.round(discCssSize * dpr);

    if (wheelDiscCanvas && wheelDiscCacheKey === cacheKey && wheelDiscCanvas.width === discPxSize && wheelDiscCanvas.height === discPxSize) {
      return wheelDiscCanvas;
    }
    if (!wheelDiscCanvas) {
      wheelDiscCanvas = document.createElement('canvas');
    }
    if (wheelDiscCanvas.width !== discPxSize || wheelDiscCanvas.height !== discPxSize) {
      wheelDiscCanvas.width = discPxSize;
      wheelDiscCanvas.height = discPxSize;
    }

    var dctx = wheelDiscCanvas.getContext('2d');
    dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dctx.clearRect(0, 0, discCssSize, discCssSize);

    var step = (Math.PI * 2) / list.length;

    // 外圈深棕描边
    dctx.beginPath();
    dctx.arc(discCssHalf, discCssHalf, radius + 4, 0, Math.PI * 2);
    dctx.fillStyle = '#3d2c2e';
    dctx.fill();

    // 预渲染各美食扇区及旋转文字（仅在选项/dpr/尺寸变化时执行一次）
    for (var i = 0; i < list.length; i++) {
      var start = i * step;
      var end = start + step;
      dctx.beginPath();
      dctx.moveTo(discCssHalf, discCssHalf);
      dctx.arc(discCssHalf, discCssHalf, radius, start, end);
      dctx.closePath();
      dctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length];
      dctx.fill();
      dctx.strokeStyle = '#fffdf7';
      dctx.lineWidth = 2;
      dctx.stroke();

      dctx.save();
      dctx.translate(discCssHalf, discCssHalf);
      dctx.rotate(start + step / 2);
      dctx.textAlign = 'right';
      dctx.textBaseline = 'middle';
      dctx.fillStyle = '#3d2c2e';
      dctx.font = '700 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      var label = list[i].length > 6 ? list[i].slice(0, 5) + '…' : list[i];
      dctx.fillText(label, radius - 10, 0);
      dctx.restore();
    }

    wheelDiscCacheKey = cacheKey;
    return wheelDiscCanvas;
  }

  function drawCanteenWheel(canvas, options, angleRad) {
    if (!canvas || !canvas.getContext) return;
    var list = Array.isArray(options) && options.length > 0 ? options : ['食堂随机'];
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cssSize = 240;
    var size = Math.round(cssSize * dpr);
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
    }

    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);

    var cx = cssSize / 2;
    var cy = cssSize / 2 + 4;
    var radius = 104;
    var discCssHalf = radius + 6;
    var discCssSize = discCssHalf * 2;
    var discCanvas = getCachedWheelDisc(list, dpr, size, radius);

    // 旋转合成预渲染转盘圆盘
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad || 0);
    ctx.drawImage(discCanvas, -discCssHalf, -discCssHalf, discCssSize, discCssSize);
    ctx.restore();

    // 转盘中心圆扣（保持文字始终正立）
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#3d2c2e';
    ctx.stroke();

    ctx.fillStyle = '#3d2c2e';
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('吃啥', cx, cy + 0.5);

    // 顶部固定红色三角指针
    ctx.beginPath();
    ctx.moveTo(cx, cy - radius + 10);
    ctx.lineTo(cx - 10, cy - radius - 8);
    ctx.lineTo(cx + 10, cy - radius - 8);
    ctx.closePath();
    ctx.fillStyle = '#d64933';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#3d2c2e';
    ctx.stroke();
  }

  // ==================== 操场校园跑记录（本学期次数与公里数统计） ====================
  function getSemesterDateBounds(state) {
    var sem = (state && state.semester) || (TT.store ? TT.store.getSemester() : { startDate: '2026-08-31', totalWeeks: 20 });
    var parts = String(sem.startDate || '2026-08-31').split('-');
    var start = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10), 0, 0, 0, 0);
    var totalWeeks = Math.max(1, parseInt(sem.totalWeeks, 10) || 20);
    var end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + totalWeeks * 7 - 1, 0, 0, 0, 0);
    return {
      startKey: formatDateKey(start),
      endKey: formatDateKey(end),
      startLabel: (start.getMonth() + 1) + '月' + start.getDate() + '日',
      endLabel: (end.getMonth() + 1) + '月' + end.getDate() + '日',
      totalWeeks: totalWeeks
    };
  }

  function getSemesterRunStats(state) {
    var bounds = getSemesterDateBounds(state);
    var allRuns = (state && state.campusRuns) || [];
    var matched = [];
    var totalKm = 0;

    for (var i = 0; i < allRuns.length; i++) {
      var r = allRuns[i];
      if (!r || !r.date) continue;
      if (r.date >= bounds.startKey && r.date <= bounds.endKey) {
        matched.push(r);
        totalKm += Number(r.km) || 0;
      }
    }
    matched.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return String(b.id).localeCompare(String(a.id));
    });

    return {
      count: matched.length,
      totalKm: Math.round(totalKm * 100) / 100,
      runs: matched,
      startKey: bounds.startKey,
      endKey: bounds.endKey,
      rangeLabel: bounds.startLabel + ' – ' + bounds.endLabel
    };
  }

  function logTodayRun(kmInput, nowDate) {
    var val = Math.round(Number(kmInput) * 100) / 100;
    if (isNaN(val) || val <= 0 || val > 200) {
      return { ok: false, reason: '请输入有效的跑步公里数（0.01 – 200 公里）' };
    }
    var dateKey = formatDateKey(nowDate || new Date());
    var rec = TT.store.addCampusRun(dateKey, val);
    if (!rec) {
      return { ok: false, reason: '记录校园跑失败，请重试' };
    }
    var curState = typeof TT.store.getStateRef === 'function' ? TT.store.getStateRef() : TT.store.getStateSnapshot();
    var stats = getSemesterRunStats(curState);
    return { ok: true, record: rec, stats: stats };
  }

  // ==================== 多周期小镇小结（昨日 / 本周 / 本月 / 本学期） ====================
  function getPeriodBounds(periodType, state, nowDate) {
    var d = nowDate && typeof nowDate.getTime === 'function' ? nowDate : new Date();
    var todayMid = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);

    if (periodType === 'week') {
      var dayIdx = todayMid.getDay() === 0 ? 7 : todayMid.getDay();
      var mon = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() - (dayIdx - 1));
      var sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
      return {
        period: 'week',
        title: '本周',
        startKey: formatDateKey(mon),
        endKey: formatDateKey(sun),
        dateLabel: (mon.getMonth() + 1) + '月' + mon.getDate() + '日 – ' + (sun.getMonth() + 1) + '月' + sun.getDate() + '日'
      };
    }

    if (periodType === 'month') {
      var mStart = new Date(todayMid.getFullYear(), todayMid.getMonth(), 1);
      var mEnd = new Date(todayMid.getFullYear(), todayMid.getMonth() + 1, 0);
      return {
        period: 'month',
        title: '本月',
        startKey: formatDateKey(mStart),
        endKey: formatDateKey(mEnd),
        dateLabel: todayMid.getFullYear() + '年' + (todayMid.getMonth() + 1) + '月'
      };
    }

    if (periodType === 'semester') {
      var sb = getSemesterDateBounds(state);
      return {
        period: 'semester',
        title: '本学期',
        startKey: sb.startKey,
        endKey: sb.endKey,
        dateLabel: sb.startLabel + ' – ' + sb.endLabel + '（共 ' + sb.totalWeeks + ' 周）'
      };
    }

    var yesterday = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() - 1);
    var yKey = formatDateKey(yesterday);
    return {
      period: 'yesterday',
      title: '昨日',
      startKey: yKey,
      endKey: yKey,
      dateLabel: (yesterday.getMonth() + 1) + '月' + yesterday.getDate() + '日'
    };
  }

  function getPeriodSummary(state, periodType, nowDate) {
    var bounds = getPeriodBounds(periodType || 'yesterday', state, nowDate);
    var checkinsMap = (state && state.checkins) || {};
    var sessions = (state && state.studySessions) || [];
    var runs = (state && state.campusRuns) || [];
    var maxCoins = TT.store && TT.store.getMaxCoins ? TT.store.getMaxCoins() : 99999;

    var attendedCount = 0;
    var sources = [];
    if (periodType !== 'semester' && state && Array.isArray(state.terms) && state.terms.length > 0) {
      sources = state.terms;
    } else {
      sources = [{ courses: (state && state.courses) || [], checkins: checkinsMap }];
    }
    for (var si = 0; si < sources.length; si++) {
      var src = sources[si];
      if (!src) continue;
      var cSet = Object.create(null);
      var cList = src.courses || [];
      for (var ci = 0; ci < cList.length; ci++) {
        if (cList[ci] && cList[ci].id) cSet[cList[ci].id] = true;
      }
      var cMap = src.checkins || {};
      var cKeys = Object.keys(cMap);
      for (var i = 0; i < cKeys.length; i++) {
        var k = cKeys[i];
        if (k >= bounds.startKey && k <= bounds.endKey && Array.isArray(cMap[k])) {
          for (var q = 0; q < cMap[k].length; q++) {
            if (cSet[cMap[k][q]]) attendedCount += 1;
          }
        }
      }
    }

    var studyMinutes = 0;
    var coinsEarned = 0;
    for (var j = 0; j < sessions.length; j++) {
      var s = sessions[j];
      if (!s || !s.date) continue;
      if (s.date >= bounds.startKey && s.date <= bounds.endKey) {
        studyMinutes += s.minutes || 0;
        var earned = typeof s.coins === 'number' ? s.coins : getCoinsForMinutes(s.minutes || 0);
        coinsEarned += earned;
      }
    }
    if (coinsEarned > maxCoins) coinsEarned = maxCoins;

    var runCount = 0;
    var runKm = 0;
    for (var r = 0; r < runs.length; r++) {
      if (runs[r] && runs[r].date >= bounds.startKey && runs[r].date <= bounds.endKey) {
        runCount += 1;
        runKm += Number(runs[r].km) || 0;
      }
    }

    var currentCoins = state && typeof state.coins === 'number' ? state.coins : 0;

    return {
      period: bounds.period,
      title: bounds.title,
      startKey: bounds.startKey,
      endKey: bounds.endKey,
      dateKey: bounds.startKey,
      dateLabel: bounds.dateLabel,
      attendedCount: attendedCount,
      studyMinutes: studyMinutes,
      coinsEarned: coinsEarned,
      coinsCapped: currentCoins >= maxCoins,
      maxCoins: maxCoins,
      runCount: runCount,
      runKm: Math.round(runKm * 100) / 100
    };
  }

  function getYesterdaySummary(state, nowDate) {
    return getPeriodSummary(state, 'yesterday', nowDate);
  }

  function shouldShowDailySummary(state, nowDate) {
    if (!state) return false;
    var todayKey = formatDateKey(nowDate || new Date());
    if (state.lastSummaryDate === todayKey) return false;
    var hasActivity =
      (state.courses && state.courses.length > 0) ||
      (state.studySessions && state.studySessions.length > 0) ||
      (state.checkins && Object.keys(state.checkins).length > 0) ||
      (state.campusRuns && state.campusRuns.length > 0);
    return Boolean(hasActivity);
  }

  function markDailySummarySeen(nowDate) {
    var todayKey = formatDateKey(nowDate || new Date());
    TT.store.setLastSummaryDate(todayKey);
  }

  TT.campus = {
    FACILITIES: FACILITIES,
    getCatalog: getCatalog,
    getCatalogItem: getCatalogItem,
    getCoinsForMinutes: getCoinsForMinutes,
    formatElapsed: formatElapsed,
    startStudy: startStudy,
    toggleBreak: toggleBreak,
    finishStudy: finishStudy,
    cancelStudy: cancelStudy,
    tickStudy: tickStudy,
    getStudyStats: getStudyStats,
    getSemesterRunStats: getSemesterRunStats,
    logTodayRun: logTodayRun,
    canPlaceAt: canPlaceAt,
    buyAndPlaceDecoration: buyAndPlaceDecoration,
    movePlacedDecoration: movePlacedDecoration,
    recycleDecoration: recycleDecoration,
    pickWheelIndex: pickWheelIndex,
    drawCanteenWheel: drawCanteenWheel,
    getPeriodSummary: getPeriodSummary,
    getYesterdaySummary: getYesterdaySummary,
    shouldShowDailySummary: shouldShowDailySummary,
    markDailySummarySeen: markDailySummarySeen
  };
})(window.TT = window.TT || {});
