(function (TT) {
  'use strict';

  var STORAGE_KEY = 'ttown.v1';
  var SCHEMA_VERSION = 8;
  var MAX_COINS = 99999;
  var storageAvailable = true;
  var storageErrorHandler = null;
  var storageErrorNotified = false;

  // 根据当前日期推算合理的开学第一周周一（如 2026-12-18 对应 2026-08-31，正好第 16 周）
  function computeDefaultSemesterStart(refDate) {
    var d = refDate && typeof refDate.getTime === 'function' ? refDate : new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var anchor;
    if (m >= 9) {
      anchor = new Date(y, 8, 1);
    } else if (m === 1) {
      anchor = new Date(y - 1, 8, 1);
    } else if (m >= 2 && m <= 7) {
      anchor = new Date(y, 2, 1);
    } else {
      anchor = new Date(y, d.getMonth(), d.getDate());
    }
    var dayIdx = anchor.getDay() === 0 ? 7 : anchor.getDay();
    var mon = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - (dayIdx - 1));
    return mon.getFullYear() + '-' + ('0' + (mon.getMonth() + 1)).slice(-2) + '-' + ('0' + mon.getDate()).slice(-2);
  }

  function isValidDateKey(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    var p = str.split('-');
    var y = parseInt(p[0], 10);
    var m = parseInt(p[1], 10);
    var day = parseInt(p[2], 10);
    if (y < 1970 || y > 2100 || m < 1 || m > 12 || day < 1 || day > 31) return false;
    var d = new Date(y, m - 1, day);
    return !isNaN(d.getTime()) && d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === day;
  }

  function normalizeToMonday(dateStr) {
    if (!isValidDateKey(dateStr)) {
      return computeDefaultSemesterStart();
    }
    var parts = dateStr.split('-');
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    var dayIdx = d.getDay() === 0 ? 7 : d.getDay();
    var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (dayIdx - 1));
    return mon.getFullYear() + '-' + ('0' + (mon.getMonth() + 1)).slice(-2) + '-' + ('0' + mon.getDate()).slice(-2);
  }

  var semesterStartCache = Object.create(null);
  var semesterStartCacheSize = 0;

  function resolveSemesterStartInfo(rawStartDate) {
    if (typeof rawStartDate === 'string' && rawStartDate.length === 10) {
      var hit = semesterStartCache[rawStartDate];
      if (hit) return hit;
      if (isValidDateKey(rawStartDate)) {
        var normalized = normalizeToMonday(rawStartDate);
        var parts = normalized.split('-');
        var startUtcMs = Date.UTC(
          parseInt(parts[0], 10),
          parseInt(parts[1], 10) - 1,
          parseInt(parts[2], 10)
        );
        var entry = { normalized: normalized, startUtcMs: startUtcMs };
        if (semesterStartCacheSize >= 64) {
          semesterStartCache = Object.create(null);
          semesterStartCacheSize = 0;
        }
        semesterStartCache[rawStartDate] = entry;
        semesterStartCacheSize += 1;
        if (normalized !== rawStartDate && !semesterStartCache[normalized]) {
          semesterStartCache[normalized] = entry;
          semesterStartCacheSize += 1;
        }
        return entry;
      }
    }
    var defStr = computeDefaultSemesterStart();
    return resolveSemesterStartInfo(defStr);
  }

  function sanitizeSemester(raw) {
    var rawTotal = raw ? raw.totalWeeks : 20;
    var total = typeof rawTotal === 'number' ? Math.floor(rawTotal) : parseInt(rawTotal, 10);
    if (!(total >= 1 && total <= 30)) total = 20;
    var info = resolveSemesterStartInfo(raw && raw.startDate);
    return {
      startDate: info.normalized,
      totalWeeks: total
    };
  }

  // 食堂默认 8 个菜单选项
  var DEFAULT_CANTEEN_OPTIONS = [
    '黄焖鸡米饭',
    '麻辣烫',
    '兰州拉面',
    '轻食沙拉',
    '铁板烤盘饭',
    '番茄鸡蛋面',
    '隆江猪脚饭',
    '杂粮煎饼果子'
  ];

  // 默认 10 节次时间表
  var DEFAULT_PERIODS = [
    { n: 1, start: '08:00', end: '08:45' },
    { n: 2, start: '08:55', end: '09:40' },
    { n: 3, start: '10:00', end: '10:45' },
    { n: 4, start: '10:55', end: '11:40' },
    { n: 5, start: '14:00', end: '14:45' },
    { n: 6, start: '14:55', end: '15:40' },
    { n: 7, start: '16:00', end: '16:45' },
    { n: 8, start: '16:55', end: '17:40' },
    { n: 9, start: '19:00', end: '19:45' },
    { n: 10, start: '19:55', end: '20:40' }
  ];

  // 8 个温暖像素风预设色
  var PRESET_COLORS = [
    { name: '砖红橙', value: '#e76f51' },
    { name: '暖橘黄', value: '#f4a261' },
    { name: '麦穗金', value: '#d9a441' },
    { name: '草坪绿', value: '#7bb661' },
    { name: '青瓷绿', value: '#2a9d8f' },
    { name: '晴空蓝', value: '#5fa8d3' },
    { name: '暮光紫', value: '#7b6fd0' },
    { name: '樱花粉', value: '#d66b88' }
  ];

  // 8 门示例课程（周一至周五，含上午/下午与单双周示例，无节次冲突）
  var DEMO_COURSES = [
    {
      id: 'c_demo_1',
      name: '高等数学',
      location: '教三 201',
      day: 1,
      startPeriod: 1,
      endPeriod: 2,
      color: '#e76f51',
      credits: '5',
      startWeek: 1,
      endWeek: 18,
      weekType: 'all',
      customStart: '',
      customEnd: '',
      teacher: '陈明远',
      notes: '带习题集'
    },
    {
      id: 'c_demo_2',
      name: '大学英语',
      location: '外语楼 305',
      day: 1,
      startPeriod: 5,
      endPeriod: 6,
      color: '#2a9d8f',
      credits: '3',
      startWeek: 1,
      endWeek: 18,
      weekType: 'all',
      customStart: '',
      customEnd: '',
      teacher: '林晓雯',
      notes: '听力需自备耳机'
    },
    {
      id: 'c_demo_3',
      name: '程序设计',
      location: '实验楼 B402',
      day: 2,
      startPeriod: 3,
      endPeriod: 4,
      color: '#5fa8d3',
      credits: '4',
      startWeek: 1,
      endWeek: 18,
      weekType: 'all',
      customStart: '',
      customEnd: '',
      teacher: '周志强',
      notes: '上机实验课'
    },
    {
      id: 'c_demo_4',
      name: '大学物理',
      location: '教二 108',
      day: 2,
      startPeriod: 7,
      endPeriod: 8,
      color: '#d9a441',
      credits: '3.5',
      startWeek: 1,
      endWeek: 18,
      weekType: 'even',
      customStart: '',
      customEnd: '',
      teacher: '王建国',
      notes: '双周实验与习题讲解'
    },
    {
      id: 'c_demo_5',
      name: '思想政治',
      location: '教一 401',
      day: 3,
      startPeriod: 1,
      endPeriod: 2,
      color: '#f4a261',
      credits: '3',
      startWeek: 1,
      endWeek: 18,
      weekType: 'all',
      customStart: '',
      customEnd: '',
      teacher: '赵芳',
      notes: ''
    },
    {
      id: 'c_demo_6',
      name: '体育',
      location: '南区操场',
      day: 3,
      startPeriod: 5,
      endPeriod: 6,
      color: '#7bb661',
      credits: '1',
      startWeek: 1,
      endWeek: 18,
      weekType: 'odd',
      customStart: '',
      customEnd: '',
      teacher: '刘健',
      notes: '单周集合，请穿运动鞋'
    },
    {
      id: 'c_demo_7',
      name: '线性代数',
      location: '教三 306',
      day: 4,
      startPeriod: 1,
      endPeriod: 2,
      color: '#7b6fd0',
      credits: '3',
      startWeek: 1,
      endWeek: 18,
      weekType: 'all',
      customStart: '',
      customEnd: '',
      teacher: '孙启明',
      notes: ''
    },
    {
      id: 'c_demo_8',
      name: '数据结构',
      location: '信息楼 503',
      day: 5,
      startPeriod: 3,
      endPeriod: 4,
      color: '#d66b88',
      credits: '4',
      startWeek: 1,
      endWeek: 18,
      weekType: 'all',
      customStart: '',
      customEnd: '',
      teacher: '吴思远',
      notes: '周五提交课程作业'
    }
  ];

  var currentState = null;
  var stateVersion = 1;
  var cachedStateRef = null;
  var cachedStateRefVersion = 0;
  var cachedNextHwAlertVersion = 0;
  var cachedNextHwAlertMs = Infinity;
  var batchDepth = 0;
  var batchDirty = false;
  var batchImmediate = false;
  var DAY_MS = 86400000;

  function bumpStateVersion() {
    stateVersion += 1;
    cachedStateRef = null;
    cachedStateRefVersion = 0;
    cachedNextHwAlertVersion = 0;
  }

  function getStateVersion() {
    ensureLoaded();
    return stateVersion;
  }

  function clonePeriods(periods) {
    return periods.map(function (p) {
      return { n: p.n, start: p.start, end: p.end };
    });
  }

  // 标准高校年级学期目录（支持本科大一至大五、研究生研一至研三）
  var TERM_CATALOG = [
    { key: 'u1_1', label: '大一上', order: 1, half: 1, group: 'undergrad' },
    { key: 'u1_2', label: '大一下', order: 2, half: 2, group: 'undergrad' },
    { key: 'u2_1', label: '大二上', order: 3, half: 1, group: 'undergrad' },
    { key: 'u2_2', label: '大二下', order: 4, half: 2, group: 'undergrad' },
    { key: 'u3_1', label: '大三上', order: 5, half: 1, group: 'undergrad' },
    { key: 'u3_2', label: '大三下', order: 6, half: 2, group: 'undergrad' },
    { key: 'u4_1', label: '大四上', order: 7, half: 1, group: 'undergrad' },
    { key: 'u4_2', label: '大四下', order: 8, half: 2, group: 'undergrad' },
    { key: 'u5_1', label: '大五上', order: 9, half: 1, group: 'more' },
    { key: 'u5_2', label: '大五下', order: 10, half: 2, group: 'more' },
    { key: 'g1_1', label: '研一上', order: 11, half: 1, group: 'more' },
    { key: 'g1_2', label: '研一下', order: 12, half: 2, group: 'more' },
    { key: 'g2_1', label: '研二上', order: 13, half: 1, group: 'more' },
    { key: 'g2_2', label: '研二下', order: 14, half: 2, group: 'more' },
    { key: 'g3_1', label: '研三上', order: 15, half: 1, group: 'more' },
    { key: 'g3_2', label: '研三下', order: 16, half: 2, group: 'more' }
  ];

  function getTermCatalog() {
    return TERM_CATALOG.map(function (item) {
      return { key: item.key, label: item.label, order: item.order, half: item.half, group: item.group };
    });
  }

  function getTermCatalogItem(key) {
    if (!key) return null;
    for (var i = 0; i < TERM_CATALOG.length; i++) {
      if (TERM_CATALOG[i].key === key) return TERM_CATALOG[i];
    }
    return null;
  }

  function findTermKeyByLabel(label) {
    var clean = String(label || '').trim();
    if (!clean) return '';
    for (var i = 0; i < TERM_CATALOG.length; i++) {
      if (TERM_CATALOG[i].label === clean) return TERM_CATALOG[i].key;
    }
    return '';
  }

  function getTermOrder(termKey) {
    var item = getTermCatalogItem(termKey);
    return item ? item.order : 99;
  }

  function generateTermId(termKey) {
    if (termKey) return 'term_' + termKey;
    return 'term_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function formatDateYMD(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function computeHalfYearIndex(startDateStr, fallbackHalf) {
    var d = parseYMD(normalizeToMonday(startDateStr));
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var half;
    var fallYear;
    if (m >= 8) {
      half = 1;
      fallYear = y;
    } else if (m === 1) {
      half = 1;
      fallYear = y - 1;
    } else {
      half = 2;
      fallYear = y - 1;
    }
    if (fallbackHalf === 1 && m === 7) {
      half = 1;
      fallYear = y;
    }
    return fallYear * 2 + (half === 2 ? 1 : 0);
  }

  function startDateFromHalfYearIndex(hy) {
    var fallYear = Math.floor(hy / 2);
    var half = ((hy % 2) + 2) % 2 === 1 ? 2 : 1;
    var anchor = half === 1
      ? new Date(fallYear, 8, 1)
      : new Date(fallYear + 1, 2, 1);
    return normalizeToMonday(formatDateYMD(anchor));
  }

  // 智能推算目标年级学期的开学第一周周一（优先导入文件自带学年学期，其次参照已有学期推算，最后按当前日期推算）
  function suggestTermStartDate(targetTermKey, academicHint, refDate) {
    var targetItem = getTermCatalogItem(targetTermKey);
    var targetHalf = targetItem ? targetItem.half : 0;
    var hint = academicHint || null;

    if (hint && hint.academicYearStart >= 2000 && hint.academicYearStart <= 2100 && (hint.half === 1 || hint.half === 2)) {
      if (!targetHalf || targetHalf === hint.half) {
        return startDateFromHalfYearIndex(hint.academicYearStart * 2 + (hint.half === 2 ? 1 : 0));
      }
    }

    var state = currentState;
    if (targetItem && state && Array.isArray(state.terms)) {
      var refTerm = null;
      for (var i = 0; i < state.terms.length; i++) {
        var t = state.terms[i];
        if (t && t.id === state.activeTermId && getTermCatalogItem(t.termKey)) {
          refTerm = t;
          break;
        }
      }
      if (!refTerm) {
        for (var j = 0; j < state.terms.length; j++) {
          if (state.terms[j] && getTermCatalogItem(state.terms[j].termKey)) {
            refTerm = state.terms[j];
            break;
          }
        }
      }
      if (refTerm) {
        var refItem = getTermCatalogItem(refTerm.termKey);
        var refHy = computeHalfYearIndex(refTerm.semester && refTerm.semester.startDate, refItem.half);
        return startDateFromHalfYearIndex(refHy + (targetItem.order - refItem.order));
      }
    }

    var now = refDate && typeof refDate.getTime === 'function' ? refDate : new Date();
    var y = now.getFullYear();
    var m = now.getMonth() + 1;
    if (targetHalf === 1) {
      var fallY = m === 1 ? y - 1 : y;
      return startDateFromHalfYearIndex(fallY * 2);
    }
    if (targetHalf === 2) {
      var springFallY = m >= 8 ? y : y - 1;
      return startDateFromHalfYearIndex(springFallY * 2 + 1);
    }
    return computeDefaultSemesterStart(now);
  }

  // 当旧版未命名课表需要自动补齐对应年级名称时，依据新导入的学期推算相邻学期（如导入「大二下」→ 原有课表建议为「大二上」）
  function suggestCompanionTermKey(importedTermKey) {
    var item = getTermCatalogItem(importedTermKey);
    if (!item) return 'u1_1';
    var targetOrder = item.order > 1 ? item.order - 1 : item.order + 1;
    for (var i = 0; i < TERM_CATALOG.length; i++) {
      if (TERM_CATALOG[i].order === targetOrder) return TERM_CATALOG[i].key;
    }
    return 'u1_1';
  }

  function sanitizeTermLabel(rawLabel, termKey) {
    var item = getTermCatalogItem(termKey);
    if (item) return item.label;
    var clean = typeof rawLabel === 'string' ? rawLabel.trim().slice(0, 12) : '';
    return clean || '当前学期';
  }

  function createTermRecord(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var key = getTermCatalogItem(r.termKey) ? r.termKey : findTermKeyByLabel(r.label);
    var label = sanitizeTermLabel(r.label, key);
    var periods = sanitizePeriods(r.periods);
    var sem = sanitizeSemester(r.semester);
    var courses = [];
    if (Array.isArray(r.courses)) {
      for (var i = 0; i < r.courses.length; i++) {
        var clean = sanitizeCourse(r.courses[i], periods.length);
        if (clean) courses.push(clean);
      }
    }
    var id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : generateTermId(key);
    return {
      id: id,
      termKey: key,
      label: label,
      semester: sem,
      periods: periods,
      courses: courses,
      checkins: sanitizeDateCourseMap(r.checkins),
      makeupCheckins: sanitizeDateCourseMap(r.makeupCheckins),
      homeworks: sanitizeHomeworks(r.homeworks),
      courseNotes: sanitizeCourseNotes(r.courseNotes)
    };
  }

  function countUniqueCourseNames(courses) {
    var uniqueNames = Object.create(null);
    var uniqueCount = 0;
    var list = Array.isArray(courses) ? courses : [];
    for (var i = 0; i < list.length; i++) {
      var nm = list[i] && list[i].name ? list[i].name.trim() : '';
      if (nm && !uniqueNames[nm]) {
        uniqueNames[nm] = true;
        uniqueCount += 1;
      }
    }
    return uniqueCount;
  }

  function buildTermMeta(t) {
    if (!t) return null;
    var courses = Array.isArray(t.courses) ? t.courses : [];
    var sem = t.semester || sanitizeSemester(null);
    return {
      id: t.id,
      termKey: t.termKey || '',
      label: t.label || '当前学期',
      semester: { startDate: sem.startDate, totalWeeks: sem.totalWeeks },
      courseCount: countUniqueCourseNames(courses),
      slotCount: courses.length
    };
  }

  function buildTermRefView(t) {
    var courses = Array.isArray(t.courses) ? t.courses : [];
    return {
      id: t.id,
      termKey: t.termKey || '',
      label: t.label || '当前学期',
      semester: t.semester,
      periods: t.periods,
      courses: courses,
      checkins: t.checkins,
      makeupCheckins: t.makeupCheckins,
      homeworks: Array.isArray(t.homeworks) ? t.homeworks : [],
      courseNotes: Array.isArray(t.courseNotes) ? t.courseNotes : [],
      courseCount: countUniqueCourseNames(courses),
      slotCount: courses.length
    };
  }

  function cloneTermRecord(t) {
    var courses = Array.isArray(t.courses) ? t.courses : [];
    return {
      id: t.id,
      termKey: t.termKey || '',
      label: t.label || '当前学期',
      semester: { startDate: t.semester.startDate, totalWeeks: t.semester.totalWeeks },
      periods: clonePeriods(t.periods),
      courses: courses.map(cloneCourse),
      checkins: cloneDateCourseMap(t.checkins),
      makeupCheckins: cloneDateCourseMap(t.makeupCheckins),
      homeworks: (Array.isArray(t.homeworks) ? t.homeworks : []).map(cloneHomework),
      courseNotes: (Array.isArray(t.courseNotes) ? t.courseNotes : []).map(cloneCourseNote),
      courseCount: countUniqueCourseNames(courses),
      slotCount: courses.length
    };
  }

  function compareTerms(a, b) {
    var da = (a.semester && a.semester.startDate) || '9999-99-99';
    var db = (b.semester && b.semester.startDate) || '9999-99-99';
    if (da !== db) return da < db ? -1 : 1;
    var oa = getTermOrder(a.termKey);
    var ob = getTermOrder(b.termKey);
    if (oa !== ob) return oa - ob;
    return String(a.id).localeCompare(String(b.id));
  }

  function sortTermsInPlace(terms) {
    if (!Array.isArray(terms) || terms.length <= 1) return;
    var sorted = true;
    for (var i = 1; i < terms.length; i++) {
      if (compareTerms(terms[i - 1], terms[i]) > 0) {
        sorted = false;
        break;
      }
    }
    if (!sorted) {
      terms.sort(compareTerms);
    }
  }

  function findTermById(terms, id) {
    if (!Array.isArray(terms)) return null;
    for (var i = 0; i < terms.length; i++) {
      if (terms[i] && terms[i].id === id) return terms[i];
    }
    return null;
  }

  function findTermByKey(terms, termKey) {
    if (!Array.isArray(terms) || !termKey) return null;
    for (var i = 0; i < terms.length; i++) {
      if (terms[i] && terms[i].termKey === termKey) return terms[i];
    }
    return null;
  }

  function syncActiveTermFromTopLevel(state) {
    if (!state) return;
    if (!Array.isArray(state.terms) || state.terms.length === 0) {
      var bootTerm = createTermRecord({
        id: state.activeTermId || 'term_default',
        termKey: '',
        label: '当前学期',
        semester: state.semester,
        periods: state.periods,
        courses: state.courses,
        checkins: state.checkins,
        makeupCheckins: state.makeupCheckins,
        homeworks: state.homeworks,
        courseNotes: state.courseNotes
      });
      state.terms = [bootTerm];
      state.activeTermId = bootTerm.id;
      return;
    }
    var active = findTermById(state.terms, state.activeTermId) || state.terms[0];
    state.activeTermId = active.id;
    var nextSem = sanitizeSemester(state.semester);
    state.semester = { startDate: nextSem.startDate, totalWeeks: nextSem.totalWeeks };
    active.semester = { startDate: nextSem.startDate, totalWeeks: nextSem.totalWeeks };
    if (!Array.isArray(state.periods) || state.periods.length === 0) {
      state.periods = sanitizePeriods(state.periods);
    }
    active.periods = state.periods;
    active.courses = Array.isArray(state.courses) ? state.courses : [];
    active.checkins = state.checkins && typeof state.checkins === 'object' ? state.checkins : {};
    active.makeupCheckins = state.makeupCheckins && typeof state.makeupCheckins === 'object' ? state.makeupCheckins : {};
    active.homeworks = Array.isArray(state.homeworks) ? state.homeworks : [];
    active.courseNotes = Array.isArray(state.courseNotes) ? state.courseNotes : [];
    sortTermsInPlace(state.terms);
  }

  function applyActiveTermToTopLevel(state) {
    if (!state || !Array.isArray(state.terms) || state.terms.length === 0) return;
    var active = findTermById(state.terms, state.activeTermId) || state.terms[0];
    state.activeTermId = active.id;
    var cleanSem = sanitizeSemester(active.semester);
    active.semester = { startDate: cleanSem.startDate, totalWeeks: cleanSem.totalWeeks };
    state.semester = { startDate: cleanSem.startDate, totalWeeks: cleanSem.totalWeeks };
    if (!Array.isArray(active.periods) || active.periods.length === 0) {
      active.periods = sanitizePeriods(active.periods);
    }
    state.periods = active.periods;
    state.courses = Array.isArray(active.courses) ? active.courses : [];
    state.checkins = active.checkins && typeof active.checkins === 'object' ? active.checkins : {};
    state.makeupCheckins = active.makeupCheckins && typeof active.makeupCheckins === 'object' ? active.makeupCheckins : {};
    state.homeworks = Array.isArray(active.homeworks) ? active.homeworks : [];
    state.courseNotes = Array.isArray(active.courseNotes) ? active.courseNotes : [];
  }

  function createEmptyState() {
    var defaultSem = sanitizeSemester(null);
    var defaultPeriods = clonePeriods(DEFAULT_PERIODS);
    var initTerm = {
      id: 'term_default',
      termKey: '',
      label: '当前学期',
      semester: { startDate: defaultSem.startDate, totalWeeks: defaultSem.totalWeeks },
      periods: clonePeriods(defaultPeriods),
      courses: [],
      checkins: {},
      makeupCheckins: {},
      homeworks: [],
      courseNotes: []
    };
    return {
      schemaVersion: SCHEMA_VERSION,
      periods: defaultPeriods,
      periodsAutoSynced: true,
      semester: defaultSem,
      courses: [],
      checkins: {},
      makeupCheckins: {},
      homeworks: [],
      courseNotes: [],
      remarks: [],
      activeTermId: initTerm.id,
      lastAutoTermId: '',
      terms: [initTerm],
      coins: 0,
      decorations: [],
      studySessions: [],
      activeStudy: null,
      campusRuns: [],
      canteenOptions: DEFAULT_CANTEEN_OPTIONS.slice(),
      canteenSpins: 0,
      lastSummaryDate: '',
      nickname: '',
      onboardingSeen: true
    };
  }

  // 检测浏览器 localStorage 是否可正常读写（隐私模式下降级为内存存储）
  function probeStorage() {
    try {
      var probeKey = '__ttown_probe__';
      window.localStorage.setItem(probeKey, '1');
      window.localStorage.removeItem(probeKey);
      storageAvailable = true;
      storageErrorNotified = false;
      return true;
    } catch (err) {
      storageAvailable = false;
      return false;
    }
  }

  function sanitizeNickname(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().slice(0, 8);
  }

  function generateDecoId() {
    return 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function sanitizeDecorations(rawList) {
    if (!Array.isArray(rawList)) return [];
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var d = rawList[i];
      if (!d || typeof d !== 'object') continue;
      var type = typeof d.type === 'string' ? d.type.trim() : '';
      var x = Number(d.x);
      var y = Number(d.y);
      if (!type || isNaN(x) || isNaN(y)) continue;
      out.push({
        id: typeof d.id === 'string' && d.id.trim() ? d.id.trim() : generateDecoId(),
        type: type,
        x: Math.round(Math.max(12, Math.min(308, x))),
        y: Math.round(Math.max(50, Math.min(228, y)))
      });
    }
    return out;
  }

  function sanitizeStudySessions(rawList) {
    if (!Array.isArray(rawList)) return [];
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var s = rawList[i];
      if (!s || typeof s !== 'object') continue;
      var date = isValidDateKey(s.date) ? s.date : '';
      var minutes = parseInt(s.minutes, 10);
      if (!date || !(minutes > 0)) continue;
      var rec = { date: date, minutes: Math.min(99999, minutes) };
      if (typeof s.coins === 'number' && !isNaN(s.coins) && s.coins >= 0) {
        rec.coins = Math.min(MAX_COINS, Math.floor(s.coins));
      }
      out.push(rec);
    }
    return out;
  }

  var MAX_STUDY_SESSION_MS = 24 * 60 * 60 * 1000;
  var MIN_VALID_EPOCH_MS = 1577836800000; // 2020-01-01T00:00:00Z
  var MAX_VALID_EPOCH_MS = 4102444800000; // 2100-01-01T00:00:00Z

  function generateHomeworkId() {
    return 'hw_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function generateCourseNoteId() {
    return 'cn_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function generateRemarkId() {
    return 'rm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function sanitizeStars(val) {
    var n = parseInt(val, 10);
    if (isNaN(n)) return 0;
    return Math.max(0, Math.min(6, n));
  }

  function sanitizeEpochMs(val, fallback) {
    var n = Number(val);
    if (!isFinite(n) || n < MIN_VALID_EPOCH_MS || n > MAX_VALID_EPOCH_MS) {
      return fallback !== undefined ? fallback : 0;
    }
    return Math.floor(n);
  }

  function sanitizeReminderList(rawList) {
    if (!Array.isArray(rawList)) return [];
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var ts = sanitizeEpochMs(rawList[i], 0);
      if (!ts) continue;
      // 同一分钟去重，避免重复添加相同提醒
      var minuteKey = String(Math.floor(ts / 60000));
      if (seen[minuteKey]) continue;
      seen[minuteKey] = true;
      out.push(ts);
    }
    out.sort(function (a, b) { return a - b; });
    return out.slice(0, 30);
  }

  function sanitizeCourseColor(raw) {
    return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : PRESET_COLORS[0].value;
  }

  function sanitizeHomework(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var content = typeof raw.content === 'string' ? raw.content.trim().slice(0, 300) : '';
    if (!content) return null;
    var dueAt = sanitizeEpochMs(raw.dueAt, 0);
    if (!dueAt) return null;
    var createdAt = sanitizeEpochMs(raw.createdAt, 0) || Date.now();
    var completed = Boolean(raw.completed);
    var completedAt = completed ? (sanitizeEpochMs(raw.completedAt, 0) || createdAt) : 0;
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateHomeworkId(),
      courseName: typeof raw.courseName === 'string' ? raw.courseName.trim().slice(0, 40) : '',
      courseColor: sanitizeCourseColor(raw.courseColor),
      content: content,
      dueAt: dueAt,
      stars: sanitizeStars(raw.stars),
      completed: completed,
      completedAt: completedAt,
      notified24h: Boolean(raw.notified24h),
      notifiedOverdue: Boolean(raw.notifiedOverdue),
      createdAt: createdAt
    };
  }

  function sanitizeHomeworks(rawList) {
    if (!Array.isArray(rawList)) return [];
    var out = [];
    var seen = Object.create(null);
    for (var i = 0; i < rawList.length; i++) {
      var clean = sanitizeHomework(rawList[i]);
      if (!clean || seen[clean.id]) continue;
      seen[clean.id] = true;
      out.push(clean);
    }
    return out;
  }

  function cloneHomework(hw) {
    return {
      id: hw.id,
      courseName: hw.courseName || '',
      courseColor: hw.courseColor || PRESET_COLORS[0].value,
      content: hw.content,
      dueAt: hw.dueAt,
      stars: hw.stars || 0,
      completed: Boolean(hw.completed),
      completedAt: hw.completedAt || 0,
      notified24h: Boolean(hw.notified24h),
      notifiedOverdue: Boolean(hw.notifiedOverdue),
      createdAt: hw.createdAt || 0
    };
  }

  function sanitizeCourseNote(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var content = typeof raw.content === 'string' ? raw.content.trim().slice(0, 300) : '';
    if (!content) return null;
    var reminders = sanitizeReminderList(raw.reminders);
    var remindEnabled = Boolean(raw.remindEnabled) && reminders.length > 0;
    var createdAt = sanitizeEpochMs(raw.createdAt, 0) || Date.now();
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateCourseNoteId(),
      courseName: typeof raw.courseName === 'string' ? raw.courseName.trim().slice(0, 40) : '',
      courseColor: sanitizeCourseColor(raw.courseColor),
      content: content,
      remindEnabled: remindEnabled,
      reminders: remindEnabled ? reminders : [],
      stars: sanitizeStars(raw.stars),
      pinToToday: Boolean(raw.pinToToday),
      createdAt: createdAt
    };
  }

  function sanitizeCourseNotes(rawList) {
    if (!Array.isArray(rawList)) return [];
    var out = [];
    var seen = Object.create(null);
    for (var i = 0; i < rawList.length; i++) {
      var clean = sanitizeCourseNote(rawList[i]);
      if (!clean || seen[clean.id]) continue;
      seen[clean.id] = true;
      out.push(clean);
    }
    return out;
  }

  function cloneCourseNote(cn) {
    return {
      id: cn.id,
      courseName: cn.courseName || '',
      courseColor: cn.courseColor || PRESET_COLORS[0].value,
      content: cn.content,
      remindEnabled: Boolean(cn.remindEnabled),
      reminders: Array.isArray(cn.reminders) ? cn.reminders.slice() : [],
      stars: cn.stars || 0,
      pinToToday: Boolean(cn.pinToToday),
      createdAt: cn.createdAt || 0
    };
  }

  function sanitizeRemark(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var content = typeof raw.content === 'string' ? raw.content.trim().slice(0, 300) : '';
    if (!content) return null;
    var reminders = sanitizeReminderList(raw.reminders);
    var remindEnabled = Boolean(raw.remindEnabled) && reminders.length > 0;
    var createdAt = sanitizeEpochMs(raw.createdAt, 0) || Date.now();
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateRemarkId(),
      content: content,
      remindEnabled: remindEnabled,
      reminders: remindEnabled ? reminders : [],
      stars: sanitizeStars(raw.stars),
      pinToToday: Boolean(raw.pinToToday),
      createdAt: createdAt
    };
  }

  function sanitizeRemarks(rawList) {
    if (!Array.isArray(rawList)) return [];
    var out = [];
    var seen = Object.create(null);
    for (var i = 0; i < rawList.length; i++) {
      var clean = sanitizeRemark(rawList[i]);
      if (!clean || seen[clean.id]) continue;
      seen[clean.id] = true;
      out.push(clean);
    }
    return out;
  }

  function cloneRemark(rm) {
    return {
      id: rm.id,
      content: rm.content,
      remindEnabled: Boolean(rm.remindEnabled),
      reminders: Array.isArray(rm.reminders) ? rm.reminders.slice() : [],
      stars: rm.stars || 0,
      pinToToday: Boolean(rm.pinToToday),
      createdAt: rm.createdAt || 0
    };
  }

  function sanitizeActiveStudy(raw) {
    if (!raw || typeof raw !== 'object') return null;
    // 正计时结构：严格校验有限数值时间戳与合理历史区间，拒绝 null/"" 转 0 造成的异常时长
    if (typeof raw.startedAt !== 'number' || !isFinite(raw.startedAt)) return null;
    if (typeof raw.phaseStartedAt !== 'number' || !isFinite(raw.phaseStartedAt)) return null;
    var nowMs = Date.now();
    var maxAllowed = nowMs + 86400000;
    if (raw.startedAt < MIN_VALID_EPOCH_MS || raw.startedAt > maxAllowed) return null;
    if (raw.phaseStartedAt < raw.startedAt || raw.phaseStartedAt > maxAllowed) return null;
    var state = raw.state === 'break' ? 'break' : 'focus';
    var rawFocus = typeof raw.accumulatedFocusMs === 'number' && isFinite(raw.accumulatedFocusMs) ? raw.accumulatedFocusMs : 0;
    var rawBreak = typeof raw.accumulatedBreakMs === 'number' && isFinite(raw.accumulatedBreakMs) ? raw.accumulatedBreakMs : 0;
    var accFocus = Math.min(MAX_STUDY_SESSION_MS, Math.max(0, rawFocus));
    var accBreak = Math.min(MAX_STUDY_SESSION_MS, Math.max(0, rawBreak));
    return {
      state: state,
      startedAt: raw.startedAt,
      phaseStartedAt: raw.phaseStartedAt,
      accumulatedFocusMs: accFocus,
      accumulatedBreakMs: accBreak
    };
  }

  function generateRunId() {
    return 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function sanitizeCampusRuns(rawList) {
    if (!Array.isArray(rawList)) return [];
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var r = rawList[i];
      if (!r || typeof r !== 'object') continue;
      var date = isValidDateKey(r.date) ? r.date : '';
      var km = Math.round(Number(r.km) * 100) / 100;
      if (!date || isNaN(km) || km <= 0 || km > 200) continue;
      out.push({
        id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : generateRunId(),
        date: date,
        km: km
      });
    }
    return out;
  }

  function sanitizeCanteenOptions(rawList) {
    if (!Array.isArray(rawList)) return DEFAULT_CANTEEN_OPTIONS.slice();
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      if (typeof rawList[i] !== 'string') continue;
      var item = rawList[i].trim().slice(0, 20);
      if (item && out.indexOf(item) === -1) out.push(item);
    }
    return out.length >= 2 ? out : DEFAULT_CANTEEN_OPTIONS.slice();
  }

  function generateCourseId() {
    return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function isValidHHMM(str) {
    return typeof str === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(str.trim());
  }

  // 校验并清洗单条课程记录（支持学分、周数单双周、自定义时间、老师与备注）
  function sanitizeCourse(item, maxPeriod) {
    if (!item || typeof item !== 'object') return null;
    var name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) return null;

    var day = parseInt(item.day, 10);
    if (!(day >= 1 && day <= 7)) return null;

    var startPeriod = parseInt(item.startPeriod, 10);
    var endPeriod = parseInt(item.endPeriod, 10);
    if (!(startPeriod >= 1 && startPeriod <= maxPeriod)) return null;
    if (!(endPeriod >= startPeriod && endPeriod <= maxPeriod)) {
      endPeriod = startPeriod;
    }

    var location = typeof item.location === 'string' ? item.location.trim() : '';
    var color = typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color)
      ? item.color
      : PRESET_COLORS[0].value;
    var id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : generateCourseId();

    var startWeek = parseInt(item.startWeek, 10);
    if (!(startWeek >= 1 && startWeek <= 30)) startWeek = 1;
    var endWeek = parseInt(item.endWeek, 10);
    if (!(endWeek >= startWeek && endWeek <= 30)) endWeek = Math.max(startWeek, 20);
    var weekType = item.weekType === 'odd' || item.weekType === 'even' ? item.weekType : 'all';
    if (startWeek === endWeek &&
      ((weekType === 'odd' && startWeek % 2 === 0) ||
       (weekType === 'even' && startWeek % 2 === 1))) {
      return null;
    }

    var customStart = isValidHHMM(item.customStart) ? item.customStart.trim() : '';
    var customEnd = isValidHHMM(item.customEnd) ? item.customEnd.trim() : '';
    if (!customStart || !customEnd || customEnd <= customStart) {
      customStart = '';
      customEnd = '';
    }

    var credits = item.credits !== undefined && item.credits !== null
      ? String(item.credits).trim().slice(0, 8)
      : '';
    var teacher = typeof item.teacher === 'string' ? item.teacher.trim().slice(0, 24) : '';
    var notes = typeof item.notes === 'string' ? item.notes.trim().slice(0, 80) : '';
    var createdAt = typeof item.createdAt === 'number' && isFinite(item.createdAt) && item.createdAt > 0
      ? Math.floor(item.createdAt)
      : 0;
    var scheduleUpdatedAt = typeof item.scheduleUpdatedAt === 'number' && isFinite(item.scheduleUpdatedAt) && item.scheduleUpdatedAt > 0
      ? Math.floor(item.scheduleUpdatedAt)
      : 0;

    return {
      id: id,
      name: name.slice(0, 40),
      location: location.slice(0, 40),
      day: day,
      startPeriod: startPeriod,
      endPeriod: endPeriod,
      color: color,
      credits: credits,
      startWeek: startWeek,
      endWeek: endWeek,
      weekType: weekType,
      customStart: customStart,
      customEnd: customEnd,
      teacher: teacher,
      notes: notes,
      createdAt: createdAt,
      scheduleUpdatedAt: scheduleUpdatedAt
    };
  }

  function timeToMinutes(hhmm) {
    if (!isValidHHMM(hhmm)) return null;
    var parts = hhmm.trim().split(':');
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
  }

  function minutesToTime(totalMin) {
    var clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
    var h = Math.floor(clamped / 60);
    var m = clamped % 60;
    return (h < 10 ? '0' + h : String(h)) + ':' + (m < 10 ? '0' + m : String(m));
  }

  function periodsEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (!a[i] || !b[i] || a[i].start !== b[i].start || a[i].end !== b[i].end) return false;
    }
    return true;
  }

  // 校验并清洗节次数组（严格验证 HH:MM 且结束时间晚于开始时间，缺失节次按默认补齐）
  function sanitizePeriods(list) {
    if (!Array.isArray(list) || list.length === 0) {
      return clonePeriods(DEFAULT_PERIODS);
    }
    var targetLen = Math.max(DEFAULT_PERIODS.length, Math.min(12, list.length));
    var out = [];
    for (var i = 0; i < targetLen; i++) {
      var defP = DEFAULT_PERIODS[i] || { n: i + 1, start: '21:00', end: '21:45' };
      var raw = list[i];
      if (raw && isValidHHMM(raw.start) && isValidHHMM(raw.end) && raw.end.trim() > raw.start.trim()) {
        out.push({ n: i + 1, start: raw.start.trim(), end: raw.end.trim() });
      } else {
        out.push({ n: i + 1, start: defP.start, end: defP.end });
      }
    }
    return out;
  }

  // 将连续多节次的起止时间（如 5-6节 15:00-16:40）拆分为每节课的起止时间
  function splitClockSpanToPeriods(sp, ep, startHHMM, endHHMM, basePeriods) {
    var sMin = timeToMinutes(startHHMM);
    var eMin = timeToMinutes(endHHMM);
    if (sMin === null || eMin === null || eMin <= sMin) return null;
    var count = ep - sp + 1;
    if (count < 1) return null;
    if (count === 1) {
      return [{ n: sp, start: minutesToTime(sMin), end: minutesToTime(eMin) }];
    }

    var totalDur = eMin - sMin;
    var base = Array.isArray(basePeriods) && basePeriods.length >= ep ? basePeriods : DEFAULT_PERIODS;

    // 1. 优先检查总时长是否与基准作息表完全一致：若是则整段平移，保留大课间（如第2-3节间隔20分钟）
    var baseS = base[sp - 1] ? timeToMinutes(base[sp - 1].start) : null;
    var baseE = base[ep - 1] ? timeToMinutes(base[ep - 1].end) : null;
    if (baseS !== null && baseE !== null && baseE - baseS === totalDur) {
      var delta = sMin - baseS;
      var shifted = [];
      var shiftValid = true;
      for (var k = sp; k <= ep; k++) {
        var bs = timeToMinutes(base[k - 1].start);
        var be = timeToMinutes(base[k - 1].end);
        if (bs === null || be === null || bs + delta < 0 || be + delta > 23 * 60 + 59) {
          shiftValid = false;
          break;
        }
        shifted.push({ n: k, start: minutesToTime(bs + delta), end: minutesToTime(be + delta) });
      }
      if (shiftValid) return shifted;
    }

    // 2. 尝试高校标准单节时长（45 / 50 / 40 分钟）+ 均匀课间（优先 5–15 分钟，其次 0–25 分钟）
    var standardDurs = [45, 50, 40];
    var breakBounds = [
      { min: 5, max: 15 },
      { min: 0, max: 25 }
    ];
    for (var bIdx = 0; bIdx < breakBounds.length; bIdx++) {
      var bMin = breakBounds[bIdx].min;
      var bMax = breakBounds[bIdx].max;
      for (var dIdx = 0; dIdx < standardDurs.length; dIdx++) {
        var dur = standardDurs[dIdx];
        var rem = totalDur - count * dur;
        if (rem >= 0 && rem % (count - 1) === 0) {
          var brk = rem / (count - 1);
          if (brk >= bMin && brk <= bMax) {
            var res = [];
            for (var p = 0; p < count; p++) {
              var ps = sMin + p * (dur + brk);
              res.push({ n: sp + p, start: minutesToTime(ps), end: minutesToTime(ps + dur) });
            }
            return res;
          }
        }
      }
    }

    // 3. 兜底：等分各节，保持首节起点与末节终点精确一致
    var gap = totalDur >= count * 35 ? 10 : (totalDur >= count * 25 ? 5 : 0);
    var classPool = totalDur - gap * (count - 1);
    if (classPool < count) {
      gap = 0;
      classPool = totalDur;
    }
    var baseLen = Math.floor(classPool / count);
    var extra = classPool - baseLen * count;
    var cursor = sMin;
    var fallbackRes = [];
    for (var f = 0; f < count; f++) {
      var len = baseLen + (f < extra ? 1 : 0);
      var segStart = cursor;
      var segEnd = f === count - 1 ? eMin : Math.min(eMin, segStart + len);
      if (segEnd <= segStart) return null;
      fallbackRes.push({ n: sp + f, start: minutesToTime(segStart), end: minutesToTime(segEnd) });
      cursor = segEnd + gap;
    }
    return fallbackRes;
  }

  function enforceMonotonicPeriods(periods, lockedFlags) {
    var out = clonePeriods(periods);
    var len = out.length;

    // 向后顺延未锁定的重叠节次（例如第5-6节改为15:00-16:40时，若第7节未提供则顺延避免16:00早于16:40）
    for (var i = 1; i < len; i++) {
      var prevEnd = timeToMinutes(out[i - 1].end);
      var curStart = timeToMinutes(out[i].start);
      var curEnd = timeToMinutes(out[i].end);
      if (prevEnd === null || curStart === null || curEnd === null || curEnd <= curStart) {
        return { ok: false, periods: out };
      }
      if (curStart < prevEnd) {
        if (lockedFlags && lockedFlags[i]) {
          // 尝试向前微调前一个未锁定节次
          if (!lockedFlags[i - 1]) {
            var prevDur = prevEnd - timeToMinutes(out[i - 1].start);
            var newPrevEnd = Math.max(prevDur, curStart - 10);
            var newPrevStart = Math.max(0, newPrevEnd - prevDur);
            if (newPrevEnd > newPrevStart) {
              out[i - 1].start = minutesToTime(newPrevStart);
              out[i - 1].end = minutesToTime(newPrevEnd);
              continue;
            }
          }
          return { ok: false, periods: out };
        }
        var dur = curEnd - curStart;
        var nextStart = prevEnd + 10;
        var nextEnd = nextStart + dur;
        if (nextEnd > 23 * 60 + 59) {
          nextStart = prevEnd;
          nextEnd = Math.min(23 * 60 + 59, nextStart + dur);
        }
        if (nextEnd <= nextStart) return { ok: false, periods: out };
        out[i].start = minutesToTime(nextStart);
        out[i].end = minutesToTime(nextEnd);
      }
    }

    // 最终全量顺序校验
    for (var j = 0; j < len; j++) {
      var s = timeToMinutes(out[j].start);
      var e = timeToMinutes(out[j].end);
      if (s === null || e === null || e <= s) return { ok: false, periods: out };
      if (j > 0 && s < timeToMinutes(out[j - 1].end)) return { ok: false, periods: out };
    }
    return { ok: true, periods: out };
  }

  // 根据提取到的逐节时钟映射表（{ 1: {start,end}, 5: {start,end}, ... }）合并生成完整作息表
  function buildPeriodsFromClockMap(clockMap, basePeriods) {
    if (!clockMap || typeof clockMap !== 'object') return null;
    var base = sanitizePeriods(basePeriods || (currentState ? currentState.periods : DEFAULT_PERIODS));
    var next = clonePeriods(base);
    var locked = [];
    var changedNums = [];

    for (var i = 0; i < next.length; i++) {
      var n = next[i].n;
      var entry = clockMap[n];
      if (entry && isValidHHMM(entry.start) && isValidHHMM(entry.end) && entry.end.trim() > entry.start.trim()) {
        next[i].start = entry.start.trim();
        next[i].end = entry.end.trim();
        locked[i] = true;
      } else {
        locked[i] = false;
      }
    }

    var mono = enforceMonotonicPeriods(next, locked);
    if (!mono.ok) return null;

    for (var k = 0; k < mono.periods.length; k++) {
      if (mono.periods[k].start !== base[k].start || mono.periods[k].end !== base[k].end) {
        changedNums.push(mono.periods[k].n);
      }
    }
    if (changedNums.length === 0) return null;

    return {
      periods: mono.periods,
      changedCount: changedNums.length,
      changedNums: changedNums
    };
  }

  // 从课程列表的一致自定义起止时间中反推节次作息表（用于不含左侧时间列的表格/文本导入及旧版存量自动升级）
  function derivePeriodsFromCourses(courses, basePeriods, options) {
    if (!Array.isArray(courses) || courses.length === 0) return null;
    var opts = options || {};
    var minCourses = typeof opts.minCourses === 'number' ? opts.minCourses : 1;
    var base = sanitizePeriods(basePeriods || (currentState ? currentState.periods : DEFAULT_PERIODS));
    var maxP = base.length;

    var defaultUsed = Object.create(null);
    var votes = Object.create(null);
    var customCourseCount = 0;

    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (!c) continue;
      var sp = parseInt(c.startPeriod, 10);
      var ep = parseInt(c.endPeriod, 10);
      if (!(sp >= 1 && sp <= maxP) || !(ep >= sp && ep <= maxP)) continue;

      var hasCustom = isValidHHMM(c.customStart) && isValidHHMM(c.customEnd) && c.customEnd.trim() > c.customStart.trim();
      var baseStart = base[sp - 1].start;
      var baseEnd = base[ep - 1].end;
      if (!hasCustom || (c.customStart.trim() === baseStart && c.customEnd.trim() === baseEnd)) {
        for (var dp = sp; dp <= ep; dp++) {
          defaultUsed[dp] = (defaultUsed[dp] || 0) + 1;
        }
        continue;
      }

      customCourseCount += 1;
      var split = splitClockSpanToPeriods(sp, ep, c.customStart.trim(), c.customEnd.trim(), base);
      if (!split) continue;
      var weight = sp === ep ? 3 : 1;
      for (var s = 0; s < split.length; s++) {
        var seg = split[s];
        if (!votes[seg.n]) votes[seg.n] = Object.create(null);
        var key = seg.start + '|' + seg.end;
        if (!votes[seg.n][key]) {
          votes[seg.n][key] = { start: seg.start, end: seg.end, weight: 0 };
        }
        votes[seg.n][key].weight += weight;
      }
    }

    if (customCourseCount < minCourses) return null;

    var clockMap = Object.create(null);
    var anyCandidate = false;
    for (var n = 1; n <= maxP; n++) {
      if (defaultUsed[n] > 0 || !votes[n]) continue;
      var keys = Object.keys(votes[n]);
      var totalW = 0;
      var best = null;
      for (var ki = 0; ki < keys.length; ki++) {
        var rec = votes[n][keys[ki]];
        totalW += rec.weight;
        if (!best || rec.weight > best.weight) best = rec;
      }
      if (best && totalW > 0 && best.weight / totalW >= 0.6) {
        if (best.start !== base[n - 1].start || best.end !== base[n - 1].end) {
          clockMap[n] = { start: best.start, end: best.end };
          anyCandidate = true;
        }
      }
    }

    if (!anyCandidate) return null;
    return buildPeriodsFromClockMap(clockMap, base);
  }

  function cleanRedundantCourseCustomTimes(courses, periods) {
    if (!Array.isArray(courses) || !Array.isArray(periods)) return false;
    var changed = false;
    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (!c || !c.customStart || !c.customEnd) continue;
      var sp = periods[(c.startPeriod || 1) - 1];
      var ep = periods[(c.endPeriod || c.startPeriod || 1) - 1];
      if (sp && ep && c.customStart === sp.start && c.customEnd === ep.end) {
        c.customStart = '';
        c.customEnd = '';
        changed = true;
      }
    }
    return changed;
  }

  function cloneCourse(c) {
    return {
      id: c.id,
      name: c.name,
      location: c.location || '',
      day: c.day,
      startPeriod: c.startPeriod,
      endPeriod: c.endPeriod,
      color: c.color,
      credits: c.credits || '',
      startWeek: c.startWeek || 1,
      endWeek: c.endWeek || 20,
      weekType: c.weekType || 'all',
      customStart: c.customStart || '',
      customEnd: c.customEnd || '',
      teacher: c.teacher || '',
      notes: c.notes || '',
      createdAt: c.createdAt || 0,
      scheduleUpdatedAt: c.scheduleUpdatedAt || 0
    };
  }

  // 校验并清洗按日期存储的课程 ID 映射表（如 checkins / makeupCheckins）
  function sanitizeDateCourseMap(rawMap) {
    var clean = {};
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
      return clean;
    }
    var keys = Object.keys(rawMap);
    for (var i = 0; i < keys.length; i++) {
      var dateKey = keys[i];
      if (!isValidDateKey(dateKey)) continue;
      var arr = rawMap[dateKey];
      if (!Array.isArray(arr)) continue;
      var deduped = [];
      for (var j = 0; j < arr.length; j++) {
        if (typeof arr[j] === 'string' && arr[j].trim() && deduped.indexOf(arr[j].trim()) === -1) {
          deduped.push(arr[j].trim());
        }
      }
      if (deduped.length > 0) {
        clean[dateKey] = deduped;
      }
    }
    return clean;
  }

  function cloneDateCourseMap(map) {
    var copy = {};
    if (!map || typeof map !== 'object') return copy;
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      copy[keys[i]] = Array.isArray(map[keys[i]]) ? map[keys[i]].slice() : [];
    }
    return copy;
  }

  // 从 localStorage 读取数据，兼容旧版自动迁移；即使写入配额已满也仍优先读取已有存档
  function load() {
    var fallback = createEmptyState();
    var raw = null;
    var canRead = false;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
      canRead = true;
    } catch (readErr) {
      canRead = false;
    }
    probeStorage();
    if (!canRead) {
      currentState = fallback;
      bumpStateVersion();
      return currentState;
    }
    try {
      if (!raw) {
        currentState = fallback;
        bumpStateVersion();
        return currentState;
      }
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        currentState = fallback;
        bumpStateVersion();
        return currentState;
      }

      var periodsAutoSynced = Boolean(parsed.periodsAutoSynced);
      var didAutoSyncPeriods = false;
      var remarks = sanitizeRemarks(parsed.remarks);

      // 多学期存档兼容加载：优先检测 parsed.terms 避免重复清洗顶层字段；旧版无 terms 时自动包装为当前学期
      var terms = [];
      var activeTermId = typeof parsed.activeTermId === 'string' && parsed.activeTermId.trim()
        ? parsed.activeTermId.trim()
        : '';
      var lastAutoTermId = typeof parsed.lastAutoTermId === 'string' ? parsed.lastAutoTermId.trim() : '';
      var didMigrateTerms = false;
      var periods;
      var semester;
      var courses;
      var checkins;
      var makeupCheckins;
      var homeworks;
      var courseNotes;

      if (Array.isArray(parsed.terms) && parsed.terms.length > 0) {
        var seenTermIds = Object.create(null);
        for (var ti = 0; ti < parsed.terms.length; ti++) {
          var tRec = createTermRecord(parsed.terms[ti]);
          if (seenTermIds[tRec.id]) {
            tRec.id = generateTermId('');
          }
          seenTermIds[tRec.id] = true;
          terms.push(tRec);
        }
        sortTermsInPlace(terms);
        var activeObj = findTermById(terms, activeTermId) || terms[0];
        activeTermId = activeObj.id;
        if (!periodsAutoSynced && periodsEqual(activeObj.periods, DEFAULT_PERIODS) && activeObj.courses.length >= 2) {
          var derivedActive = derivePeriodsFromCourses(activeObj.courses, activeObj.periods, { minCourses: 2 });
          if (derivedActive && derivedActive.changedCount > 0) {
            activeObj.periods = derivedActive.periods;
            cleanRedundantCourseCustomTimes(activeObj.courses, activeObj.periods);
            didAutoSyncPeriods = true;
          }
          periodsAutoSynced = true;
        }
        periods = activeObj.periods;
        semester = { startDate: activeObj.semester.startDate, totalWeeks: activeObj.semester.totalWeeks };
        courses = activeObj.courses;
        checkins = activeObj.checkins;
        makeupCheckins = activeObj.makeupCheckins;
        homeworks = activeObj.homeworks;
        courseNotes = activeObj.courseNotes;
      } else {
        periods = sanitizePeriods(parsed.periods);
        semester = sanitizeSemester(parsed.semester);
        courses = [];
        if (Array.isArray(parsed.courses)) {
          for (var i = 0; i < parsed.courses.length; i++) {
            var clean = sanitizeCourse(parsed.courses[i], periods.length);
            if (clean) courses.push(clean);
          }
        }

        // 兼容旧版存量导入：若节次仍为出厂默认且已有 >=2 个时段携带一致的学校作息时间，一次性自动同步左侧节次时间
        if (!periodsAutoSynced && periodsEqual(periods, DEFAULT_PERIODS) && courses.length >= 2) {
          var derivedLegacy = derivePeriodsFromCourses(courses, periods, { minCourses: 2 });
          if (derivedLegacy && derivedLegacy.changedCount > 0) {
            periods = derivedLegacy.periods;
            cleanRedundantCourseCustomTimes(courses, periods);
            didAutoSyncPeriods = true;
          }
          periodsAutoSynced = true;
        }

        checkins = sanitizeDateCourseMap(parsed.checkins);
        makeupCheckins = sanitizeDateCourseMap(parsed.makeupCheckins);
        homeworks = sanitizeHomeworks(parsed.homeworks);
        courseNotes = sanitizeCourseNotes(parsed.courseNotes);

        var migratedTerm = {
          id: activeTermId || 'term_default',
          termKey: '',
          label: '当前学期',
          semester: { startDate: semester.startDate, totalWeeks: semester.totalWeeks },
          periods: periods,
          courses: courses,
          checkins: checkins,
          makeupCheckins: makeupCheckins,
          homeworks: homeworks,
          courseNotes: courseNotes
        };
        terms = [migratedTerm];
        activeTermId = migratedTerm.id;
        didMigrateTerms = true;
      }

      var coins = typeof parsed.coins === 'number' && !isNaN(parsed.coins) && parsed.coins >= 0
        ? Math.min(MAX_COINS, Math.floor(parsed.coins))
        : 0;
      var decorations = sanitizeDecorations(parsed.decorations);
      var studySessions = sanitizeStudySessions(parsed.studySessions);
      var activeStudy = sanitizeActiveStudy(parsed.activeStudy);
      var campusRuns = sanitizeCampusRuns(parsed.campusRuns);
      var canteenOptions = sanitizeCanteenOptions(parsed.canteenOptions);
      var canteenSpins = typeof parsed.canteenSpins === 'number' && isFinite(parsed.canteenSpins)
        ? Math.max(0, Math.floor(parsed.canteenSpins))
        : 0;
      var lastSummaryDate = isValidDateKey(parsed.lastSummaryDate)
        ? parsed.lastSummaryDate
        : '';
      var nickname = sanitizeNickname(parsed.nickname);
      // 已有课程的老用户默认视为已了解基础操作，不再打扰首次弹窗
      var onboardingSeen = typeof parsed.onboardingSeen === 'boolean'
        ? parsed.onboardingSeen
        : courses.length > 0;

      var needsMigration =
        didAutoSyncPeriods ||
        didMigrateTerms ||
        !parsed.schemaVersion ||
        parsed.schemaVersion < SCHEMA_VERSION ||
        !parsed.semester ||
        !parsed.checkins ||
        parsed.coins === undefined ||
        !Array.isArray(parsed.decorations) ||
        !Array.isArray(parsed.campusRuns) ||
        !Array.isArray(parsed.remarks) ||
        parsed.nickname === undefined ||
        parsed.onboardingSeen === undefined;

      currentState = {
        schemaVersion: SCHEMA_VERSION,
        periods: periods,
        periodsAutoSynced: periodsAutoSynced,
        semester: semester,
        courses: courses,
        checkins: checkins,
        makeupCheckins: makeupCheckins,
        homeworks: homeworks,
        courseNotes: courseNotes,
        remarks: remarks,
        activeTermId: activeTermId,
        lastAutoTermId: lastAutoTermId,
        terms: terms,
        coins: coins,
        decorations: decorations,
        studySessions: studySessions,
        activeStudy: activeStudy,
        campusRuns: campusRuns,
        canteenOptions: canteenOptions,
        canteenSpins: canteenSpins,
        lastSummaryDate: lastSummaryDate,
        nickname: nickname,
        onboardingSeen: onboardingSeen
      };

      bumpStateVersion();
      if (needsMigration) {
        save(currentState);
      }
      return currentState;
    } catch (err) {
      currentState = fallback;
      bumpStateVersion();
      return currentState;
    }
  }

  function persistCurrentState(immediate) {
    if (!currentState) {
      currentState = createEmptyState();
    }
    syncActiveTermFromTopLevel(currentState);
    currentState.schemaVersion = SCHEMA_VERSION;
    var serialized = JSON.stringify(currentState);
    if (TT.native && typeof TT.native.backupStateJson === 'function') {
      TT.native.backupStateJson(serialized, Boolean(immediate));
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
      storageAvailable = true;
      storageErrorNotified = false;
      return true;
    } catch (err) {
      storageAvailable = false;
      if (!storageErrorNotified && typeof storageErrorHandler === 'function') {
        storageErrorNotified = true;
        try {
          storageErrorHandler(err);
        } catch (cbErr) {}
      }
      return false;
    }
  }

  // 保存当前状态到 localStorage；支持 batch 合并写盘与 destructive/bulk 立即刷盘备份
  function save(state, opts) {
    if (state) {
      currentState = state;
    }
    if (!currentState) {
      currentState = createEmptyState();
    }
    syncActiveTermFromTopLevel(currentState);
    currentState.schemaVersion = SCHEMA_VERSION;
    bumpStateVersion();
    var immediate = Boolean(opts === true || (opts && opts.immediate));
    if (batchDepth > 0) {
      batchDirty = true;
      if (immediate) batchImmediate = true;
      return true;
    }
    return persistCurrentState(immediate);
  }

  // 可重入批处理：将复合操作中的多次 save() 合并为最外层退出时单次落盘
  function batch(fn) {
    if (typeof fn !== 'function') return undefined;
    batchDepth += 1;
    try {
      return fn();
    } finally {
      batchDepth -= 1;
      if (batchDepth === 0 && batchDirty) {
        batchDirty = false;
        var immediate = batchImmediate;
        batchImmediate = false;
        persistCurrentState(immediate);
      }
    }
  }

  function ensureLoaded() {
    if (!currentState) {
      load();
    }
    return currentState;
  }

  function getCourses() {
    return ensureLoaded().courses.map(cloneCourse);
  }

  function getPeriods() {
    return clonePeriods(ensureLoaded().periods);
  }

  function getDefaultPeriods() {
    return clonePeriods(DEFAULT_PERIODS);
  }

  function setPeriods(nextList, options) {
    var state = ensureLoaded();
    var opts = options || {};
    var clean = sanitizePeriods(nextList);
    for (var i = 0; i < clean.length; i++) {
      if (clean[i].end <= clean[i].start) {
        return { ok: false, error: '第 ' + clean[i].n + ' 节的下课时间必须晚于上课时间' };
      }
      if (i > 0 && clean[i].start < clean[i - 1].end) {
        return { ok: false, error: '第 ' + clean[i].n + ' 节的上课时间不能早于第 ' + clean[i - 1].n + ' 节下课时间' };
      }
    }
    state.periods = clean;
    state.periodsAutoSynced = true;
    if (opts.cleanMatchingCustomTimes !== false) {
      cleanRedundantCourseCustomTimes(state.courses, state.periods);
    }
    save(state);
    return { ok: true, periods: clonePeriods(state.periods) };
  }

  function resetPeriods() {
    var state = ensureLoaded();
    state.periods = clonePeriods(DEFAULT_PERIODS);
    state.periodsAutoSynced = true;
    save(state);
    return clonePeriods(state.periods);
  }

  function getCheckins() {
    return cloneDateCourseMap(ensureLoaded().checkins);
  }

  function getMakeupCheckins() {
    return cloneDateCourseMap(ensureLoaded().makeupCheckins);
  }

  // 只读缓存状态引用（与 getStateSnapshot 同结构，仅在 stateVersion 变更时重建；调用方不可修改）
  function getStateRef() {
    var s = ensureLoaded();
    if (cachedStateRef && cachedStateRefVersion === stateVersion) {
      return cachedStateRef;
    }
    var rawTerms = Array.isArray(s.terms) ? s.terms : [];
    var termRefs = new Array(rawTerms.length);
    for (var i = 0; i < rawTerms.length; i++) {
      termRefs[i] = buildTermRefView(rawTerms[i]);
    }
    cachedStateRef = {
      schemaVersion: s.schemaVersion,
      periods: s.periods,
      semester: s.semester,
      courses: s.courses,
      checkins: s.checkins,
      makeupCheckins: s.makeupCheckins,
      homeworks: s.homeworks || [],
      courseNotes: s.courseNotes || [],
      remarks: s.remarks || [],
      activeTermId: s.activeTermId,
      terms: termRefs,
      coins: s.coins || 0,
      decorations: s.decorations || [],
      studySessions: s.studySessions || [],
      activeStudy: s.activeStudy || null,
      campusRuns: s.campusRuns || [],
      canteenOptions: s.canteenOptions || DEFAULT_CANTEEN_OPTIONS,
      canteenSpins: s.canteenSpins || 0,
      lastSummaryDate: s.lastSummaryDate || '',
      nickname: s.nickname || '',
      onboardingSeen: Boolean(s.onboardingSeen)
    };
    cachedStateRefVersion = stateVersion;
    return cachedStateRef;
  }

  function getStateSnapshot() {
    var s = ensureLoaded();
    var sem = s.semester || sanitizeSemester(null);
    return {
      schemaVersion: s.schemaVersion,
      periods: clonePeriods(s.periods),
      semester: { startDate: sem.startDate, totalWeeks: sem.totalWeeks },
      courses: s.courses.map(cloneCourse),
      checkins: cloneDateCourseMap(s.checkins),
      makeupCheckins: cloneDateCourseMap(s.makeupCheckins),
      homeworks: (s.homeworks || []).map(cloneHomework),
      courseNotes: (s.courseNotes || []).map(cloneCourseNote),
      remarks: (s.remarks || []).map(cloneRemark),
      activeTermId: s.activeTermId,
      terms: (s.terms || []).map(cloneTermRecord),
      coins: s.coins || 0,
      decorations: (s.decorations || []).map(function (d) {
        return { id: d.id, type: d.type, x: d.x, y: d.y };
      }),
      studySessions: (s.studySessions || []).map(function (st) {
        var copy = { date: st.date, minutes: st.minutes };
        if (typeof st.coins === 'number') copy.coins = st.coins;
        return copy;
      }),
      activeStudy: s.activeStudy
        ? {
            state: s.activeStudy.state,
            startedAt: s.activeStudy.startedAt,
            phaseStartedAt: s.activeStudy.phaseStartedAt,
            accumulatedFocusMs: s.activeStudy.accumulatedFocusMs,
            accumulatedBreakMs: s.activeStudy.accumulatedBreakMs
          }
        : null,
      campusRuns: (s.campusRuns || []).map(function (r) {
        return { id: r.id, date: r.date, km: r.km };
      }),
      canteenOptions: (s.canteenOptions || DEFAULT_CANTEEN_OPTIONS).slice(),
      canteenSpins: s.canteenSpins || 0,
      lastSummaryDate: s.lastSummaryDate || '',
      nickname: s.nickname || '',
      onboardingSeen: Boolean(s.onboardingSeen)
    };
  }

  // ==================== 学期周次计算与单双周工具 ====================
  function getSemester() {
    var s = ensureLoaded();
    var sem = sanitizeSemester(s.semester);
    return { startDate: sem.startDate, totalWeeks: sem.totalWeeks };
  }

  function setSemester(startDate, totalWeeks) {
    var state = ensureLoaded();
    state.semester = sanitizeSemester({ startDate: startDate, totalWeeks: totalWeeks });
    save(state);
    return getSemester();
  }

  function parseYMD(str) {
    var parts = String(str || '').split('-');
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10), 0, 0, 0, 0);
  }

  function getWeekDates(weekNum, semesterOverride) {
    var sem = sanitizeSemester(semesterOverride || ensureLoaded().semester);
    var start = parseYMD(sem.startDate);
    var offsetDays = (weekNum - 1) * 7;
    var dates = [];
    for (var i = 0; i < 7; i++) {
      dates.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + offsetDays + i, 0, 0, 0, 0));
    }
    return dates;
  }

  // 轻量周次计算（缓存开学日期 UTC 毫秒，O(1) 整数运算，零正则/split/Date 分配）
  function getSemesterWeekMeta(date, semesterOverride) {
    var rawSem = semesterOverride || ensureLoaded().semester;
    var rawTotal = rawSem ? rawSem.totalWeeks : 20;
    var total = typeof rawTotal === 'number' ? Math.floor(rawTotal) : parseInt(rawTotal, 10);
    if (!(total >= 1 && total <= 30)) total = 20;
    var info = resolveSemesterStartInfo(rawSem && rawSem.startDate);
    var d = date && typeof date.getTime === 'function' ? date : new Date();
    var targetUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    var diffDays = Math.floor((targetUtc - info.startUtcMs) / DAY_MS);
    var rawWeek = Math.floor(diffDays / 7) + 1;
    var clampedWeek = rawWeek < 1 ? 1 : (rawWeek > total ? total : rawWeek);
    return {
      rawWeek: rawWeek,
      weekNum: clampedWeek,
      inRange: rawWeek >= 1 && rawWeek <= total,
      totalWeeks: total,
      startDate: info.normalized
    };
  }

  function getSemesterWeek(date, semesterOverride) {
    var meta = getSemesterWeekMeta(date, semesterOverride);
    meta.weekDates = getWeekDates(meta.weekNum, {
      startDate: meta.startDate,
      totalWeeks: meta.totalWeeks
    });
    return meta;
  }

  function isCourseActiveInWeek(course, weekNum) {
    if (!course) return false;
    var w = parseInt(weekNum, 10);
    if (isNaN(w)) return true;
    var sw = course.startWeek || 1;
    var ew = course.endWeek || 20;
    if (w < sw || w > ew) return false;
    if (course.weekType === 'odd') return w % 2 === 1;
    if (course.weekType === 'even') return w % 2 === 0;
    return true;
  }

  function weeksOverlap(a, b) {
    var start = Math.max(a.startWeek || 1, b.startWeek || 1);
    var end = Math.min(a.endWeek || 20, b.endWeek || 20);
    if (start > end) return false;
    for (var w = start; w <= end; w++) {
      if (isCourseActiveInWeek(a, w) && isCourseActiveInWeek(b, w)) {
        return true;
      }
    }
    return false;
  }

  function formatWeeksLabel(course) {
    var sw = (course && course.startWeek) || 1;
    var ew = (course && course.endWeek) || 20;
    var base = sw === ew ? '第 ' + sw + ' 周' : '第 ' + sw + '–' + ew + ' 周';
    if (course && course.weekType === 'odd') return base + ' · 单周';
    if (course && course.weekType === 'even') return base + ' · 双周';
    return base;
  }

  function isStorageAvailable() {
    return storageAvailable;
  }

  function isOnboardingSeen() {
    return Boolean(ensureLoaded().onboardingSeen);
  }

  function setOnboardingSeen(flag) {
    var state = ensureLoaded();
    state.onboardingSeen = Boolean(flag);
    save(state);
    return state.onboardingSeen;
  }

  function getNickname() {
    return ensureLoaded().nickname || '';
  }

  function setNickname(name) {
    var state = ensureLoaded();
    state.nickname = sanitizeNickname(name);
    save(state);
    return state.nickname;
  }

  function getCoins() {
    return Math.min(MAX_COINS, ensureLoaded().coins || 0);
  }

  function getMaxCoins() {
    return MAX_COINS;
  }

  function addCoinsDetailed(delta) {
    var state = ensureLoaded();
    var amt = Math.floor(Number(delta) || 0);
    var cur = Math.min(MAX_COINS, Math.max(0, state.coins || 0));
    if (amt <= 0) {
      return { coins: cur, added: 0, capped: cur >= MAX_COINS, maxCoins: MAX_COINS };
    }
    var room = Math.max(0, MAX_COINS - cur);
    var actualAdded = Math.min(room, amt);
    state.coins = cur + actualAdded;
    if (actualAdded > 0) save(state);
    return {
      coins: state.coins,
      added: actualAdded,
      capped: state.coins >= MAX_COINS,
      maxCoins: MAX_COINS
    };
  }

  function addCoins(delta) {
    return addCoinsDetailed(delta).coins;
  }

  function spendCoins(amount) {
    var state = ensureLoaded();
    var amt = Math.floor(Number(amount) || 0);
    if (amt < 0 || (state.coins || 0) < amt) return false;
    state.coins = (state.coins || 0) - amt;
    save(state);
    return true;
  }

  function getDecorations() {
    var list = ensureLoaded().decorations || [];
    var out = new Array(list.length);
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      out[i] = { id: d.id, type: d.type, x: d.x, y: d.y };
    }
    return out;
  }

  function addDecoration(type, x, y) {
    var state = ensureLoaded();
    var item = {
      id: generateDecoId(),
      type: String(type || '').trim(),
      x: Math.round(Math.max(12, Math.min(308, Number(x) || 160))),
      y: Math.round(Math.max(50, Math.min(228, Number(y) || 140)))
    };
    if (!item.type) return null;
    if (!Array.isArray(state.decorations)) state.decorations = [];
    state.decorations.push(item);
    save(state);
    return { id: item.id, type: item.type, x: item.x, y: item.y };
  }

  function moveDecoration(id, x, y) {
    var state = ensureLoaded();
    for (var i = 0; i < state.decorations.length; i++) {
      if (state.decorations[i].id === id) {
        state.decorations[i].x = Math.round(Math.max(12, Math.min(308, Number(x) || 160)));
        state.decorations[i].y = Math.round(Math.max(50, Math.min(228, Number(y) || 140)));
        save(state);
        return {
          id: state.decorations[i].id,
          type: state.decorations[i].type,
          x: state.decorations[i].x,
          y: state.decorations[i].y
        };
      }
    }
    return null;
  }

  function removeDecoration(id) {
    var state = ensureLoaded();
    var removed = null;
    state.decorations = (state.decorations || []).filter(function (d) {
      if (d.id === id) {
        removed = d;
        return false;
      }
      return true;
    });
    if (removed) save(state);
    return removed;
  }

  function addStudySession(dateKey, minutes, coinsEarned) {
    var state = ensureLoaded();
    var mins = Math.floor(Number(minutes) || 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || mins <= 0) return null;
    if (!Array.isArray(state.studySessions)) state.studySessions = [];
    var rec = { date: dateKey, minutes: Math.min(99999, mins) };
    if (typeof coinsEarned === 'number' && !isNaN(coinsEarned) && coinsEarned >= 0) {
      rec.coins = Math.min(MAX_COINS, Math.floor(coinsEarned));
    }
    state.studySessions.push(rec);
    save(state);
    return rec;
  }

  function getCampusRuns() {
    var list = ensureLoaded().campusRuns || [];
    var out = new Array(list.length);
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      out[i] = { id: r.id, date: r.date, km: r.km };
    }
    return out;
  }

  function addCampusRun(dateKey, km) {
    var state = ensureLoaded();
    var dist = Math.round(Number(km) * 100) / 100;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || isNaN(dist) || dist <= 0 || dist > 200) {
      return null;
    }
    if (!Array.isArray(state.campusRuns)) state.campusRuns = [];
    var rec = { id: generateRunId(), date: dateKey, km: dist };
    state.campusRuns.push(rec);
    save(state);
    return { id: rec.id, date: rec.date, km: rec.km };
  }

  function removeCampusRun(id) {
    var state = ensureLoaded();
    var before = (state.campusRuns || []).length;
    state.campusRuns = (state.campusRuns || []).filter(function (r) {
      return r.id !== id;
    });
    if (state.campusRuns.length !== before) {
      save(state);
      return true;
    }
    return false;
  }

  function getActiveStudy() {
    var st = ensureLoaded().activeStudy;
    if (!st) return null;
    return {
      state: st.state,
      startedAt: st.startedAt,
      phaseStartedAt: st.phaseStartedAt,
      accumulatedFocusMs: st.accumulatedFocusMs,
      accumulatedBreakMs: st.accumulatedBreakMs
    };
  }

  function setActiveStudy(sessionObj) {
    var state = ensureLoaded();
    state.activeStudy = sanitizeActiveStudy(sessionObj);
    save(state);
    return getActiveStudy();
  }

  function getCanteenOptions() {
    var list = ensureLoaded().canteenOptions;
    return (Array.isArray(list) ? list : DEFAULT_CANTEEN_OPTIONS).slice();
  }

  function setCanteenOptions(list) {
    var state = ensureLoaded();
    state.canteenOptions = sanitizeCanteenOptions(list);
    save(state);
    return state.canteenOptions.slice();
  }

  function getDefaultCanteenOptions() {
    return DEFAULT_CANTEEN_OPTIONS.slice();
  }

  function getLastSummaryDate() {
    return ensureLoaded().lastSummaryDate || '';
  }

  function setLastSummaryDate(dateKey) {
    var state = ensureLoaded();
    state.lastSummaryDate = typeof dateKey === 'string' ? dateKey : '';
    save(state);
    return state.lastSummaryDate;
  }

  function getPresetColors() {
    return PRESET_COLORS.slice();
  }

  function getEffectiveNowMs() {
    if (TT.app && typeof TT.app.getNow === 'function') {
      var d = TT.app.getNow();
      if (d && typeof d.getTime === 'function' && !isNaN(d.getTime())) {
        return d.getTime();
      }
    }
    return Date.now();
  }

  function addCourse(input) {
    var state = ensureLoaded();
    var clean = sanitizeCourse(
      {
        id: generateCourseId(),
        name: input.name,
        location: input.location,
        day: input.day,
        startPeriod: input.startPeriod,
        endPeriod: input.endPeriod,
        color: input.color,
        credits: input.credits,
        startWeek: input.startWeek,
        endWeek: input.endWeek,
        weekType: input.weekType,
        customStart: input.customStart,
        customEnd: input.customEnd,
        teacher: input.teacher,
        notes: input.notes,
        createdAt: input.createdAt !== undefined ? input.createdAt : getEffectiveNowMs(),
        scheduleUpdatedAt: input.scheduleUpdatedAt !== undefined ? input.scheduleUpdatedAt : 0
      },
      state.periods.length
    );
    if (!clean) return null;
    state.courses.push(clean);
    save(state);
    return cloneCourse(clean);
  }

  function updateCourse(id, updates) {
    var state = ensureLoaded();
    for (var i = 0; i < state.courses.length; i++) {
      if (state.courses[i].id === id) {
        var old = state.courses[i];
        var nextCreatedAt = updates.createdAt !== undefined ? updates.createdAt : (old.createdAt || 0);
        var merged = {
          id: id,
          name: updates.name !== undefined ? updates.name : old.name,
          location: updates.location !== undefined ? updates.location : old.location,
          day: updates.day !== undefined ? updates.day : old.day,
          startPeriod: updates.startPeriod !== undefined ? updates.startPeriod : old.startPeriod,
          endPeriod: updates.endPeriod !== undefined ? updates.endPeriod : old.endPeriod,
          color: updates.color !== undefined ? updates.color : old.color,
          credits: updates.credits !== undefined ? updates.credits : old.credits,
          startWeek: updates.startWeek !== undefined ? updates.startWeek : old.startWeek,
          endWeek: updates.endWeek !== undefined ? updates.endWeek : old.endWeek,
          weekType: updates.weekType !== undefined ? updates.weekType : old.weekType,
          customStart: updates.customStart !== undefined ? updates.customStart : old.customStart,
          customEnd: updates.customEnd !== undefined ? updates.customEnd : old.customEnd,
          teacher: updates.teacher !== undefined ? updates.teacher : old.teacher,
          notes: updates.notes !== undefined ? updates.notes : old.notes,
          createdAt: nextCreatedAt,
          scheduleUpdatedAt: updates.scheduleUpdatedAt !== undefined ? updates.scheduleUpdatedAt : (old.scheduleUpdatedAt || 0)
        };
        var clean = sanitizeCourse(merged, state.periods.length);
        if (!clean) return null;
        // 若排课星期/节次/周次/时间或课程名被修改，更新排课生效时间戳，避免把编辑前的历史时段误判为连续缺勤与长杂草
        if (updates.scheduleUpdatedAt === undefined) {
          var scheduleChanged =
            clean.name !== old.name ||
            clean.day !== old.day ||
            clean.startPeriod !== old.startPeriod ||
            clean.endPeriod !== old.endPeriod ||
            clean.startWeek !== old.startWeek ||
            clean.endWeek !== old.endWeek ||
            clean.weekType !== old.weekType ||
            clean.customStart !== old.customStart ||
            clean.customEnd !== old.customEnd;
          if (scheduleChanged) {
            clean.scheduleUpdatedAt = getEffectiveNowMs();
          }
        }
        state.courses[i] = clean;
        save(state);
        return cloneCourse(clean);
      }
    }
    return null;
  }

  function courseImportSignature(c) {
    return [
      c.name,
      c.day,
      c.startPeriod,
      c.endPeriod,
      c.startWeek,
      c.endWeek,
      c.weekType,
      c.customStart || '',
      c.customEnd || ''
    ].join('|');
  }

  // 批量导入课程（支持追加或覆盖现有课表；可选同步节次作息表并自动清理冗余自定义时间）
  function importCourses(list, mode, options) {
    var state = ensureLoaded();
    var opts = options || {};
    var periodsSynced = false;
    if (Array.isArray(opts.periods) && opts.periods.length > 0) {
      var cleanPeriods = sanitizePeriods(opts.periods);
      var monoCheck = enforceMonotonicPeriods(cleanPeriods, cleanPeriods.map(function () { return true; }));
      if (monoCheck.ok) {
        state.periods = monoCheck.periods;
        state.periodsAutoSynced = true;
        periodsSynced = true;
      }
    }

    var valid = [];
    var items = Array.isArray(list) ? list : [];
    var stampNow = getEffectiveNowMs();
    for (var i = 0; i < items.length; i++) {
      var raw = items[i];
      if (!raw || typeof raw !== 'object') continue;
      var clean = sanitizeCourse(
        {
          id: generateCourseId() + '_' + i,
          name: raw.name,
          location: raw.location,
          day: raw.day,
          startPeriod: raw.startPeriod,
          endPeriod: raw.endPeriod,
          color: raw.color || PRESET_COLORS[i % PRESET_COLORS.length].value,
          credits: raw.credits,
          startWeek: raw.startWeek,
          endWeek: raw.endWeek,
          weekType: raw.weekType,
          customStart: raw.customStart,
          customEnd: raw.customEnd,
          teacher: raw.teacher,
          notes: raw.notes,
          createdAt: raw.createdAt !== undefined ? raw.createdAt : stampNow,
          scheduleUpdatedAt: raw.scheduleUpdatedAt !== undefined ? raw.scheduleUpdatedAt : 0
        },
        state.periods.length
      );
      if (clean) {
        // 若课程自定义时间与当前（或刚同步的）节次表完全一致，则归并回标准节次显示
        var spDef = state.periods[clean.startPeriod - 1];
        var epDef = state.periods[clean.endPeriod - 1];
        if (clean.customStart && clean.customEnd && spDef && epDef && clean.customStart === spDef.start && clean.customEnd === epDef.end) {
          clean.customStart = '';
          clean.customEnd = '';
        }
        valid.push(clean);
      }
    }

    var addedCount = 0;
    var skippedCount = 0;
    if (mode === 'replace') {
      state.courses = valid;
      state.checkins = {};
      state.makeupCheckins = {};
      addedCount = valid.length;
    } else {
      if (periodsSynced) {
        cleanRedundantCourseCustomTimes(state.courses, state.periods);
      }
      var existingSigs = Object.create(null);
      for (var e = 0; e < state.courses.length; e++) {
        existingSigs[courseImportSignature(state.courses[e])] = true;
      }
      for (var j = 0; j < valid.length; j++) {
        var sig = courseImportSignature(valid[j]);
        if (existingSigs[sig]) {
          skippedCount += 1;
          continue;
        }
        existingSigs[sig] = true;
        state.courses.push(valid[j]);
        addedCount += 1;
      }
    }
    if (mode === 'replace' || addedCount > 0 || periodsSynced) {
      save(state, { immediate: true });
    }
    return {
      addedCount: addedCount,
      skippedCount: skippedCount,
      totalCount: state.courses.length,
      periodsSynced: periodsSynced
    };
  }

  // ==================== 多学期课表存档与无缝衔接 API ====================
  function getTermMeta(termId) {
    if (!termId) return null;
    var s = ensureLoaded();
    var target = findTermById(s.terms, termId);
    return target ? buildTermMeta(target) : null;
  }

  function getActiveTermMeta() {
    var s = ensureLoaded();
    var active = findTermById(s.terms, s.activeTermId) || (s.terms && s.terms[0]);
    return active ? buildTermMeta(active) : null;
  }

  function getAdjacentTermMeta(termId) {
    var s = ensureLoaded();
    var terms = s.terms || [];
    var targetId = termId || s.activeTermId;
    var idx = -1;
    for (var i = 0; i < terms.length; i++) {
      if (terms[i] && terms[i].id === targetId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) idx = 0;
    return {
      prev: idx > 0 ? buildTermMeta(terms[idx - 1]) : null,
      next: idx >= 0 && idx + 1 < terms.length ? buildTermMeta(terms[idx + 1]) : null,
      index: idx,
      total: terms.length
    };
  }

  function getTerms() {
    var s = ensureLoaded();
    return s.terms.map(cloneTermRecord);
  }

  function getActiveTerm() {
    var s = ensureLoaded();
    var active = findTermById(s.terms, s.activeTermId) || s.terms[0];
    return active ? cloneTermRecord(active) : null;
  }

  function getAdjacentTerms() {
    var s = ensureLoaded();
    var idx = -1;
    for (var i = 0; i < s.terms.length; i++) {
      if (s.terms[i].id === s.activeTermId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) idx = 0;
    return {
      prev: idx > 0 ? cloneTermRecord(s.terms[idx - 1]) : null,
      next: idx >= 0 && idx + 1 < s.terms.length ? cloneTermRecord(s.terms[idx + 1]) : null,
      index: idx,
      total: s.terms.length
    };
  }

  // 计算指定日期自然对应的当前学期（优先正在进行中的学期；若当前学期已结课则自动衔接至下一个待开课学期）
  function findNaturalTermForDate(refDate) {
    var s = ensureLoaded();
    var now = refDate && typeof refDate.getTime === 'function' ? refDate : new Date();
    var terms = s.terms || [];
    if (terms.length === 0) return { term: null, reason: null };

    // 1. 优先命中正在进行中且有课的学期（若重叠优先开学日期较新的）
    var inRangeWithCourses = null;
    var inRangeAny = null;
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      var meta = getSemesterWeekMeta(now, t.semester);
      if (meta.inRange) {
        inRangeAny = t;
        if (t.courses && t.courses.length > 0) {
          inRangeWithCourses = t;
        }
      }
    }
    if (inRangeWithCourses) {
      return { term: buildTermMeta(inRangeWithCourses), reason: 'in_range' };
    }

    // 2. 若当前激活学期已经结课（rawWeek > totalWeeks），自动寻找下一个最近的待开课有课学期
    var active = findTermById(terms, s.activeTermId) || terms[0];
    var activeMeta = active ? getSemesterWeekMeta(now, active.semester) : null;
    if (activeMeta && activeMeta.rawWeek > activeMeta.totalWeeks) {
      for (var j = 0; j < terms.length; j++) {
        var cand = terms[j];
        if (!cand || cand.id === active.id || !cand.courses || cand.courses.length === 0) continue;
        var cMeta = getSemesterWeekMeta(now, cand.semester);
        if (cMeta.rawWeek < 1) {
          return { term: buildTermMeta(cand), reason: 'upcoming_after_end' };
        }
      }
    }

    if (inRangeAny) {
      return { term: buildTermMeta(inRangeAny), reason: 'in_range' };
    }
    return { term: null, reason: null };
  }

  // 启动时执行跨学期自动无缝衔接（仅当日期进入新学期或旧学期结课进入下学期过渡期时触发，不打断用户手动预览）
  function resolveAutoActiveTerm(refDate) {
    var s = ensureLoaded();
    syncActiveTermFromTopLevel(s);
    if (s.terms.length < 2) return { switched: false };

    var natural = findNaturalTermForDate(refDate);
    if (!natural || !natural.term) return { switched: false };

    if (natural.term.id === s.activeTermId) {
      if (s.lastAutoTermId !== natural.term.id) {
        s.lastAutoTermId = natural.term.id;
        save(s);
      }
      return { switched: false, activeTerm: natural.term };
    }

    // 仅当自然学期发生变化（区别于上次已自动衔接过的学期）时自动切换
    if (s.lastAutoTermId === natural.term.id) {
      return { switched: false, naturalTerm: natural.term };
    }

    var fromTerm = getActiveTerm();
    s.activeTermId = natural.term.id;
    s.lastAutoTermId = natural.term.id;
    applyActiveTermToTopLevel(s);
    save(s);
    return {
      switched: true,
      reason: natural.reason,
      fromTerm: fromTerm,
      toTerm: getActiveTerm()
    };
  }

  function switchTerm(termId) {
    var s = ensureLoaded();
    syncActiveTermFromTopLevel(s);
    var target = findTermById(s.terms, termId);
    if (!target) return null;
    if (s.activeTermId !== target.id) {
      var curNat = findNaturalTermForDate(new Date());
      if (curNat && curNat.term) {
        s.lastAutoTermId = curNat.term.id;
      }
      s.activeTermId = target.id;
      applyActiveTermToTopLevel(s);
      save(s);
    }
    return cloneTermRecord(target);
  }

  function setActiveTermMeta(opts) {
    var s = ensureLoaded();
    syncActiveTermFromTopLevel(s);
    var active = findTermById(s.terms, s.activeTermId) || s.terms[0];
    if (!active) return { ok: false, error: '未找到当前学期' };

    var o = opts || {};
    var nextKey = o.termKey !== undefined
      ? (getTermCatalogItem(o.termKey) ? o.termKey : '')
      : active.termKey;
    var nextLabel = o.label !== undefined
      ? sanitizeTermLabel(o.label, nextKey)
      : (nextKey ? sanitizeTermLabel('', nextKey) : active.label);

    if (nextKey && nextKey !== active.termKey) {
      var conflict = findTermByKey(s.terms, nextKey);
      if (conflict && conflict.id !== active.id) {
        return { ok: false, error: '已存在「' + conflict.label + '」课表，请直接切换或选择其他年级学期' };
      }
    }

    active.termKey = nextKey;
    active.label = nextLabel;
    if (o.startDate !== undefined || o.totalWeeks !== undefined) {
      var nextSem = sanitizeSemester({
        startDate: o.startDate !== undefined ? o.startDate : active.semester.startDate,
        totalWeeks: o.totalWeeks !== undefined ? o.totalWeeks : active.semester.totalWeeks
      });
      active.semester = nextSem;
      s.semester = { startDate: nextSem.startDate, totalWeeks: nextSem.totalWeeks };
    }
    sortTermsInPlace(s.terms);
    save(s);
    return { ok: true, term: cloneTermRecord(active) };
  }

  function deleteTerm(termId) {
    var s = ensureLoaded();
    syncActiveTermFromTopLevel(s);
    if (s.terms.length <= 1) {
      return { ok: false, error: '至少需要保留 1 个学期课表' };
    }
    var idx = -1;
    for (var i = 0; i < s.terms.length; i++) {
      if (s.terms[i].id === termId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return { ok: false, error: '未找到指定学期' };

    var removed = cloneTermRecord(s.terms[idx]);
    var wasActive = s.terms[idx].id === s.activeTermId;
    s.terms.splice(idx, 1);
    if (s.lastAutoTermId === termId) s.lastAutoTermId = '';

    if (wasActive) {
      var nextIdx = Math.min(idx, s.terms.length - 1);
      s.activeTermId = s.terms[nextIdx].id;
      applyActiveTermToTopLevel(s);
    }
    save(s, { immediate: true });
    return { ok: true, removed: removed, activeTerm: getActiveTerm() };
  }

  // 导入课程至指定年级学期（不同学期自动独立存档、绝不覆盖当前正在上的课表；支持平滑无缝衔接）
  function importCoursesToTerm(list, options) {
    var s = ensureLoaded();
    syncActiveTermFromTopLevel(s);
    var opts = options || {};
    var targetKey = getTermCatalogItem(opts.targetTermKey) ? opts.targetTermKey : findTermKeyByLabel(opts.targetLabel);
    var targetLabel = sanitizeTermLabel(opts.targetLabel, targetKey);
    var mode = opts.mode === 'replace' ? 'replace' : 'append';
    var activeBefore = findTermById(s.terms, s.activeTermId) || s.terms[0];
    var previousTermSnap = activeBefore ? cloneTermRecord(activeBefore) : null;

    // 1. 定位目标学期存档（按 termKey 匹配；若当前仅有一个空的未命名占位学期则直接升级使用，不留空壳）
    var targetTerm = targetKey ? findTermByKey(s.terms, targetKey) : null;
    if (!targetTerm && opts.targetTermId) {
      targetTerm = findTermById(s.terms, opts.targetTermId);
    }

    var isNewTerm = false;
    var promotedEmptyPlaceholder = false;
    if (!targetTerm && s.terms.length === 1 && !activeBefore.termKey && activeBefore.courses.length === 0) {
      targetTerm = activeBefore;
      targetTerm.termKey = targetKey;
      targetTerm.label = targetLabel;
      promotedEmptyPlaceholder = true;
    }

    // 若当前已有旧版未命名课表且导入到新学期，顺手为原有课表补齐年级标签（如「大二上」）
    if (!targetTerm && activeBefore && !activeBefore.termKey && opts.existingTermKey) {
      var exKey = getTermCatalogItem(opts.existingTermKey) ? opts.existingTermKey : '';
      if (exKey && exKey !== targetKey && !findTermByKey(s.terms, exKey)) {
        activeBefore.termKey = exKey;
        activeBefore.label = sanitizeTermLabel(opts.existingLabel, exKey);
      }
    }

    if (!targetTerm) {
      isNewTerm = true;
      var newSem = sanitizeSemester(opts.semester || {
        startDate: suggestTermStartDate(targetKey, opts.academicHint),
        totalWeeks: (activeBefore && activeBefore.semester && activeBefore.semester.totalWeeks) || 20
      });
      var basePeriods = activeBefore && activeBefore.periods ? clonePeriods(activeBefore.periods) : clonePeriods(DEFAULT_PERIODS);
      targetTerm = createTermRecord({
        id: generateTermId(targetKey),
        termKey: targetKey,
        label: targetLabel,
        semester: newSem,
        periods: basePeriods,
        courses: [],
        checkins: {},
        makeupCheckins: {},
        homeworks: [],
        courseNotes: []
      });
      if (findTermById(s.terms, targetTerm.id)) {
        targetTerm.id = generateTermId('');
      }
      s.terms.push(targetTerm);
    } else if (opts.semester && (promotedEmptyPlaceholder || opts.syncSemester)) {
      targetTerm.semester = sanitizeSemester(opts.semester);
    }

    // 2. 应用目标学期的节次作息表（互不干扰其他学期的冬/夏令时作息）
    var periodsSynced = false;
    if (Array.isArray(opts.periods) && opts.periods.length > 0) {
      var cleanPeriods = sanitizePeriods(opts.periods);
      var monoCheck = enforceMonotonicPeriods(cleanPeriods, cleanPeriods.map(function () { return true; }));
      if (monoCheck.ok) {
        targetTerm.periods = monoCheck.periods;
        periodsSynced = true;
      }
    }

    // 3. 清洗并写入课程至目标学期
    var valid = [];
    var items = Array.isArray(list) ? list : [];
    var stampNow = getEffectiveNowMs();
    for (var i = 0; i < items.length; i++) {
      var raw = items[i];
      if (!raw || typeof raw !== 'object') continue;
      var clean = sanitizeCourse(
        {
          id: generateCourseId() + '_' + i,
          name: raw.name,
          location: raw.location,
          day: raw.day,
          startPeriod: raw.startPeriod,
          endPeriod: raw.endPeriod,
          color: raw.color || PRESET_COLORS[i % PRESET_COLORS.length].value,
          credits: raw.credits,
          startWeek: raw.startWeek,
          endWeek: raw.endWeek,
          weekType: raw.weekType,
          customStart: raw.customStart,
          customEnd: raw.customEnd,
          teacher: raw.teacher,
          notes: raw.notes,
          createdAt: raw.createdAt !== undefined ? raw.createdAt : stampNow,
          scheduleUpdatedAt: raw.scheduleUpdatedAt !== undefined ? raw.scheduleUpdatedAt : 0
        },
        targetTerm.periods.length
      );
      if (clean) {
        var spDef = targetTerm.periods[clean.startPeriod - 1];
        var epDef = targetTerm.periods[clean.endPeriod - 1];
        if (clean.customStart && clean.customEnd && spDef && epDef && clean.customStart === spDef.start && clean.customEnd === epDef.end) {
          clean.customStart = '';
          clean.customEnd = '';
        }
        valid.push(clean);
      }
    }

    var addedCount = 0;
    var skippedCount = 0;
    if (isNewTerm || promotedEmptyPlaceholder || mode === 'replace') {
      targetTerm.courses = valid;
      if (mode === 'replace' && !isNewTerm) {
        targetTerm.checkins = {};
        targetTerm.makeupCheckins = {};
      }
      addedCount = valid.length;
    } else {
      if (periodsSynced) {
        cleanRedundantCourseCustomTimes(targetTerm.courses, targetTerm.periods);
      }
      var existingSigs = Object.create(null);
      for (var e = 0; e < targetTerm.courses.length; e++) {
        existingSigs[courseImportSignature(targetTerm.courses[e])] = true;
      }
      for (var j = 0; j < valid.length; j++) {
        var sig = courseImportSignature(valid[j]);
        if (existingSigs[sig]) {
          skippedCount += 1;
          continue;
        }
        existingSigs[sig] = true;
        targetTerm.courses.push(valid[j]);
        addedCount += 1;
      }
    }

    sortTermsInPlace(s.terms);

    // 4. 决定导入后激活哪个学期（默认保护正在进行中的当前学期不被打断）
    var shouldActivate = Boolean(promotedEmptyPlaceholder || opts.activateTarget || targetTerm.id === s.activeTermId);
    if (shouldActivate) {
      s.activeTermId = targetTerm.id;
    }
    applyActiveTermToTopLevel(s);
    s.periodsAutoSynced = true;
    save(s, { immediate: true });

    return {
      ok: true,
      addedCount: addedCount,
      skippedCount: skippedCount,
      totalCount: targetTerm.courses.length,
      periodsSynced: periodsSynced,
      isNewTerm: isNewTerm,
      promotedEmptyPlaceholder: promotedEmptyPlaceholder,
      switchedToTarget: s.activeTermId === targetTerm.id,
      targetTerm: cloneTermRecord(targetTerm),
      activeTerm: getActiveTerm(),
      previousTerm: previousTermSnap
    };
  }

  function setStorageErrorHandler(fn) {
    storageErrorHandler = typeof fn === 'function' ? fn : null;
  }

  function pruneCourseIdFromDateMap(dateMap, courseId) {
    if (!dateMap || typeof dateMap !== 'object') return;
    var keys = Object.keys(dateMap);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!Array.isArray(dateMap[k])) continue;
      var filtered = dateMap[k].filter(function (cid) { return cid !== courseId; });
      if (filtered.length === 0) {
        delete dateMap[k];
      } else {
        dateMap[k] = filtered;
      }
    }
  }

  function removeCourse(id) {
    var state = ensureLoaded();
    var before = state.courses.length;
    state.courses = state.courses.filter(function (c) {
      return c.id !== id;
    });
    if (state.courses.length !== before) {
      // 同步清理对应课程 ID 的孤儿打卡记录，保持成长/徽章/小结/清空口径一致
      pruneCourseIdFromDateMap(state.checkins, id);
      pruneCourseIdFromDateMap(state.makeupCheckins, id);
      save(state);
      return true;
    }
    return false;
  }

  // 查找同一天、节次与周次均重叠的课程（单周与双周同节不视为冲突）
  function findConflicts(day, startPeriod, endPeriod, excludeId, weekScope) {
    var state = ensureLoaded();
    var d = parseInt(day, 10);
    var sp = parseInt(startPeriod, 10);
    var ep = parseInt(endPeriod, 10);
    var scope = weekScope || { startWeek: 1, endWeek: 20, weekType: 'all' };
    return state.courses
      .filter(function (c) {
        if (excludeId && c.id === excludeId) return false;
        if (c.day !== d) return false;
        if (!(c.startPeriod <= ep && c.endPeriod >= sp)) return false;
        return weeksOverlap(c, scope);
      })
      .map(cloneCourse);
  }

  // 记录到课打卡或补卡（同一天按排课时段 courseId 去重，同名不同时段/教室可分别独立打卡）
  function recordCheckin(dateKey, courseId, isMakeup) {
    if (!isValidDateKey(dateKey) || !courseId) {
      return { ok: false, reason: 'invalid' };
    }
    var state = ensureLoaded();
    var targetCourse = null;
    for (var i = 0; i < state.courses.length; i++) {
      if (state.courses[i].id === courseId) {
        targetCourse = state.courses[i];
        break;
      }
    }
    if (!targetCourse) return { ok: false, reason: 'not_found' };

    var dayList = state.checkins[dateKey] || [];
    for (var j = 0; j < dayList.length; j++) {
      if (dayList[j] === courseId) {
        return { ok: false, reason: 'duplicate' };
      }
    }

    if (!state.checkins[dateKey]) state.checkins[dateKey] = [];
    state.checkins[dateKey].push(courseId);

    if (isMakeup) {
      if (!state.makeupCheckins[dateKey]) state.makeupCheckins[dateKey] = [];
      if (state.makeupCheckins[dateKey].indexOf(courseId) === -1) {
        state.makeupCheckins[dateKey].push(courseId);
      }
    }

    save(state);
    return {
      ok: true,
      dateKey: dateKey,
      courseId: courseId,
      isMakeup: Boolean(isMakeup)
    };
  }

  function loadDemo() {
    var state = ensureLoaded();
    state.courses = DEMO_COURSES.map(cloneCourse);
    state.checkins = {};
    state.makeupCheckins = {};
    save(state, { immediate: true });
    return getCourses();
  }

  function recordCanteenSpin() {
    var state = ensureLoaded();
    state.canteenSpins = Math.min(99999, (state.canteenSpins || 0) + 1);
    save(state);
    return state.canteenSpins;
  }

  // ==================== 作业、记要（当前学期）与备注（跨学期全局）CRUD 与排序 ====================
  function getUniqueCourses() {
    var state = ensureLoaded();
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < state.courses.length; i++) {
      var c = state.courses[i];
      var name = c && c.name ? c.name.trim() : '';
      if (!name || seen[name]) continue;
      seen[name] = true;
      out.push({ name: name, color: c.color || PRESET_COLORS[0].value });
    }
    return out;
  }

  function getHomeworks() {
    return (ensureLoaded().homeworks || []).map(cloneHomework);
  }

  function addHomework(input) {
    var state = ensureLoaded();
    var nowMs = getEffectiveNowMs();
    var clean = sanitizeHomework({
      id: generateHomeworkId(),
      courseName: input && input.courseName,
      courseColor: input && input.courseColor,
      content: input && input.content,
      dueAt: input && input.dueAt,
      stars: input && input.stars,
      completed: false,
      completedAt: 0,
      notified24h: false,
      notifiedOverdue: false,
      createdAt: (input && input.createdAt) || nowMs
    });
    if (!clean) return null;
    if (!Array.isArray(state.homeworks)) state.homeworks = [];
    state.homeworks.push(clean);
    save(state);
    return cloneHomework(clean);
  }

  function updateHomework(id, updates) {
    var state = ensureLoaded();
    if (!Array.isArray(state.homeworks)) return null;
    for (var i = 0; i < state.homeworks.length; i++) {
      if (state.homeworks[i].id === id) {
        var old = state.homeworks[i];
        var nextDueAt = updates.dueAt !== undefined ? updates.dueAt : old.dueAt;
        var dueChanged = sanitizeEpochMs(nextDueAt, 0) !== old.dueAt;
        var nextCompleted = updates.completed !== undefined ? Boolean(updates.completed) : old.completed;
        var merged = {
          id: old.id,
          courseName: updates.courseName !== undefined ? updates.courseName : old.courseName,
          courseColor: updates.courseColor !== undefined ? updates.courseColor : old.courseColor,
          content: updates.content !== undefined ? updates.content : old.content,
          dueAt: nextDueAt,
          stars: updates.stars !== undefined ? updates.stars : old.stars,
          completed: nextCompleted,
          completedAt: nextCompleted
            ? (updates.completedAt !== undefined ? updates.completedAt : (old.completedAt || getEffectiveNowMs()))
            : 0,
          notified24h: dueChanged ? false : (updates.notified24h !== undefined ? Boolean(updates.notified24h) : old.notified24h),
          notifiedOverdue: dueChanged ? false : (updates.notifiedOverdue !== undefined ? Boolean(updates.notifiedOverdue) : old.notifiedOverdue),
          createdAt: old.createdAt
        };
        var clean = sanitizeHomework(merged);
        if (!clean) return null;
        state.homeworks[i] = clean;
        save(state);
        return cloneHomework(clean);
      }
    }
    return null;
  }

  function toggleHomeworkCompleted(id) {
    var state = ensureLoaded();
    if (!Array.isArray(state.homeworks)) return null;
    for (var i = 0; i < state.homeworks.length; i++) {
      if (state.homeworks[i].id === id) {
        var nextDone = !state.homeworks[i].completed;
        state.homeworks[i].completed = nextDone;
        state.homeworks[i].completedAt = nextDone ? getEffectiveNowMs() : 0;
        if (!nextDone) {
          state.homeworks[i].notified24h = false;
          state.homeworks[i].notifiedOverdue = false;
        }
        save(state);
        return cloneHomework(state.homeworks[i]);
      }
    }
    return null;
  }

  function removeHomework(id) {
    var state = ensureLoaded();
    var before = (state.homeworks || []).length;
    state.homeworks = (state.homeworks || []).filter(function (h) { return h.id !== id; });
    if (state.homeworks.length !== before) {
      save(state);
      return true;
    }
    return false;
  }

  function markHomeworksNotifiedBatch(items) {
    if (!Array.isArray(items) || items.length === 0) return 0;
    var state = ensureLoaded();
    var terms = state.terms || [];
    var changedCount = 0;

    for (var m = 0; m < items.length; m++) {
      var item = items[m];
      if (!item) continue;
      var hwId = item.id || item.hwId;
      if (!hwId) continue;
      var mark24h = item.type === '24h' || Boolean(item.flags && item.flags.notified24h) || Boolean(item.notified24h);
      var markOverdue = item.type === 'overdue' || Boolean(item.flags && item.flags.notifiedOverdue) || Boolean(item.notifiedOverdue);
      if (!mark24h && !markOverdue) continue;

      var targetTerm = item.termId ? findTermById(terms, item.termId) : null;
      var searchTerms = targetTerm ? [targetTerm] : terms;
      for (var t = 0; t < searchTerms.length; t++) {
        var termObj = searchTerms[t];
        var list = (termObj && termObj.homeworks) || [];
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === hwId) {
            var itemChanged = false;
            if (mark24h && !list[i].notified24h) {
              list[i].notified24h = true;
              itemChanged = true;
            }
            if (markOverdue && !list[i].notifiedOverdue) {
              list[i].notifiedOverdue = true;
              itemChanged = true;
            }
            if (itemChanged) {
              changedCount += 1;
            }
            if (termObj.id === state.activeTermId && Array.isArray(state.homeworks) && state.homeworks !== list) {
              for (var k = 0; k < state.homeworks.length; k++) {
                if (state.homeworks[k].id === hwId) {
                  state.homeworks[k].notified24h = list[i].notified24h;
                  state.homeworks[k].notifiedOverdue = list[i].notifiedOverdue;
                }
              }
            }
          }
        }
      }
    }

    if (changedCount > 0) {
      save(state);
    }
    return changedCount;
  }

  function markHomeworkNotified(termId, hwId, flags) {
    if (!hwId || !flags) return false;
    return markHomeworksNotifiedBatch([{ id: hwId, termId: termId, flags: flags }]) > 0;
  }

  // 返回所有学期未完成作业中最早的未提醒阈值时间戳（dueAt - 24h 或 dueAt），无则返回 Infinity；按 stateVersion 缓存
  function getNextHomeworkAlertMs() {
    var state = ensureLoaded();
    if (cachedNextHwAlertVersion === stateVersion) {
      return cachedNextHwAlertMs;
    }
    var earliest = Infinity;
    var terms = Array.isArray(state.terms) && state.terms.length > 0
      ? state.terms
      : [{ homeworks: state.homeworks || [] }];
    for (var t = 0; t < terms.length; t++) {
      var hws = terms[t] && Array.isArray(terms[t].homeworks) ? terms[t].homeworks : [];
      for (var i = 0; i < hws.length; i++) {
        var hw = hws[i];
        if (!hw || hw.completed || !hw.dueAt) continue;
        if (!hw.notifiedOverdue) {
          if (hw.dueAt < earliest) earliest = hw.dueAt;
          if (!hw.notified24h) {
            var t24 = hw.dueAt - DAY_MS;
            if (t24 < earliest) earliest = t24;
          }
        }
      }
    }
    cachedNextHwAlertMs = earliest;
    cachedNextHwAlertVersion = stateVersion;
    return earliest;
  }

  function getCourseNotes() {
    return (ensureLoaded().courseNotes || []).map(cloneCourseNote);
  }

  function addCourseNote(input) {
    var state = ensureLoaded();
    var nowMs = getEffectiveNowMs();
    var clean = sanitizeCourseNote({
      id: generateCourseNoteId(),
      courseName: input && input.courseName,
      courseColor: input && input.courseColor,
      content: input && input.content,
      remindEnabled: input && input.remindEnabled,
      reminders: input && input.reminders,
      stars: input && input.stars,
      pinToToday: input && input.pinToToday,
      createdAt: (input && input.createdAt) || nowMs
    });
    if (!clean) return null;
    if (!Array.isArray(state.courseNotes)) state.courseNotes = [];
    state.courseNotes.push(clean);
    save(state);
    return cloneCourseNote(clean);
  }

  function updateCourseNote(id, updates) {
    var state = ensureLoaded();
    if (!Array.isArray(state.courseNotes)) return null;
    for (var i = 0; i < state.courseNotes.length; i++) {
      if (state.courseNotes[i].id === id) {
        var old = state.courseNotes[i];
        var clean = sanitizeCourseNote({
          id: old.id,
          courseName: updates.courseName !== undefined ? updates.courseName : old.courseName,
          courseColor: updates.courseColor !== undefined ? updates.courseColor : old.courseColor,
          content: updates.content !== undefined ? updates.content : old.content,
          remindEnabled: updates.remindEnabled !== undefined ? updates.remindEnabled : old.remindEnabled,
          reminders: updates.reminders !== undefined ? updates.reminders : old.reminders,
          stars: updates.stars !== undefined ? updates.stars : old.stars,
          pinToToday: updates.pinToToday !== undefined ? updates.pinToToday : old.pinToToday,
          createdAt: old.createdAt
        });
        if (!clean) return null;
        state.courseNotes[i] = clean;
        save(state);
        return cloneCourseNote(clean);
      }
    }
    return null;
  }

  function removeCourseNote(id) {
    var state = ensureLoaded();
    var before = (state.courseNotes || []).length;
    state.courseNotes = (state.courseNotes || []).filter(function (n) { return n.id !== id; });
    if (state.courseNotes.length !== before) {
      save(state);
      return true;
    }
    return false;
  }

  function getRemarks() {
    return (ensureLoaded().remarks || []).map(cloneRemark);
  }

  function addRemark(input) {
    var state = ensureLoaded();
    var nowMs = getEffectiveNowMs();
    var clean = sanitizeRemark({
      id: generateRemarkId(),
      content: input && input.content,
      remindEnabled: input && input.remindEnabled,
      reminders: input && input.reminders,
      stars: input && input.stars,
      pinToToday: input && input.pinToToday,
      createdAt: (input && input.createdAt) || nowMs
    });
    if (!clean) return null;
    if (!Array.isArray(state.remarks)) state.remarks = [];
    state.remarks.push(clean);
    save(state);
    return cloneRemark(clean);
  }

  function updateRemark(id, updates) {
    var state = ensureLoaded();
    if (!Array.isArray(state.remarks)) return null;
    for (var i = 0; i < state.remarks.length; i++) {
      if (state.remarks[i].id === id) {
        var old = state.remarks[i];
        var clean = sanitizeRemark({
          id: old.id,
          content: updates.content !== undefined ? updates.content : old.content,
          remindEnabled: updates.remindEnabled !== undefined ? updates.remindEnabled : old.remindEnabled,
          reminders: updates.reminders !== undefined ? updates.reminders : old.reminders,
          stars: updates.stars !== undefined ? updates.stars : old.stars,
          pinToToday: updates.pinToToday !== undefined ? updates.pinToToday : old.pinToToday,
          createdAt: old.createdAt
        });
        if (!clean) return null;
        state.remarks[i] = clean;
        save(state);
        return cloneRemark(clean);
      }
    }
    return null;
  }

  function removeRemark(id) {
    var state = ensureLoaded();
    var before = (state.remarks || []).length;
    state.remarks = (state.remarks || []).filter(function (r) { return r.id !== id; });
    if (state.remarks.length !== before) {
      save(state);
      return true;
    }
    return false;
  }

  function getPrimaryReminderTime(item, nowMs) {
    if (!item || !item.remindEnabled || !Array.isArray(item.reminders) || item.reminders.length === 0) {
      return null;
    }
    var ref = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    for (var i = 0; i < item.reminders.length; i++) {
      if (item.reminders[i] >= ref) return item.reminders[i];
    }
    return item.reminders[item.reminders.length - 1];
  }

  function compareCourseNames(aName, bName, dir) {
    var ca = (aName || '').trim();
    var cb = (bName || '').trim();
    if (ca !== cb) {
      if (!ca) return 1;
      if (!cb) return -1;
      var cmp = ca.localeCompare(cb, 'zh-CN');
      return dir === 'desc' ? -cmp : cmp;
    }
    return 0;
  }

  function compareByReminder(a, b, dir, nowMs) {
    var ta = getPrimaryReminderTime(a, nowMs);
    var tb = getPrimaryReminderTime(b, nowMs);
    var hasA = ta !== null;
    var hasB = tb !== null;
    // 无提醒时间始终排在最后
    if (hasA !== hasB) return hasA ? -1 : 1;
    if (!hasA && !hasB) {
      // 无提醒时间：按重要星数先后（高星优先），星数相同按创建时间先后（早创建优先）
      if ((a.stars || 0) !== (b.stars || 0)) return (b.stars || 0) - (a.stars || 0);
      if ((a.createdAt || 0) !== (b.createdAt || 0)) return (a.createdAt || 0) - (b.createdAt || 0);
      return String(a.id).localeCompare(String(b.id));
    }
    if (ta !== tb) return dir === 'desc' ? tb - ta : ta - tb;
    if ((a.stars || 0) !== (b.stars || 0)) return (b.stars || 0) - (a.stars || 0);
    return (a.createdAt || 0) - (b.createdAt || 0);
  }

  function sortHomeworks(list, sortKey, sortDir) {
    var key = sortKey || 'due';
    var dir = sortDir === 'desc' ? 'desc' : 'asc';
    return (Array.isArray(list) ? list.slice() : []).sort(function (a, b) {
      if (key === 'course') {
        var cc = compareCourseNames(a.courseName, b.courseName, dir);
        if (cc !== 0) return cc;
        if (a.dueAt !== b.dueAt) return a.dueAt - b.dueAt;
        if ((a.stars || 0) !== (b.stars || 0)) return (b.stars || 0) - (a.stars || 0);
        return (a.createdAt || 0) - (b.createdAt || 0);
      }
      if (key === 'stars') {
        if ((a.stars || 0) !== (b.stars || 0)) {
          return dir === 'desc' ? (b.stars || 0) - (a.stars || 0) : (a.stars || 0) - (b.stars || 0);
        }
        if (a.dueAt !== b.dueAt) return a.dueAt - b.dueAt;
        return (a.createdAt || 0) - (b.createdAt || 0);
      }
      if (key === 'created') {
        if ((a.createdAt || 0) !== (b.createdAt || 0)) {
          return dir === 'desc' ? (b.createdAt || 0) - (a.createdAt || 0) : (a.createdAt || 0) - (b.createdAt || 0);
        }
        return a.dueAt - b.dueAt;
      }
      // 默认按截止时间
      if (a.dueAt !== b.dueAt) return dir === 'desc' ? b.dueAt - a.dueAt : a.dueAt - b.dueAt;
      if ((a.stars || 0) !== (b.stars || 0)) return (b.stars || 0) - (a.stars || 0);
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
  }

  function sortCourseNotes(list, sortKey, sortDir, nowMs) {
    var key = sortKey || 'remind';
    var dir = sortDir === 'desc' ? 'desc' : 'asc';
    var refNow = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    return (Array.isArray(list) ? list.slice() : []).sort(function (a, b) {
      if (key === 'course') {
        var cc = compareCourseNames(a.courseName, b.courseName, dir);
        if (cc !== 0) return cc;
        return compareByReminder(a, b, 'asc', refNow);
      }
      if (key === 'stars') {
        if ((a.stars || 0) !== (b.stars || 0)) {
          return dir === 'desc' ? (b.stars || 0) - (a.stars || 0) : (a.stars || 0) - (b.stars || 0);
        }
        return (a.createdAt || 0) - (b.createdAt || 0);
      }
      if (key === 'created') {
        if ((a.createdAt || 0) !== (b.createdAt || 0)) {
          return dir === 'desc' ? (b.createdAt || 0) - (a.createdAt || 0) : (a.createdAt || 0) - (b.createdAt || 0);
        }
        return (b.stars || 0) - (a.stars || 0);
      }
      return compareByReminder(a, b, dir, refNow);
    });
  }

  function sortRemarks(list, sortKey, sortDir, nowMs) {
    var key = sortKey || 'remind';
    var dir = sortDir === 'desc' ? 'desc' : 'asc';
    var refNow = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    return (Array.isArray(list) ? list.slice() : []).sort(function (a, b) {
      if (key === 'stars') {
        if ((a.stars || 0) !== (b.stars || 0)) {
          return dir === 'desc' ? (b.stars || 0) - (a.stars || 0) : (a.stars || 0) - (b.stars || 0);
        }
        return (a.createdAt || 0) - (b.createdAt || 0);
      }
      if (key === 'created') {
        if ((a.createdAt || 0) !== (b.createdAt || 0)) {
          return dir === 'desc' ? (b.createdAt || 0) - (a.createdAt || 0) : (a.createdAt || 0) - (b.createdAt || 0);
        }
        return (b.stars || 0) - (a.stars || 0);
      }
      return compareByReminder(a, b, dir, refNow);
    });
  }

  function clearAll() {
    var state = ensureLoaded();
    syncActiveTermFromTopLevel(state);
    var active = findTermById(state.terms, state.activeTermId) || state.terms[0];
    state.courses = [];
    state.checkins = {};
    state.makeupCheckins = {};
    state.homeworks = [];
    state.courseNotes = [];
    state.remarks = [];
    state.coins = 0;
    state.decorations = [];
    state.studySessions = [];
    state.activeStudy = null;
    state.campusRuns = [];
    state.canteenSpins = 0;
    state.lastAutoTermId = '';
    if (active) {
      active.courses = [];
      active.checkins = {};
      active.makeupCheckins = {};
      active.homeworks = [];
      active.courseNotes = [];
      state.terms = [active];
      state.activeTermId = active.id;
    }
    save(state, { immediate: true });
    return true;
  }

  TT.store = {
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    save: save,
    batch: batch,
    getStateVersion: getStateVersion,
    getStateRef: getStateRef,
    addCourse: addCourse,
    updateCourse: updateCourse,
    importCourses: importCourses,
    importCoursesToTerm: importCoursesToTerm,
    removeCourse: removeCourse,
    getCourses: getCourses,
    getTermCatalog: getTermCatalog,
    getTermCatalogItem: getTermCatalogItem,
    findTermKeyByLabel: findTermKeyByLabel,
    suggestTermStartDate: suggestTermStartDate,
    suggestCompanionTermKey: suggestCompanionTermKey,
    getTermMeta: getTermMeta,
    getActiveTermMeta: getActiveTermMeta,
    getAdjacentTermMeta: getAdjacentTermMeta,
    getTerms: getTerms,
    getActiveTerm: getActiveTerm,
    getAdjacentTerms: getAdjacentTerms,
    findNaturalTermForDate: findNaturalTermForDate,
    resolveAutoActiveTerm: resolveAutoActiveTerm,
    switchTerm: switchTerm,
    setActiveTermMeta: setActiveTermMeta,
    deleteTerm: deleteTerm,
    getPeriods: getPeriods,
    getDefaultPeriods: getDefaultPeriods,
    setPeriods: setPeriods,
    resetPeriods: resetPeriods,
    periodsEqual: periodsEqual,
    splitClockSpanToPeriods: splitClockSpanToPeriods,
    buildPeriodsFromClockMap: buildPeriodsFromClockMap,
    derivePeriodsFromCourses: derivePeriodsFromCourses,
    getSemester: getSemester,
    setSemester: setSemester,
    sanitizeSemester: sanitizeSemester,
    getSemesterWeek: getSemesterWeek,
    getSemesterWeekMeta: getSemesterWeekMeta,
    getWeekDates: getWeekDates,
    isCourseActiveInWeek: isCourseActiveInWeek,
    weeksOverlap: weeksOverlap,
    formatWeeksLabel: formatWeeksLabel,
    getCheckins: getCheckins,
    getMakeupCheckins: getMakeupCheckins,
    getStateSnapshot: getStateSnapshot,
    getCoins: getCoins,
    getMaxCoins: getMaxCoins,
    addCoins: addCoins,
    addCoinsDetailed: addCoinsDetailed,
    spendCoins: spendCoins,
    getDecorations: getDecorations,
    addDecoration: addDecoration,
    moveDecoration: moveDecoration,
    removeDecoration: removeDecoration,
    addStudySession: addStudySession,
    getActiveStudy: getActiveStudy,
    setActiveStudy: setActiveStudy,
    getCampusRuns: getCampusRuns,
    addCampusRun: addCampusRun,
    removeCampusRun: removeCampusRun,
    getCanteenOptions: getCanteenOptions,
    setCanteenOptions: setCanteenOptions,
    getDefaultCanteenOptions: getDefaultCanteenOptions,
    recordCanteenSpin: recordCanteenSpin,
    getLastSummaryDate: getLastSummaryDate,
    setLastSummaryDate: setLastSummaryDate,
    getNickname: getNickname,
    setNickname: setNickname,
    isStorageAvailable: isStorageAvailable,
    setStorageErrorHandler: setStorageErrorHandler,
    isOnboardingSeen: isOnboardingSeen,
    setOnboardingSeen: setOnboardingSeen,
    getPresetColors: getPresetColors,
    getUniqueCourses: getUniqueCourses,
    getHomeworks: getHomeworks,
    addHomework: addHomework,
    updateHomework: updateHomework,
    toggleHomeworkCompleted: toggleHomeworkCompleted,
    removeHomework: removeHomework,
    markHomeworkNotified: markHomeworkNotified,
    markHomeworksNotifiedBatch: markHomeworksNotifiedBatch,
    getNextHomeworkAlertMs: getNextHomeworkAlertMs,
    getCourseNotes: getCourseNotes,
    addCourseNote: addCourseNote,
    updateCourseNote: updateCourseNote,
    removeCourseNote: removeCourseNote,
    getRemarks: getRemarks,
    addRemark: addRemark,
    updateRemark: updateRemark,
    removeRemark: removeRemark,
    getPrimaryReminderTime: getPrimaryReminderTime,
    sortHomeworks: sortHomeworks,
    sortCourseNotes: sortCourseNotes,
    sortRemarks: sortRemarks,
    findConflicts: findConflicts,
    recordCheckin: recordCheckin,
    loadDemo: loadDemo,
    clearAll: clearAll
  };
})(window.TT = window.TT || {});
