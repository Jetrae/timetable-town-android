(function (TT) {
  'use strict';

  var MAX_SHARE_URL_LEN = 4000;
  var POSTER_W = 1080;
  var POSTER_H = 1440;

  var POSTER_THEMES = {
    day: {
      id: 'day',
      label: '日间',
      bg: '#fdf6e3',
      card: '#fffdf7',
      cardAlt: '#f6ecd4',
      ink: '#3d2c2e',
      muted: '#7b6668',
      accent: '#f4a261',
      border: '#d8c39e',
      frameStroke: '#3d2c2e',
      dayPhase: { phase: 'day', label: '白天', icon: '☀️', lightsOn: false, isSleepTime: false }
    },
    dusk: {
      id: 'dusk',
      label: '黄昏',
      bg: '#faeae0',
      card: '#fff7f0',
      cardAlt: '#f4dcd0',
      ink: '#43282e',
      muted: '#886067',
      accent: '#e07a5f',
      border: '#dfb4a4',
      frameStroke: '#43282e',
      dayPhase: { phase: 'dusk', label: '傍晚', icon: '🌇', lightsOn: true, isSleepTime: false }
    },
    night: {
      id: 'night',
      label: '夜景',
      bg: '#161f36',
      card: '#212e4f',
      cardAlt: '#2a3a61',
      ink: '#fdf6e3',
      muted: '#b3c4e3',
      accent: '#ffe07a',
      border: '#3d5282',
      frameStroke: '#ffe07a',
      dayPhase: { phase: 'night', label: '夜晚', icon: '🌙', lightsOn: true, isSleepTime: false }
    }
  };

  var WEATHER_META = {
    sunny: { type: 'sunny', label: '晴天', icon: '☀️' },
    cloudy: { type: 'cloudy', label: '多云', icon: '⛅' },
    rainy: { type: 'rainy', label: '小雨', icon: '🌦️' }
  };

  // 内置 2 个完整示例小镇（帮助评委与首次体验者 10 秒看懂）
  var DEMO_TOWNS = [
    {
      id: 'xiaoming',
      title: '小明的小镇',
      tagline: '大二计科 · 阳光正好，小猫正在操场边打盹',
      nickname: '小明',
      courses: [
        { id: 'xm_1', name: '高等数学', location: '教三 201', day: 1, startPeriod: 1, endPeriod: 2, color: '#e76f51' },
        { id: 'xm_2', name: '高等数学', location: '教三 201', day: 3, startPeriod: 1, endPeriod: 2, color: '#e76f51' },
        { id: 'xm_3', name: '程序设计', location: '实验楼 B402', day: 2, startPeriod: 3, endPeriod: 4, color: '#5fa8d3' },
        { id: 'xm_4', name: '程序设计', location: '实验楼 B402', day: 4, startPeriod: 3, endPeriod: 4, color: '#5fa8d3' },
        { id: 'xm_5', name: '大学英语', location: '外语楼 305', day: 1, startPeriod: 5, endPeriod: 6, color: '#2a9d8f' },
        { id: 'xm_6', name: '大学物理', location: '教二 108', day: 2, startPeriod: 7, endPeriod: 8, color: '#d9a441' },
        { id: 'xm_7', name: '体育', location: '南区操场', day: 3, startPeriod: 5, endPeriod: 6, color: '#7bb661' },
        { id: 'xm_8', name: '线性代数', location: '教三 306', day: 5, startPeriod: 1, endPeriod: 2, color: '#7b6fd0' }
      ],
      growth: {
        '高等数学': [40, 4],
        '程序设计': [90, 9],
        '大学英语': [30, 3],
        '体育': [20, 2]
      },
      decorations: [
        { id: 'xmd_1', type: 'cat', x: 128, y: 126 },
        { id: 'xmd_2', type: 'lamp', x: 74, y: 103 },
        { id: 'xmd_3', type: 'bench', x: 192, y: 124 },
        { id: 'xmd_4', type: 'flowerbed', x: 238, y: 214 }
      ],
      weather: ['sunny', 92, 75]
    },
    {
      id: 'xiaohong',
      title: '学霸小红的小镇',
      tagline: '全勤满级钟楼 · 图书馆专注 180 分钟装扮满园',
      nickname: '学霸小红',
      courses: [
        { id: 'xh_1', name: '机器学习', location: '信科 501', day: 1, startPeriod: 1, endPeriod: 3, color: '#e76f51' },
        { id: 'xh_2', name: '机器学习', location: '信科 501', day: 4, startPeriod: 1, endPeriod: 3, color: '#e76f51' },
        { id: 'xh_3', name: '数据结构', location: '实验楼 A201', day: 2, startPeriod: 1, endPeriod: 2, color: '#5fa8d3' },
        { id: 'xh_4', name: '数据结构', location: '实验楼 A201', day: 5, startPeriod: 1, endPeriod: 2, color: '#5fa8d3' },
        { id: 'xh_5', name: '高等数学', location: '教一 102', day: 1, startPeriod: 5, endPeriod: 6, color: '#7b6fd0' },
        { id: 'xh_6', name: '高等数学', location: '教一 102', day: 3, startPeriod: 5, endPeriod: 6, color: '#7b6fd0' },
        { id: 'xh_7', name: '英语口语', location: '外语楼 208', day: 2, startPeriod: 5, endPeriod: 6, color: '#2a9d8f' },
        { id: 'xh_8', name: '线性代数', location: '教三 306', day: 3, startPeriod: 1, endPeriod: 2, color: '#f4a261' },
        { id: 'xh_9', name: '艺术鉴赏', location: '音乐厅', day: 5, startPeriod: 5, endPeriod: 6, color: '#d66b88' }
      ],
      growth: {
        '机器学习': [165, 17],
        '数据结构': [95, 10],
        '高等数学': [85, 9],
        '英语口语': [40, 4],
        '线性代数': [35, 4]
      },
      decorations: [
        { id: 'xhd_1', type: 'fountain', x: 160, y: 132 },
        { id: 'xhd_2', type: 'windmill', x: 98, y: 138 },
        { id: 'xhd_3', type: 'cat', x: 126, y: 196 },
        { id: 'xhd_4', type: 'swing', x: 192, y: 195 },
        { id: 'xhd_5', type: 'lamp', x: 74, y: 103 },
        { id: 'xhd_6', type: 'balloon', x: 214, y: 88 }
      ],
      weather: ['sunny', 100, 180]
    }
  ];

  // ==================== UTF-8 安全 Base64URL 编解码 ====================
  var SHARED_TEXT_ENCODER = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  var SHARED_UTF8_FATAL_DECODER = null;
  if (typeof TextDecoder !== 'undefined') {
    try {
      SHARED_UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });
    } catch (e) {
      SHARED_UTF8_FATAL_DECODER = null;
    }
  }

  function encodeBase64Url(str) {
    var bytes;
    if (SHARED_TEXT_ENCODER) {
      bytes = SHARED_TEXT_ENCODER.encode(str);
    } else {
      var utf8 = unescape(encodeURIComponent(str));
      bytes = new Uint8Array(utf8.length);
      for (var i = 0; i < utf8.length; i++) {
        bytes[i] = utf8.charCodeAt(i);
      }
    }
    var binary = '';
    for (var j = 0; j < bytes.length; j++) {
      binary += String.fromCharCode(bytes[j]);
    }
    var b64 = typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeBase64Url(token) {
    var clean = String(token || '').replace(/-/g, '+').replace(/_/g, '/');
    while (clean.length % 4 !== 0) {
      clean += '=';
    }
    var bytes;
    if (typeof atob === 'function') {
      var binary = atob(clean);
      bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
    } else {
      bytes = new Uint8Array(Buffer.from(clean, 'base64'));
    }
    if (SHARED_UTF8_FATAL_DECODER) {
      return SHARED_UTF8_FATAL_DECODER.decode(bytes);
    }
    var raw = '';
    for (var j = 0; j < bytes.length; j++) {
      raw += String.fromCharCode(bytes[j]);
    }
    return decodeURIComponent(escape(raw));
  }

  // 获取本周与总计自习分钟（海报与分享共用）
  function computePosterStats(state, now, overrideGrowthMap, overrideWeather, overrideStudyMin) {
    var courses = (state && state.courses) || [];
    var growthMap = overrideGrowthMap || (TT.growth ? TT.growth.getAllBuildingGrowth(state, now) : {});
    var rawWeather = overrideWeather || (TT.growth ? TT.growth.getWeeklyWeather(now, state) : WEATHER_META.sunny);
    var wFallback = (rawWeather && rawWeather.type && Object.prototype.hasOwnProperty.call(WEATHER_META, rawWeather.type))
      ? WEATHER_META[rawWeather.type]
      : WEATHER_META.sunny;
    var weather = {
      type: (rawWeather && rawWeather.type) || wFallback.type,
      label: (rawWeather && rawWeather.label) || wFallback.label,
      icon: (rawWeather && rawWeather.icon) || wFallback.icon,
      rate: rawWeather && rawWeather.rate !== undefined ? rawWeather.rate : null,
      attended: (rawWeather && rawWeather.attended) || 0,
      totalEnded: (rawWeather && rawWeather.totalEnded) || 0
    };

    var studyMinutes = 0;
    if (typeof overrideStudyMin === 'number') {
      studyMinutes = overrideStudyMin;
    } else if (TT.campus) {
      studyMinutes = TT.campus.getStudyStats(state, now).totalMinutes;
    }

    var topName = '';
    var topLevel = 1;
    var topPoints = -1;
    var keys = Object.keys(growthMap);
    for (var i = 0; i < keys.length; i++) {
      var g = growthMap[keys[i]];
      if (!g || !g.levelInfo) continue;
      if (g.points > topPoints) {
        topPoints = g.points;
        topLevel = g.levelInfo.level;
        topName = keys[i];
      }
    }
    if (!topName && courses.length > 0) {
      topName = courses[0].name;
    }

    var rateText = weather.rate === null
      ? '待开启'
      : Math.round(weather.rate * 100) + '%';
    var rateSub = weather.totalEnded > 0
      ? '已打卡 ' + weather.attended + ' / ' + weather.totalEnded + ' 课'
      : '本周晴朗起步';

    return {
      weather: weather,
      growthMap: growthMap,
      studyMinutes: studyMinutes,
      rateText: rateText,
      rateSub: rateSub,
      topName: topName || '空地建设中',
      topLevel: topLevel
    };
  }

  // ==================== 分享链接编码与自动长度精简 ====================
  function buildCompactPayload(state, options) {
    var opts = options || {};
    var hideLocation = Boolean(opts.hideLocation);
    var now = opts.now || new Date();
    var courses = (state && state.courses) || [];
    var decos = (state && state.decorations) || [];
    var nickname = String(opts.nickname !== undefined ? opts.nickname : (state && state.nickname) || '').trim().slice(0, 8);

    var growthMap = opts.growthMap || (TT.growth ? TT.growth.getAllBuildingGrowth(state, now) : Object.create(null));
    var compactGrowth = Object.create(null);
    var gKeys = Object.keys(growthMap);
    for (var i = 0; i < gKeys.length; i++) {
      var g = growthMap[gKeys[i]];
      if (g && (g.points > 0 || g.attendCount > 0)) {
        compactGrowth[gKeys[i]] = [g.points, g.attendCount];
      }
    }

    var weather = opts.weather || (TT.growth ? TT.growth.getWeeklyWeather(now, state) : WEATHER_META.sunny);
    var studyMinutes = typeof opts.studyMinutes === 'number'
      ? opts.studyMinutes
      : (TT.campus ? TT.campus.getStudyStats(state, now).totalMinutes : 0);

    var sem = (state && state.semester) || (TT.store ? TT.store.getSemester() : null);
    return {
      v: 1,
      n: nickname,
      s: sem ? [sem.startDate, sem.totalWeeks] : undefined,
      c: courses.map(function (c) {
        var row = [
          c.name,
          hideLocation ? '' : (c.location || ''),
          c.day,
          c.startPeriod,
          c.endPeriod,
          c.color
        ];
        var hasExtra = (c.startWeek && c.startWeek !== 1) ||
          (c.endWeek && c.endWeek !== 20) ||
          (c.weekType && c.weekType !== 'all') ||
          c.credits || c.teacher || c.customStart || c.customEnd || c.notes;
        if (hasExtra) {
          var wt = c.weekType === 'odd' ? 'o' : (c.weekType === 'even' ? 'e' : 'a');
          row.push(
            c.startWeek || 1,
            c.endWeek || 20,
            wt,
            c.credits || '',
            c.teacher || '',
            c.customStart || '',
            c.customEnd || '',
            c.notes || ''
          );
        }
        return row;
      }),
      g: compactGrowth,
      d: decos.map(function (d) {
        return [d.type, d.x, d.y];
      }),
      w: [
        weather.type || 'sunny',
        weather.rate === null || weather.rate === undefined ? -1 : Math.round(weather.rate * 100),
        studyMinutes
      ]
    };
  }

  function encodeShareLink(state, options) {
    var opts = options || {};
    var baseUrl = opts.baseUrl !== undefined
      ? opts.baseUrl
      : (typeof window !== 'undefined' && window.location ? window.location.href.split('#')[0] : '');

    var payload = buildCompactPayload(state, opts);
    var trimmed = false;
    var trimReason = '';

    function makeToken(obj) {
      return encodeBase64Url(JSON.stringify(obj));
    }

    var token = makeToken(payload);
    var hash = '#share=' + token;
    var fullUrl = baseUrl + hash;

    // 超过 4000 字符时逐步自动精简（先去装饰，再精简成长与超量课程）
    if (fullUrl.length > MAX_SHARE_URL_LEN && payload.d.length > 0) {
      payload.d = [];
      trimmed = true;
      trimReason = '分享内容较长，已自动精简小镇装饰以控制链接在 4000 字符内';
      token = makeToken(payload);
      hash = '#share=' + token;
      fullUrl = baseUrl + hash;
    }

    if (fullUrl.length > MAX_SHARE_URL_LEN && Object.keys(payload.g).length > 0) {
      payload.g = Object.create(null);
      trimmed = true;
      trimReason = '分享内容较长，已自动精简装饰与部分成长详情以控制链接长度';
      token = makeToken(payload);
      hash = '#share=' + token;
      fullUrl = baseUrl + hash;
    }

    while (fullUrl.length > MAX_SHARE_URL_LEN && payload.c.length > 1) {
      payload.c.pop();
      trimmed = true;
      trimReason = '课程数量较多，分享链接已自动截取前 ' + payload.c.length + ' 个时段';
      token = makeToken(payload);
      hash = '#share=' + token;
      fullUrl = baseUrl + hash;
    }

    return {
      url: fullUrl,
      hash: hash,
      token: token,
      trimmed: trimmed,
      trimReason: trimReason,
      length: fullUrl.length
    };
  }

  function isValidHHMM(str) {
    return typeof str === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(str.trim());
  }

  // 解析 #share=... 为只读串门上下文，任何损坏输入均安全返回 { ok: false }
  function decodeShareHash(rawHash) {
    var str = String(rawHash || '').trim();
    if (!str) return null;
    var match = str.match(/^#?share=([A-Za-z0-9\-_]+)$/i);
    if (!match) {
      return { ok: false, error: '分享链接格式不正确，可能已被截断或篡改。' };
    }

    try {
      var jsonStr = decodeBase64Url(match[1]);
      var data = JSON.parse(jsonStr);
      if (!data || typeof data !== 'object' || data.v !== 1 || !Array.isArray(data.c)) {
        return { ok: false, error: '分享数据版本不支持或内容已损坏。' };
      }

      var periods = TT.store ? TT.store.getPeriods() : [];
      var maxPeriod = periods.length || 10;
      var courses = [];
      var maxShareCourses = Math.min(data.c.length, 200);
      for (var i = 0; i < maxShareCourses; i++) {
        var row = data.c[i];
        if (!Array.isArray(row) || row.length < 6) continue;
        var name = typeof row[0] === 'string' ? row[0].trim().slice(0, 40) : '';
        if (!name) continue;
        var loc = typeof row[1] === 'string' ? row[1].trim().slice(0, 40) : '';
        var day = parseInt(row[2], 10);
        var sp = parseInt(row[3], 10);
        var ep = parseInt(row[4], 10);
        var color = typeof row[5] === 'string' && /^#[0-9a-fA-F]{6}$/.test(row[5]) ? row[5] : '#e76f51';
        if (!(day >= 1 && day <= 7) || !(sp >= 1 && sp <= maxPeriod)) continue;
        if (!(ep >= sp && ep <= maxPeriod)) ep = sp;

        var wtRaw = row[8];
        var wt = wtRaw === 'o' || wtRaw === 'odd' ? 'odd' : (wtRaw === 'e' || wtRaw === 'even' ? 'even' : 'all');
        var sw = parseInt(row[6], 10);
        var ew = parseInt(row[7], 10);
        if (!(sw >= 1 && sw <= 30)) sw = 1;
        if (!(ew >= sw && ew <= 30)) ew = Math.max(sw, 20);
        if (sw === ew && ((wt === 'odd' && sw % 2 === 0) || (wt === 'even' && sw % 2 === 1))) continue;

        var cs = isValidHHMM(row[11]) ? row[11].trim() : '';
        var ce = isValidHHMM(row[12]) ? row[12].trim() : '';
        if (!cs || !ce || ce <= cs) {
          cs = '';
          ce = '';
        }

        courses.push({
          id: 'visit_' + i,
          name: name,
          location: loc,
          day: day,
          startPeriod: sp,
          endPeriod: ep,
          color: color,
          startWeek: sw,
          endWeek: ew,
          weekType: wt,
          credits: typeof row[9] === 'string' ? row[9].slice(0, 8) : '',
          teacher: typeof row[10] === 'string' ? row[10].slice(0, 24) : '',
          customStart: cs,
          customEnd: ce,
          notes: typeof row[13] === 'string' ? row[13].slice(0, 80) : ''
        });
      }

      // 重建只读成长映射（无原型链防 constructor/__proto__ 等保留字碰撞）
      var growthMap = Object.create(null);
      var rawG = data.g && typeof data.g === 'object' ? data.g : {};
      for (var cIdx = 0; cIdx < courses.length; cIdx++) {
        var cName = courses[cIdx].name;
        if (growthMap[cName]) continue;
        var hasOwnG = Object.prototype.hasOwnProperty.call(rawG, cName);
        var gPair = hasOwnG && Array.isArray(rawG[cName]) ? rawG[cName] : [0, 0];
        var pts = Math.max(0, parseInt(gPair[0], 10) || 0);
        var att = Math.max(0, parseInt(gPair[1], 10) || 0);
        var lvInfo = TT.growth
          ? TT.growth.getLevelInfo(pts)
          : { level: 1, label: 'Lv1', points: pts, nextPoints: 30, progressPct: 0, isMax: false };
        growthMap[cName] = {
          courseName: cName,
          points: pts,
          attendCount: att,
          makeupCount: 0,
          levelInfo: lvInfo,
          hasWeeds: false,
          gentleNote: ''
        };
      }

      // 重建只读装饰（上限 100 件防超大载荷卡顿）
      var decorations = [];
      if (Array.isArray(data.d)) {
        var maxShareDecos = Math.min(data.d.length, 100);
        for (var d = 0; d < maxShareDecos; d++) {
          var item = data.d[d];
          if (!Array.isArray(item) || item.length < 3) continue;
          var dType = typeof item[0] === 'string' ? item[0].trim() : '';
          var dx = Number(item[1]);
          var dy = Number(item[2]);
          if (!dType || isNaN(dx) || isNaN(dy)) continue;
          if (TT.campus && !TT.campus.getCatalogItem(dType)) continue;
          decorations.push({
            id: 'vdeco_' + d,
            type: dType,
            x: Math.round(Math.max(12, Math.min(308, dx))),
            y: Math.round(Math.max(50, Math.min(228, dy)))
          });
        }
      }

      // 重建天气与自习数据（严格只查自身属性，防止 constructor/__proto__ 等原型键污染）
      var wArr = Array.isArray(data.w) ? data.w : ['sunny', -1, 0];
      var wTypeKey = typeof wArr[0] === 'string' ? wArr[0] : '';
      var wBase = Object.prototype.hasOwnProperty.call(WEATHER_META, wTypeKey)
        ? WEATHER_META[wTypeKey]
        : WEATHER_META.sunny;
      var wRateNum = parseInt(wArr[1], 10);
      var studyMinutes = Math.max(0, parseInt(wArr[2], 10) || 0);
      var weather = {
        type: wBase.type,
        label: wBase.label,
        icon: wBase.icon,
        rate: !isNaN(wRateNum) && wRateNum >= 0 ? Math.min(1, wRateNum / 100) : null,
        attended: 0,
        totalEnded: 0
      };

      var nickname = typeof data.n === 'string' && data.n.trim()
        ? data.n.trim().slice(0, 8)
        : '某位同学';

      var rawVisitSem = Array.isArray(data.s) && data.s.length >= 2
        ? { startDate: String(data.s[0]), totalWeeks: parseInt(data.s[1], 10) }
        : null;
      var visitSem = TT.store && typeof TT.store.sanitizeSemester === 'function'
        ? TT.store.sanitizeSemester(rawVisitSem || TT.store.getSemester())
        : { startDate: '2026-08-31', totalWeeks: 20 };

      return {
        ok: true,
        nickname: nickname,
        state: {
          periods: periods,
          semester: visitSem,
          courses: courses,
          decorations: decorations,
          checkins: {},
          makeupCheckins: {},
          studySessions: [],
          coins: 0,
          nickname: nickname
        },
        growthMap: growthMap,
        weather: weather,
        studyMinutes: studyMinutes
      };
    } catch (err) {
      return { ok: false, error: '无法解析该串门链接，请确认链接完整未损坏。' };
    }
  }

  // 获取内置示例小镇列表及对应真实分享哈希
  function getDemoTowns() {
    return DEMO_TOWNS.map(function (t) {
      return {
        id: t.id,
        title: t.title,
        tagline: t.tagline,
        nickname: t.nickname
      };
    });
  }

  function buildDemoTownHash(demoId) {
    var target = null;
    for (var i = 0; i < DEMO_TOWNS.length; i++) {
      if (DEMO_TOWNS[i].id === demoId) {
        target = DEMO_TOWNS[i];
        break;
      }
    }
    if (!target) return '';

    var growthMap = Object.create(null);
    var gKeys = Object.keys(target.growth);
    for (var k = 0; k < gKeys.length; k++) {
      var pair = target.growth[gKeys[k]];
      growthMap[gKeys[k]] = {
        points: pair[0],
        attendCount: pair[1]
      };
    }

    var wMeta = Object.prototype.hasOwnProperty.call(WEATHER_META, target.weather[0])
      ? WEATHER_META[target.weather[0]]
      : WEATHER_META.sunny;
    var demoSem = TT.store && typeof TT.store.sanitizeSemester === 'function'
      ? TT.store.sanitizeSemester(null)
      : { startDate: '2026-08-31', totalWeeks: 20 };
    var encoded = encodeShareLink(
      {
        semester: demoSem,
        courses: target.courses,
        decorations: target.decorations,
        nickname: target.nickname
      },
      {
        baseUrl: '',
        nickname: target.nickname,
        hideLocation: false,
        growthMap: growthMap,
        weather: { type: wMeta.type, rate: target.weather[1] / 100 },
        studyMinutes: target.weather[2]
      }
    );
    return encoded.hash;
  }

  // ==================== 1080×1440 竖版「我的一周小镇」海报生成 ====================
  function drawRoundRect(ctx, x, y, w, h, r) {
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

  function fitText(ctx, text, maxW) {
    var str = String(text || '');
    if (ctx.measureText(str).width <= maxW) return str;
    var len = str.length;
    while (len > 1) {
      len -= 1;
      var cand = str.slice(0, len) + '…';
      if (ctx.measureText(cand).width <= maxW) return cand;
    }
    return str.slice(0, 1) + '…';
  }

  // 复用单一模块级离屏画布供海报内嵌小镇渲染，避免每次切换主题重新分配 960×720 表面
  var sharedTownOffCanvas = null;

  function getSharedTownOffCanvas() {
    if (!sharedTownOffCanvas) {
      sharedTownOffCanvas = document.createElement('canvas');
    }
    return sharedTownOffCanvas;
  }

  function renderPoster(canvas, state, options) {
    if (!canvas || !canvas.getContext) return;
    var opts = options || {};
    var themeKey = typeof opts.theme === 'string' ? opts.theme : '';
    var theme = Object.prototype.hasOwnProperty.call(POSTER_THEMES, themeKey)
      ? POSTER_THEMES[themeKey]
      : POSTER_THEMES.day;
    var now = opts.now || new Date();
    var fontFamily = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    var rawScale = typeof opts.previewScale === 'number' && isFinite(opts.previewScale) ? opts.previewScale : 1;
    var scale = Math.max(0.25, Math.min(2, rawScale));
    var outW = Math.round(POSTER_W * scale);
    var outH = Math.round(POSTER_H * scale);

    if (canvas.width !== outW || canvas.height !== outH) {
      canvas.width = outW;
      canvas.height = outH;
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (scale !== 1) {
      ctx.scale(scale, scale);
    }

    // 1. 背景底色与复古海报边框
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    drawRoundRect(ctx, 28, 28, POSTER_W - 56, POSTER_H - 56, 30);
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 4;
    ctx.stroke();

    // 2. 顶部徽标与标题
    var stats = computePosterStats(state, now, opts.growthMap, opts.weather, opts.studyMinutes);
    var nickname = String(opts.nickname !== undefined ? opts.nickname : (state && state.nickname) || '').trim().slice(0, 8);
    var titleText = nickname ? nickname + ' 的课表小镇' : '我的课表小镇';

    drawRoundRect(ctx, 370, 62, 340, 46, 23);
    ctx.fillStyle = theme.cardAlt;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 22px ' + fontFamily;
    ctx.fillStyle = theme.muted;
    ctx.fillText('🏡  TIMETABLE TOWN', POSTER_W / 2, 86);

    ctx.font = '900 54px ' + fontFamily;
    ctx.fillStyle = theme.ink;
    ctx.fillText(fitText(ctx, titleText, 920), POSTER_W / 2, 162);

    var buildingCount = TT.town
      ? (TT.town.getCachedLayout ? TT.town.getCachedLayout((state && state.courses) || []) : TT.town.computeLayout((state && state.courses) || [])).length
      : 0;
    var decoCount = (state && state.decorations && state.decorations.length) || 0;
    var subText =
      stats.weather.icon + ' 本周' + stats.weather.label +
      '   ·   ' + buildingCount + ' 栋课程建筑' +
      '   ·   ' + decoCount + ' 件校园装扮';
    ctx.font = '700 26px ' + fontFamily;
    ctx.fillStyle = theme.muted;
    ctx.fillText(fitText(ctx, subText, 940), POSTER_W / 2, 224);

    // 3. 复用 TT.town.render 绘制 960×720 高清小镇全景（显式标记 posterMode: true 避免污染交互缓存）
    var townOff = getSharedTownOffCanvas();
    var demoWalker = { x: 160, y: 168, facing: 1, moving: false, frame: 0, animPhase: 0, mode: 'free', badge: null };
    TT.town.render(townOff, state, {
      width: 960,
      height: 720,
      dpr: 1,
      posterMode: true,
      dayPhase: theme.dayPhase,
      weather: stats.weather,
      growthMap: stats.growthMap,
      walker: demoWalker,
      animTime: 0.6
    });

    var frameX = 60;
    var frameY = 266;
    var frameW = 960;
    var frameH = 720;

    // 柔和阴影托底
    drawRoundRect(ctx, frameX + 6, frameY + 10, frameW, frameH, 24);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fill();

    ctx.save();
    drawRoundRect(ctx, frameX, frameY, frameW, frameH, 24);
    ctx.clip();
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.drawImage(townOff, frameX, frameY, frameW, frameH);
    ctx.restore();

    drawRoundRect(ctx, frameX, frameY, frameW, frameH, 24);
    ctx.strokeStyle = theme.frameStroke;
    ctx.lineWidth = 5;
    ctx.stroke();

    // 4. 本周三项核心数据卡片（到课率 / 自习分钟 / 最高等级建筑）
    var cards = [
      { label: '本周到课率', value: stats.rateText, sub: stats.rateSub },
      { label: '图书馆自习', value: stats.studyMinutes + ' 分钟', sub: '每一分钟都在发光' },
      { label: '最高等级建筑', value: 'Lv' + stats.topLevel, sub: stats.topName }
    ];

    var cardY = 1022;
    var cardW = 304;
    var cardH = 164;
    var cardGap = 24;

    for (var i = 0; i < cards.length; i++) {
      var cx = 60 + i * (cardW + cardGap);
      drawRoundRect(ctx, cx, cardY, cardW, cardH, 20);
      ctx.fillStyle = theme.card;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '700 22px ' + fontFamily;
      ctx.fillStyle = theme.muted;
      ctx.fillText(cards[i].label, cx + cardW / 2, cardY + 38);

      ctx.font = '900 42px ' + fontFamily;
      ctx.fillStyle = theme.ink;
      ctx.fillText(fitText(ctx, cards[i].value, cardW - 32), cx + cardW / 2, cardY + 92);

      ctx.font = '700 21px ' + fontFamily;
      ctx.fillStyle = theme.accent;
      ctx.fillText(fitText(ctx, cards[i].sub, cardW - 32), cx + cardW / 2, cardY + 136);
    }

    // 5. 底部温暖一句话与作品署名（预留 options.quote 供 v0.7 每日小故事接入）
    var quoteY = 1216;
    drawRoundRect(ctx, 60, quoteY, 960, 90, 20);
    ctx.fillStyle = theme.cardAlt;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    var quoteText = opts.quote || '「每一节按时赴约的课，都在让属于我的校园小镇慢慢长大。」';
    ctx.font = '700 25px ' + fontFamily;
    ctx.fillStyle = theme.ink;
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, quoteText, 900), POSTER_W / 2, quoteY + 46);

    ctx.textAlign = 'left';
    ctx.font = '800 24px ' + fontFamily;
    ctx.fillStyle = theme.ink;
    ctx.fillText('课表小镇 · Timetable Town', 64, 1362);

    ctx.textAlign = 'right';
    ctx.font = '600 22px ' + fontFamily;
    ctx.fillStyle = theme.muted;
    ctx.fillText('把一周课表变成会长大的像素小镇', POSTER_W - 64, 1362);
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl || '').split(',');
    if (parts.length < 2 || typeof atob !== 'function' || typeof Blob === 'undefined') return null;
    var mimeM = parts[0].match(/:([^;]+);/);
    var mime = mimeM ? mimeM[1] : 'image/png';
    var binary = atob(parts[1]);
    var len = binary.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  function canvasToBlob(canvas, mimeType) {
    var type = mimeType || 'image/png';
    if (!canvas) {
      return Promise.reject(new Error('invalid_canvas'));
    }
    if (typeof canvas.toBlob === 'function') {
      return new Promise(function (resolve, reject) {
        try {
          canvas.toBlob(function (blob) {
            if (blob) {
              resolve(blob);
              return;
            }
            try {
              if (typeof canvas.toDataURL === 'function') {
                var fb = dataUrlToBlob(canvas.toDataURL(type));
                if (fb) {
                  resolve(fb);
                  return;
                }
              }
            } catch (e) {}
            reject(new Error('blob_failed'));
          }, type);
        } catch (err) {
          reject(err);
        }
      });
    }
    return new Promise(function (resolve, reject) {
      try {
        if (typeof canvas.toDataURL === 'function') {
          var blob = dataUrlToBlob(canvas.toDataURL(type));
          if (blob) {
            resolve(blob);
            return;
          }
        }
        reject(new Error('unsupported'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function triggerBlobDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.download = filename;
    link.href = url;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      try { URL.revokeObjectURL(url); } catch (e) {}
    }, 1000);
  }

  function downloadPoster(canvas, nickname, preencodedBlob) {
    if (!canvas && !preencodedBlob) return false;
    var safeName = String(nickname || '我的').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 8) || '我的';
    var filename = '课表小镇-' + safeName + '.png';

    if (preencodedBlob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      triggerBlobDownload(preencodedBlob, filename);
      return true;
    }

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && canvas && typeof canvas.toBlob === 'function') {
      canvasToBlob(canvas, 'image/png').then(function (blob) {
        triggerBlobDownload(blob, filename);
      }).catch(function () {
        if (canvas && typeof canvas.toDataURL === 'function') {
          var fallbackLink = document.createElement('a');
          fallbackLink.download = filename;
          fallbackLink.href = canvas.toDataURL('image/png');
          document.body.appendChild(fallbackLink);
          fallbackLink.click();
          document.body.removeChild(fallbackLink);
        }
      });
      return true;
    }

    if (!canvas || typeof canvas.toDataURL !== 'function') return false;
    var link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }

  function canCopyPosterImage() {
    return Boolean(
      typeof window !== 'undefined' &&
      window.ClipboardItem &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function'
    );
  }

  function copyPosterToClipboard(canvas, preencodedBlob) {
    if (!canCopyPosterImage() || (!canvas && !preencodedBlob)) {
      return Promise.reject(new Error('unsupported'));
    }
    var blobPromise = preencodedBlob ? Promise.resolve(preencodedBlob) : canvasToBlob(canvas, 'image/png');
    return blobPromise.then(function (blob) {
      var item = new window.ClipboardItem({ 'image/png': blob });
      return navigator.clipboard.write([item]);
    });
  }

  TT.share = {
    POSTER_W: POSTER_W,
    POSTER_H: POSTER_H,
    MAX_SHARE_URL_LEN: MAX_SHARE_URL_LEN,
    POSTER_THEMES: POSTER_THEMES,
    encodeShareLink: encodeShareLink,
    decodeShareHash: decodeShareHash,
    getDemoTowns: getDemoTowns,
    buildDemoTownHash: buildDemoTownHash,
    renderPoster: renderPoster,
    canvasToBlob: canvasToBlob,
    downloadPoster: downloadPoster,
    canCopyPosterImage: canCopyPosterImage,
    copyPosterToClipboard: copyPosterToClipboard
  };
})(window.TT = window.TT || {});
