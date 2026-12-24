(function (TT) {
  'use strict';

  var POINTS_NORMAL = 10;
  var POINTS_MAKEUP = 5;

  var LEVELS = [
    { level: 1, minPoints: 0, label: 'Lv1', reward: '基础建筑' },
    { level: 2, minPoints: 30, label: 'Lv2', reward: '加高一层 + 暖烟囱' },
    { level: 3, minPoints: 80, label: 'Lv3', reward: '门前小花园' },
    { level: 4, minPoints: 150, label: 'Lv4', reward: '楼顶荣誉小旗' }
  ];

  function toValidDate(now) {
    if (now && typeof now.getTime === 'function' && !isNaN(now.getTime())) {
      return now;
    }
    return new Date();
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatDateKey(date) {
    var d = toValidDate(date);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseDateKey(key) {
    var parts = String(key || '').split('-');
    if (parts.length !== 3) return null;
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var d = parseInt(parts[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  function addDays(date, delta) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta, 0, 0, 0, 0);
  }

  function getDayIndex(date) {
    var d = date.getDay();
    return d === 0 ? 7 : d;
  }

  function getWeekMonday(date) {
    var d = toValidDate(date);
    var dayIdx = getDayIndex(d);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (dayIdx - 1), 0, 0, 0, 0);
  }

  function parseTimeToMinutes(hhmm) {
    if (typeof hhmm !== 'string') return null;
    var parts = hhmm.split(':');
    if (parts.length !== 2) return null;
    var h = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  function buildPeriodMinutes(periods) {
    var list = Array.isArray(periods) ? periods : [];
    var starts = new Array(list.length);
    var ends = new Array(list.length);
    for (var i = 0; i < list.length; i++) {
      starts[i] = list[i] ? parseTimeToMinutes(list[i].start) : null;
      ends[i] = list[i] ? parseTimeToMinutes(list[i].end) : null;
    }
    return { starts: starts, ends: ends };
  }

  function getCourseRangeFast(course, periodMins) {
    if (!course) return null;
    if (course.customStart && course.customEnd) {
      var cs = parseTimeToMinutes(course.customStart);
      var ce = parseTimeToMinutes(course.customEnd);
      if (cs !== null && ce !== null && ce > cs) {
        return { startMin: cs, endMin: ce };
      }
    }
    if (!periodMins || periodMins.starts.length === 0) return null;
    var sp = course.startPeriod - 1;
    var ep = course.endPeriod - 1;
    if (sp < 0 || ep < 0 || sp >= periodMins.starts.length || ep >= periodMins.ends.length) return null;
    var startMin = periodMins.starts[sp];
    var endMin = periodMins.ends[ep];
    if (startMin === null || endMin === null || endMin <= startMin) return null;
    return { startMin: startMin, endMin: endMin };
  }

  function buildCourseRangeMap(courses, periods) {
    var periodMins = buildPeriodMinutes(periods);
    var map = Object.create(null);
    var list = Array.isArray(courses) ? courses : [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c && c.id) {
        map[c.id] = getCourseRangeFast(c, periodMins);
      }
    }
    return map;
  }

  function getCourseRange(course, periods) {
    if (!course) return null;
    if (course.customStart && course.customEnd) {
      var cs = parseTimeToMinutes(course.customStart);
      var ce = parseTimeToMinutes(course.customEnd);
      if (cs !== null && ce !== null && ce > cs) {
        return { startMin: cs, endMin: ce };
      }
    }
    if (!Array.isArray(periods) || periods.length === 0) return null;
    var startP = periods[course.startPeriod - 1];
    var endP = periods[course.endPeriod - 1];
    if (!startP || !endP) return null;
    var startMin = parseTimeToMinutes(startP.start);
    var endMin = parseTimeToMinutes(endP.end);
    if (startMin === null || endMin === null || endMin <= startMin) return null;
    return { startMin: startMin, endMin: endMin };
  }

  function getWeekMetaForDate(date, sem) {
    if (!TT.store) return { inRange: true, rawWeek: 1 };
    return typeof TT.store.getSemesterWeekMeta === 'function'
      ? TT.store.getSemesterWeekMeta(date, sem)
      : TT.store.getSemesterWeek(date, sem);
  }

  function isCourseActiveOnDate(course, date, state) {
    if (!TT.store) return true;
    var sem = state && state.semester ? state.semester : null;
    var info = getWeekMetaForDate(date, sem);
    if (!info.inRange) return false;
    return TT.store.isCourseActiveInWeek(course, info.rawWeek);
  }

  var allGrowthCacheKey = '';
  var allGrowthCacheValue = null;
  var badgesCacheKey = '';
  var badgesCacheValue = null;

  function getMatchingStoreVersion(state) {
    if (!state || !TT.store) return -1;
    if (typeof TT.store.getStateRef === 'function' && typeof TT.store.getStateVersion === 'function') {
      if (state === TT.store.getStateRef()) {
        return TT.store.getStateVersion();
      }
    }
    return -1;
  }

  // 计算等级与进度信息
  function getLevelInfo(points) {
    var pts = Math.max(0, points || 0);
    var cur = LEVELS[0];
    var next = LEVELS[1];

    for (var i = 0; i < LEVELS.length; i++) {
      if (pts >= LEVELS[i].minPoints) {
        cur = LEVELS[i];
        next = LEVELS[i + 1] || null;
      }
    }

    if (!next) {
      return {
        level: cur.level,
        label: cur.label,
        points: pts,
        minPoints: cur.minPoints,
        nextPoints: null,
        progressPct: 100,
        isMax: true
      };
    }

    var span = next.minPoints - cur.minPoints;
    var pct = Math.min(100, Math.max(0, Math.round(((pts - cur.minPoints) / span) * 100)));
    return {
      level: cur.level,
      label: cur.label,
      points: pts,
      minPoints: cur.minPoints,
      nextPoints: next.minPoints,
      progressPct: pct,
      isMax: false
    };
  }

  // 构建 courseId -> course 映射（无原型链防保留字碰撞）
  function buildCourseMap(courses) {
    var map = Object.create(null);
    var list = Array.isArray(courses) ? courses : [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id) {
        map[list[i].id] = list[i];
      }
    }
    return map;
  }

  // 判断某场排课是否在课程创建或排课调整生效之前就已结束（快速版本，复用预解析的课程时间段）
  function isSlotBeforeCourseCreationFast(course, year, month, day, rng, refNowMs) {
    if (!course) return false;
    var createdAt = course.createdAt > 0 ? course.createdAt : 0;
    var schedUpdatedAt = course.scheduleUpdatedAt > 0 ? course.scheduleUpdatedAt : 0;
    if (!createdAt && !schedUpdatedAt) return false;
    var endMin = rng ? rng.endMin : 23 * 60 + 59;
    var slotEndMs = new Date(
      year,
      month,
      day,
      Math.floor(endMin / 60),
      endMin % 60,
      0,
      0
    ).getTime();
    if (schedUpdatedAt > 0 && slotEndMs <= schedUpdatedAt) return true;
    if (createdAt > 0 && createdAt <= refNowMs && slotEndMs <= createdAt) return true;
    return false;
  }

  // 判断某场排课是否在课程创建或排课调整生效之前就已结束（避免中途加课或修改上课星期/时间被误判为历史缺勤/生杂草）
  function isSlotBeforeCourseCreation(course, slotDate, periods, nowDate) {
    if (!course) return false;
    var createdAt = course.createdAt > 0 ? course.createdAt : 0;
    var schedUpdatedAt = course.scheduleUpdatedAt > 0 ? course.scheduleUpdatedAt : 0;
    if (!createdAt && !schedUpdatedAt) return false;
    var rng = getCourseRange(course, periods);
    var refNowMs = nowDate ? nowDate.getTime() : Date.now();
    return isSlotBeforeCourseCreationFast(
      course,
      slotDate.getFullYear(),
      slotDate.getMonth(),
      slotDate.getDate(),
      rng,
      refNowMs
    );
  }

  // 判断某天某节排课时段是否已打卡（按 course.id 精准匹配，同名不同时段/教室互不串态）
  function getCheckinStateForCourse(state, dateKey, course) {
    if (!state || !course || !course.id) return { checked: false, isMakeup: false };
    var checkins = state.checkins || {};
    var makeups = state.makeupCheckins || {};
    var dayList = checkins[dateKey] || [];
    if (dayList.length === 0) return { checked: false, isMakeup: false };

    var makeupDayList = makeups[dateKey] || [];
    for (var i = 0; i < dayList.length; i++) {
      var id = dayList[i];
      if (id === course.id) {
        return { checked: true, isMakeup: makeupDayList.indexOf(id) !== -1 };
      }
    }
    return { checked: false, isMakeup: false };
  }

  // 判断某天指定排课时段（courseId）是否有打卡记录
  function hasCourseSlotCheckinOnDate(state, dateKey, courseId) {
    if (!state || !courseId) return false;
    var dayList = (state.checkins && state.checkins[dateKey]) || [];
    return dayList.indexOf(courseId) !== -1;
  }

  // 判断某天指定课程名是否有打卡记录
  function hasCourseNameCheckinOnDate(state, courseMap, dateKey, courseName) {
    var dayList = (state.checkins && state.checkins[dateKey]) || [];
    for (var i = 0; i < dayList.length; i++) {
      var c = courseMap[dayList[i]];
      if (c && c.name && c.name.trim() === courseName) {
        return true;
      }
    }
    return false;
  }

  // 检查当前时刻是否处于「可打卡窗口」（上课时段或课前 10 分钟内；支持复用已计算的 walker status）
  function getActiveCheckinTarget(now, state, precomputedStatus) {
    if (!state || (!precomputedStatus && !TT.walker)) return null;
    var date = toValidDate(now);
    var status = precomputedStatus || TT.walker.getStatus(date, state);
    var eligible =
      (status.type === 'in_class' && status.course) ||
      (status.type === 'before_class' && status.course && status.minutesToNext <= 10);

    if (!eligible) return null;

    var dateKey = formatDateKey(date);
    var checkInfo = getCheckinStateForCourse(state, dateKey, status.course);

    // 若当前上课时段已打卡，且下一节（含同名连堂不同时段）已进入课前 10 分钟窗口且未打卡，则自动切换至下一节打卡
    if (
      status.type === 'in_class' &&
      checkInfo.checked &&
      status.nextCourse &&
      status.nextCourseIsToday &&
      status.nextCourse.id !== status.course.id &&
      typeof status.minutesToNext === 'number' &&
      status.minutesToNext <= 10
    ) {
      var nextCheckInfo = getCheckinStateForCourse(state, dateKey, status.nextCourse);
      if (!nextCheckInfo.checked) {
        return {
          course: status.nextCourse,
          dateKey: dateKey,
          checked: false,
          isMakeup: false,
          statusType: 'before_class'
        };
      }
    }

    return {
      course: status.course,
      dateKey: dateKey,
      checked: checkInfo.checked,
      isMakeup: checkInfo.isMakeup,
      statusType: status.type
    };
  }

  // 计算今日视图单条课程的打卡/补卡状态
  function getCourseTodayCheckinStatus(course, now, state) {
    var date = toValidDate(now);
    var dateKey = formatDateKey(date);
    var checkInfo = getCheckinStateForCourse(state, dateKey, course);
    if (checkInfo.checked) {
      return { state: 'checked', isMakeup: checkInfo.isMakeup, dateKey: dateKey };
    }

    var periods = (state && state.periods) || [];
    var range = getCourseRange(course, periods);
    if (!range) {
      return { state: 'upcoming', isMakeup: false, dateKey: dateKey };
    }

    var nowMin = date.getHours() * 60 + date.getMinutes();
    if (nowMin >= range.startMin - 10 && nowMin < range.endMin) {
      return { state: 'can_checkin', isMakeup: false, dateKey: dateKey };
    }
    if (nowMin >= range.endMin) {
      return { state: 'can_makeup', isMakeup: false, dateKey: dateKey };
    }
    return { state: 'upcoming', isMakeup: false, dateKey: dateKey };
  }

  // 获取全部有效打卡记录中最早的日期（过滤已删孤儿课程 ID，避免新用户首次打卡前生出杂草）
  function getEarliestCheckinDate(state, courseMap) {
    var checkins = (state && state.checkins) || {};
    var keys = Object.keys(checkins).sort();
    for (var i = 0; i < keys.length; i++) {
      var list = checkins[keys[i]];
      if (!Array.isArray(list) || list.length === 0) continue;
      var hasValid = false;
      for (var j = 0; j < list.length; j++) {
        if (!courseMap || courseMap[list[j]]) {
          hasValid = true;
          break;
        }
      }
      if (hasValid) {
        var parsed = parseDateKey(keys[i]);
        if (parsed) return parsed;
      }
    }
    return null;
  }

  function computePassedSlotKey(courses, courseRangeMap, todayDayIdx, nowMin, refNowMs) {
    var passedParts = [];
    var futureCreated = [];
    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (!c || !c.id) continue;
      if (c.day === todayDayIdx) {
        var rng = courseRangeMap[c.id];
        passedParts.push(rng && nowMin >= rng.endMin ? '1' : '0');
      }
      if (c.createdAt > 0 && c.createdAt > refNowMs) {
        futureCreated.push(i);
      }
    }
    var base = passedParts.join('');
    return futureCreated.length > 0 ? base + '|f:' + futureCreated.join(',') : base;
  }

  function sortBuildingDaySlots(list, courseRangeMap) {
    if (list.length <= 1) return;
    list.sort(function (a, b) {
      var ra = courseRangeMap[a.id];
      var rb = courseRangeMap[b.id];
      var sa = ra ? ra.startMin : (a.startPeriod || 0) * 60;
      var sb = rb ? rb.startMin : (b.startPeriod || 0) * 60;
      if (sa !== sb) return sa - sb;
      if (a.startPeriod !== b.startPeriod) return a.startPeriod - b.startPeriod;
      if (a.endPeriod !== b.endPeriod) return a.endPeriod - b.endPeriod;
      return String(a.id).localeCompare(String(b.id));
    });
  }

  // 单趟汇总小镇所有课程建筑的成长状态映射表（无原型链防保留字碰撞；按 stateVersion + dateKey + passedSlotKey 记忆化）
  function getAllBuildingGrowth(state, now) {
    var date = toValidDate(now);
    var courses = (state && state.courses) || [];
    var periods = (state && state.periods) || [];
    var checkins = (state && state.checkins) || {};
    var makeups = (state && state.makeupCheckins) || {};
    var sem = state && state.semester ? state.semester : null;

    var todayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
    var todayKey = formatDateKey(todayStart);
    var todayDayIdx = getDayIndex(todayStart);
    var nowMin = date.getHours() * 60 + date.getMinutes();
    var refNowMs = date.getTime();
    var storeVer = getMatchingStoreVersion(state);
    var courseRangeMap = buildCourseRangeMap(courses, periods);
    var cacheKey = '';

    if (storeVer !== -1) {
      var passedSlotKey = computePassedSlotKey(courses, courseRangeMap, todayDayIdx, nowMin, refNowMs);
      cacheKey = storeVer + '|' + todayKey + '|' + passedSlotKey;
      if (allGrowthCacheValue && allGrowthCacheKey === cacheKey) {
        return allGrowthCacheValue;
      }
    }

    var result = Object.create(null);
    if (courses.length === 0) {
      if (storeVer !== -1) {
        allGrowthCacheKey = cacheKey;
        allGrowthCacheValue = result;
      }
      return result;
    }

    // 1. 单趟构建 courseMap、按建筑名分桶并按星期预排序
    var courseMap = Object.create(null);
    var buildingList = [];
    var buildingByName = Object.create(null);

    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (!c) continue;
      if (c.id) courseMap[c.id] = c;
      if (!c.name) continue;
      var nameKey = c.name.trim();
      if (!nameKey) continue;
      var bRec = buildingByName[nameKey];
      if (!bRec) {
        bRec = {
          courseName: nameKey,
          points: 0,
          attendCount: 0,
          makeupCount: 0,
          consecutiveMisses: 0,
          slotsByDay: [null, [], [], [], [], [], [], []]
        };
        buildingByName[nameKey] = bRec;
        buildingList.push(bRec);
      }
      if (c.day >= 1 && c.day <= 7) {
        bRec.slotsByDay[c.day].push(c);
      }
    }

    for (var bi = 0; bi < buildingList.length; bi++) {
      var bDays = buildingList[bi].slotsByDay;
      for (var dIdx = 1; dIdx <= 7; dIdx++) {
        sortBuildingDaySlots(bDays[dIdx], courseRangeMap);
      }
    }

    // 2. 单次排序 checkins 日期键，一趟累加全部建筑积分/到课数并顺带定位最早有效打卡日
    var dateKeys = Object.keys(checkins).sort();
    var earliestCheckin = null;

    for (var k = 0; k < dateKeys.length; k++) {
      var dk = dateKeys[k];
      var dayIds = checkins[dk];
      if (!Array.isArray(dayIds) || dayIds.length === 0) continue;
      var makeupIds = makeups[dk];
      var hasMakeups = Array.isArray(makeupIds) && makeupIds.length > 0;
      var seenIds = Object.create(null);

      for (var j = 0; j < dayIds.length; j++) {
        var cid = dayIds[j];
        if (!cid) continue;
        var courseObj = courseMap[cid];
        if (!courseObj) continue;
        if (!earliestCheckin) {
          var parsedEarliest = parseDateKey(dk);
          if (parsedEarliest) earliestCheckin = parsedEarliest;
        }
        if (seenIds[cid]) continue;
        var cName = courseObj.name ? courseObj.name.trim() : '';
        var targetB = cName ? buildingByName[cName] : null;
        if (!targetB) continue;
        seenIds[cid] = true;
        targetB.attendCount += 1;
        if (hasMakeups && makeupIds.indexOf(cid) !== -1) {
          targetB.makeupCount += 1;
          targetB.points += POINTS_MAKEUP;
        } else {
          targetB.points += POINTS_NORMAL;
        }
      }
    }

    // 3. 共享最多 29 天的日期/周次/打卡查询表，统一计算所有建筑连续缺勤数
    if (earliestCheckin && earliestCheckin <= todayStart) {
      var minLookback = addDays(todayStart, -28);
      var scanStart = earliestCheckin < minLookback ? minLookback : earliestCheckin;
      var daysTable = [];
      var todayMs = todayStart.getTime();

      for (var cur = new Date(scanStart.getTime()); cur <= todayStart; cur = addDays(cur, 1)) {
        var curKey = formatDateKey(cur);
        var weekInfo = getWeekMetaForDate(cur, sem);
        var dayList = checkins[curKey];
        var checkedIds = null;
        var checkedNames = null;
        if (Array.isArray(dayList) && dayList.length > 0) {
          checkedIds = Object.create(null);
          checkedNames = Object.create(null);
          for (var di = 0; di < dayList.length; di++) {
            var dcid = dayList[di];
            if (!dcid) continue;
            checkedIds[dcid] = true;
            var dcObj = courseMap[dcid];
            if (dcObj && dcObj.name) {
              var dcn = dcObj.name.trim();
              if (dcn) checkedNames[dcn] = true;
            }
          }
        }
        daysTable.push({
          year: cur.getFullYear(),
          month: cur.getMonth(),
          day: cur.getDate(),
          dayIdx: getDayIndex(cur),
          isToday: cur.getTime() === todayMs,
          inRange: Boolean(weekInfo.inRange),
          rawWeek: weekInfo.rawWeek,
          checkedIds: checkedIds,
          checkedNames: checkedNames
        });
      }

      var hasStore = Boolean(TT.store);
      for (var bIdx = 0; bIdx < buildingList.length; bIdx++) {
        var bItem = buildingList[bIdx];
        var misses = 0;

        for (var dt = 0; dt < daysTable.length; dt++) {
          var dayEntry = daysTable[dt];
          var candSlots = bItem.slotsByDay[dayEntry.dayIdx];
          var hasActiveSlot = false;

          if (candSlots.length > 0 && dayEntry.inRange) {
            for (var s = 0; s < candSlots.length; s++) {
              var slot = candSlots[s];
              if (hasStore && !TT.store.isCourseActiveInWeek(slot, dayEntry.rawWeek)) continue;
              hasActiveSlot = true;

              if (dayEntry.checkedIds && dayEntry.checkedIds[slot.id]) {
                misses = 0;
                continue;
              }
              var rng = courseRangeMap[slot.id];
              if (isSlotBeforeCourseCreationFast(slot, dayEntry.year, dayEntry.month, dayEntry.day, rng, refNowMs)) {
                continue;
              }
              if (!dayEntry.isToday) {
                misses += 1;
                continue;
              }
              if (rng && nowMin >= rng.endMin) {
                misses += 1;
              }
            }
          }

          if (!hasActiveSlot) {
            if (dayEntry.checkedNames && dayEntry.checkedNames[bItem.courseName]) {
              misses = 0;
            }
          }
        }
        bItem.consecutiveMisses = misses;
      }
    }

    for (var r = 0; r < buildingList.length; r++) {
      var rec = buildingList[r];
      var hasWeeds = rec.consecutiveMisses >= 2;
      result[rec.courseName] = {
        courseName: rec.courseName,
        points: rec.points,
        attendCount: rec.attendCount,
        makeupCount: rec.makeupCount,
        levelInfo: getLevelInfo(rec.points),
        consecutiveMisses: rec.consecutiveMisses,
        hasWeeds: hasWeeds,
        gentleNote: hasWeeds ? '它有点想你了，下次到课就会重新焕发光彩哦' : ''
      };
    }

    if (storeVer !== -1) {
      allGrowthCacheKey = cacheKey;
      allGrowthCacheValue = result;
    }
    return result;
  }

  // 计算单栋课程建筑的成长值、等级、累计到课数与杂草状态（命中全量缓存时 O(1) 返回）
  function getBuildingGrowth(courseName, state, now) {
    var nameKey = String(courseName || '').trim();
    if (nameKey && getMatchingStoreVersion(state) !== -1) {
      var allMap = getAllBuildingGrowth(state, now);
      if (allMap[nameKey]) {
        return allMap[nameKey];
      }
    }

    var date = toValidDate(now);
    var courses = (state && state.courses) || [];
    var periods = (state && state.periods) || [];
    var checkins = (state && state.checkins) || {};
    var makeups = (state && state.makeupCheckins) || {};
    var sem = state && state.semester ? state.semester : null;
    var courseMap = buildCourseMap(courses);
    var courseRangeMap = buildCourseRangeMap(courses, periods);

    // 1. 累计成长值与到课次数（同名课程聚合到同一栋教学楼，同日不同排课时段按 courseId 各自独立计分）
    var points = 0;
    var attendCount = 0;
    var makeupCount = 0;
    var dateKeys = Object.keys(checkins).sort();
    var earliestCheckin = null;

    for (var i = 0; i < dateKeys.length; i++) {
      var dk = dateKeys[i];
      var dayIds = checkins[dk] || [];
      var makeupIds = makeups[dk] || [];
      var hasMakeups = makeupIds.length > 0;
      var seenIds = Object.create(null);

      for (var j = 0; j < dayIds.length; j++) {
        var cid = dayIds[j];
        if (!cid) continue;
        var c = courseMap[cid];
        if (!c) continue;
        if (!earliestCheckin) {
          var parsedFirst = parseDateKey(dk);
          if (parsedFirst) earliestCheckin = parsedFirst;
        }
        if (seenIds[cid]) continue;
        if (c.name && c.name.trim() === nameKey) {
          seenIds[cid] = true;
          attendCount += 1;
          if (hasMakeups && makeupIds.indexOf(cid) !== -1) {
            makeupCount += 1;
            points += POINTS_MAKEUP;
          } else {
            points += POINTS_NORMAL;
          }
        }
      }
    }

    // 2. 连续缺勤检测（从未打卡的新用户不生杂草；仅从首次有效打卡日起算，最多回看 28 天；按每节排课时段顺次判定）
    var slotsByDay = [null, [], [], [], [], [], [], []];
    var matchCount = 0;
    for (var ci = 0; ci < courses.length; ci++) {
      var mc = courses[ci];
      if (mc && mc.name && mc.name.trim() === nameKey && mc.day >= 1 && mc.day <= 7) {
        slotsByDay[mc.day].push(mc);
        matchCount += 1;
      }
    }
    for (var wd = 1; wd <= 7; wd++) {
      sortBuildingDaySlots(slotsByDay[wd], courseRangeMap);
    }

    var todayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
    var nowMin = date.getHours() * 60 + date.getMinutes();
    var refNowMs = date.getTime();
    var minLookback = addDays(todayStart, -28);
    var hasStore = Boolean(TT.store);

    var consecutiveMisses = 0;
    if (matchCount > 0 && earliestCheckin && earliestCheckin <= todayStart) {
      var scanStart = earliestCheckin < minLookback ? minLookback : earliestCheckin;
      var todayMs = todayStart.getTime();
      for (var cur = new Date(scanStart.getTime()); cur <= todayStart; cur = addDays(cur, 1)) {
        var curKey = formatDateKey(cur);
        var curDayIdx = getDayIndex(cur);
        var isToday = cur.getTime() === todayMs;
        var candSlots = slotsByDay[curDayIdx];
        var hasActiveSlot = false;

        if (candSlots.length > 0) {
          var weekInfo = getWeekMetaForDate(cur, sem);
          if (weekInfo.inRange) {
            for (var ds = 0; ds < candSlots.length; ds++) {
              var slot = candSlots[ds];
              if (hasStore && !TT.store.isCourseActiveInWeek(slot, weekInfo.rawWeek)) continue;
              hasActiveSlot = true;
              if (hasCourseSlotCheckinOnDate(state, curKey, slot.id)) {
                consecutiveMisses = 0;
                continue;
              }
              var rng = courseRangeMap[slot.id];
              if (isSlotBeforeCourseCreationFast(slot, cur.getFullYear(), cur.getMonth(), cur.getDate(), rng, refNowMs)) continue;
              if (!isToday) {
                consecutiveMisses += 1;
                continue;
              }
              if (rng && nowMin >= rng.endMin) {
                consecutiveMisses += 1;
              }
            }
          }
        }

        if (!hasActiveSlot) {
          if (hasCourseNameCheckinOnDate(state, courseMap, curKey, nameKey)) {
            consecutiveMisses = 0;
          }
        }
      }
    }

    var hasWeeds = consecutiveMisses >= 2;
    return {
      courseName: nameKey,
      points: points,
      attendCount: attendCount,
      makeupCount: makeupCount,
      levelInfo: getLevelInfo(points),
      consecutiveMisses: consecutiveMisses,
      hasWeeds: hasWeeds,
      gentleNote: hasWeeds ? '它有点想你了，下次到课就会重新焕发光彩哦' : ''
    };
  }

  // 计算本周天气（按本周已结束课程的到课打卡率：>=80% 晴，50-79% 多云，<50% 小雨，无课默认晴）
  function getWeeklyWeather(now, state) {
    var date = toValidDate(now);
    var courses = (state && state.courses) || [];
    var periods = (state && state.periods) || [];
    if (courses.length === 0) {
      return { type: 'sunny', label: '晴天', icon: '☀️', rate: null, attended: 0, totalEnded: 0 };
    }

    var todayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
    var todayMs = todayStart.getTime();
    var nowMin = date.getHours() * 60 + date.getMinutes();
    var refNowMs = date.getTime();
    var weekMon = getWeekMonday(date);
    var sem = state && state.semester ? state.semester : null;
    var weekMeta = getWeekMetaForDate(weekMon, sem);
    if (!weekMeta.inRange) {
      return { type: 'sunny', label: '晴天', icon: '☀️', rate: null, attended: 0, totalEnded: 0 };
    }

    var courseRangeMap = buildCourseRangeMap(courses, periods);
    var hasStore = Boolean(TT.store);
    var slotsByDay = [null, [], [], [], [], [], [], []];
    for (var ci = 0; ci < courses.length; ci++) {
      var cc = courses[ci];
      if (cc && cc.id && cc.name && cc.day >= 1 && cc.day <= 7) {
        if (!hasStore || TT.store.isCourseActiveInWeek(cc, weekMeta.rawWeek)) {
          slotsByDay[cc.day].push(cc);
        }
      }
    }

    var totalEnded = 0;
    var attended = 0;

    for (var cur = new Date(weekMon.getTime()); cur <= todayStart; cur = addDays(cur, 1)) {
      var curKey = formatDateKey(cur);
      var curDayIdx = getDayIndex(cur);
      var isToday = cur.getTime() === todayMs;
      var dayCourses = slotsByDay[curDayIdx];
      if (dayCourses.length === 0) continue;

      // 按每日实际有效排课时段（course.id）逐节统计到课率，排除课程创建/改排课前已结束且未打卡的历史时段
      for (var i = 0; i < dayCourses.length; i++) {
        var c = dayCourses[i];
        var checkedSlot = hasCourseSlotCheckinOnDate(state, curKey, c.id);
        var rng = courseRangeMap[c.id];
        if (isSlotBeforeCourseCreationFast(c, cur.getFullYear(), cur.getMonth(), cur.getDate(), rng, refNowMs) && !checkedSlot) {
          continue;
        }

        var ended = !isToday;
        if (isToday) {
          ended = Boolean(rng && nowMin >= rng.endMin);
        }

        if (ended) {
          totalEnded += 1;
          if (checkedSlot) {
            attended += 1;
          }
        }
      }
    }

    if (totalEnded === 0) {
      return { type: 'sunny', label: '晴天', icon: '☀️', rate: null, attended: 0, totalEnded: 0 };
    }

    var rate = attended / totalEnded;
    if (rate >= 0.8) {
      return { type: 'sunny', label: '晴天', icon: '☀️', rate: rate, attended: attended, totalEnded: totalEnded };
    }
    if (rate >= 0.5) {
      return { type: 'cloudy', label: '多云', icon: '⛅', rate: rate, attended: attended, totalEnded: totalEnded };
    }
    return { type: 'rainy', label: '小雨', icon: '🌦️', rate: rate, attended: attended, totalEnded: totalEnded };
  }

  // 计算最大连续打卡自然日数（按当前有效课程过滤，避免已删孤儿记录失真）
  function getMaxStreakDays(checkins, courseMap) {
    var validDates = Object.keys(checkins || {})
      .filter(function (k) {
        var list = checkins[k];
        if (!Array.isArray(list) || list.length === 0) return false;
        if (!courseMap) return true;
        for (var i = 0; i < list.length; i++) {
          if (courseMap[list[i]]) return true;
        }
        return false;
      })
      .sort();

    if (validDates.length === 0) return 0;
    var best = 1;
    var cur = 1;
    for (var i = 1; i < validDates.length; i++) {
      var prev = parseDateKey(validDates[i - 1]);
      var next = parseDateKey(validDates[i]);
      if (prev && next && Math.round((next - prev) / 86400000) === 1) {
        cur += 1;
        if (cur > best) best = cur;
      } else {
        cur = 1;
      }
    }
    return best;
  }

  // 统计达成「全勤一周」的自然周数量（任一自然周内该周实际有效的全部排课时段均完成打卡，兼容单双周与周次范围）
  function countFullWeeks(state, now, precomputedRangeMap) {
    var courses = (state && state.courses) || [];
    if (courses.length === 0) return { count: 0, bestAttended: 0, bestTotal: 0 };

    var periods = (state && state.periods) || [];
    var sem = state && state.semester ? state.semester : null;
    var nowDate = toValidDate(now);
    var refNowMs = nowDate.getTime();
    var checkins = state.checkins || {};
    var courseRangeMap = precomputedRangeMap || buildCourseRangeMap(courses, periods);
    var hasStore = Boolean(TT.store);

    var slotsByDay = [null, [], [], [], [], [], [], []];
    for (var ci = 0; ci < courses.length; ci++) {
      var cc = courses[ci];
      if (cc && cc.id && cc.name && cc.day >= 1 && cc.day <= 7) {
        slotsByDay[cc.day].push(cc);
      }
    }

    var candidateMondays = Object.create(null);
    var curMon = getWeekMonday(nowDate);
    candidateMondays[formatDateKey(curMon)] = curMon;

    var allDates = Object.keys(checkins);
    for (var k = 0; k < allDates.length; k++) {
      var dt = parseDateKey(allDates[k]);
      if (dt) {
        var mon = getWeekMonday(dt);
        candidateMondays[formatDateKey(mon)] = mon;
      }
    }

    var fullWeekCount = 0;
    var bestAttended = 0;
    var bestTotal = 0;
    var monKeys = Object.keys(candidateMondays);
    for (var m = 0; m < monKeys.length; m++) {
      var weekStart = candidateMondays[monKeys[m]];
      var monMeta = getWeekMetaForDate(weekStart, sem);
      if (!monMeta.inRange) continue;

      var weekExpected = 0;
      var weekAttended = 0;

      for (var offset = 0; offset < 7; offset++) {
        var dayIdx = offset + 1;
        var dayCandidates = slotsByDay[dayIdx];
        if (dayCandidates.length === 0) continue;

        var dayDate = offset === 0 ? weekStart : addDays(weekStart, offset);
        var dayKey = formatDateKey(dayDate);
        var dayY = dayDate.getFullYear();
        var dayM = dayDate.getMonth();
        var dayD = dayDate.getDate();
        var dayCheckList = checkins[dayKey];
        var hasDayCheck = Array.isArray(dayCheckList) && dayCheckList.length > 0;
        var seenExpected = Object.create(null);

        for (var i = 0; i < dayCandidates.length; i++) {
          var c = dayCandidates[i];
          if (seenExpected[c.id]) continue;
          if (hasStore && !TT.store.isCourseActiveInWeek(c, monMeta.rawWeek)) continue;
          var isChecked = hasDayCheck && dayCheckList.indexOf(c.id) !== -1;
          if (!isChecked && isSlotBeforeCourseCreationFast(c, dayY, dayM, dayD, courseRangeMap[c.id], refNowMs)) {
            continue;
          }
          seenExpected[c.id] = true;
          weekExpected += 1;
          if (isChecked) {
            weekAttended += 1;
          }
        }
      }

      if (weekExpected > 0) {
        if (weekAttended >= weekExpected) {
          fullWeekCount += 1;
        } else if (weekAttended > bestAttended || (weekAttended === bestAttended && bestTotal === 0)) {
          bestAttended = weekAttended;
          bestTotal = weekExpected;
        }
      }
    }

    return { count: fullWeekCount, bestAttended: bestAttended, bestTotal: bestTotal };
  }

  var BADGE_TIERS = [
    { level: 0, key: 'locked', label: '未解锁', shortLabel: '未解锁' },
    { level: 1, key: 'bronze', label: '铜牌 Lv1', shortLabel: '铜牌' },
    { level: 2, key: 'silver', label: '银牌 Lv2', shortLabel: '银牌' },
    { level: 3, key: 'gold', label: '金牌 Lv3', shortLabel: '金牌' },
    { level: 4, key: 'radiant', label: '璀璨 MAX', shortLabel: '璀璨' }
  ];

  function formatBadgeNum(val, decimals) {
    if (decimals && decimals > 0) {
      return Number(val || 0).toFixed(decimals).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    }
    return String(Math.floor(val || 0));
  }

  function buildTieredBadge(def) {
    var value = typeof def.value === 'number' && isFinite(def.value) ? Math.max(0, def.value) : 0;
    var thresholds = def.thresholds || [1, 5, 15, 30];
    var level = 0;
    for (var i = 0; i < thresholds.length; i++) {
      if (value >= thresholds[i]) level = i + 1;
    }
    var tier = BADGE_TIERS[level] || BADGE_TIERS[0];
    var isMax = level >= thresholds.length;
    var prevGoal = level > 0 ? thresholds[level - 1] : 0;
    var nextTarget = isMax ? thresholds[thresholds.length - 1] : thresholds[level];
    var nextTier = isMax ? null : BADGE_TIERS[level + 1];

    var progressPct = 100;
    if (!isMax) {
      var span = Math.max(0.0001, nextTarget - prevGoal);
      progressPct = Math.max(0, Math.min(100, Math.round(((value - prevGoal) / span) * 100)));
    }

    var unit = def.unit || '';
    var dec = def.decimals || 0;
    var valStr = formatBadgeNum(value, dec);
    var nextStr = formatBadgeNum(nextTarget, dec);
    var progressText;
    if (def.customProgressText) {
      progressText = def.customProgressText(value, level, nextTarget, nextTier);
    } else if (isMax) {
      progressText = '已满级 ✨ 累计 ' + valStr + ' ' + unit;
    } else if (level === 0) {
      progressText = '进度：' + valStr + ' / ' + nextStr + ' ' + unit + '（解锁铜牌）';
    } else {
      progressText = '进度：' + valStr + ' / ' + nextStr + ' ' + unit + '（升至' + nextTier.shortLabel + '）';
    }

    return {
      id: def.id,
      name: def.name,
      icon: def.icon,
      category: def.category || '校园',
      desc: def.desc,
      value: value,
      unit: unit,
      thresholds: thresholds,
      level: level,
      maxLevel: thresholds.length,
      tierKey: tier.key,
      tierLabel: tier.label,
      tierShort: tier.shortLabel,
      unlocked: level >= 1,
      isMax: isMax,
      nextTarget: nextTarget,
      progressPct: progressPct,
      progressText: progressText,
      tierGuide: thresholds.join(' / ') + (unit ? ' ' + unit : '')
    };
  }

  // 评估 15 枚可升级成长勋章（4 阶：铜牌 Lv1 / 银牌 Lv2 / 金牌 Lv3 / 璀璨 MAX；多学期存档时跨学期累计保留进度；按 stateVersion + dateKey 记忆化）
  function getBadges(state, now) {
    var safeState = state || { courses: [], periods: [], checkins: {}, makeupCheckins: {} };
    var nowDate = toValidDate(now);
    var refNowMs = nowDate.getTime();
    var dateKey = formatDateKey(nowDate);
    var storeVer = getMatchingStoreVersion(state);
    var cacheKey = storeVer !== -1 ? storeVer + '|' + dateKey : '';
    if (cacheKey && badgesCacheValue && badgesCacheKey === cacheKey) {
      return badgesCacheValue.slice();
    }

    var termStates = [];
    if (Array.isArray(safeState.terms) && safeState.terms.length > 0) {
      for (var ti = 0; ti < safeState.terms.length; ti++) {
        var tItem = safeState.terms[ti];
        if (!tItem) continue;
        termStates.push({
          courses: tItem.courses || [],
          periods: tItem.periods || safeState.periods || [],
          semester: tItem.semester || safeState.semester,
          checkins: tItem.checkins || {},
          makeupCheckins: tItem.makeupCheckins || {}
        });
      }
    }
    if (termStates.length === 0) {
      termStates.push({
        courses: safeState.courses || [],
        periods: safeState.periods || [],
        semester: safeState.semester,
        checkins: safeState.checkins || {},
        makeupCheckins: safeState.makeupCheckins || {}
      });
    }

    var totalCheckins = 0;
    var onTimeCheckins = 0;
    var earlyBirdCount = 0;
    var nightOwlCount = 0;
    var mergedCheckins = {};
    var mergedCourseMap = Object.create(null);
    var totalFullWeeks = 0;
    var bestFullAttended = 0;
    var bestFullTotal = 0;
    var uniqueCourseNames = Object.create(null);
    var uniqueCourseCount = 0;
    var totalBuildingUpgrades = 0;
    var hasFutureCreatedCourse = false;

    for (var ts = 0; ts < termStates.length; ts++) {
      var tState = termStates[ts];
      var courses = tState.courses;
      var periods = tState.periods;
      var checkins = tState.checkins;
      var makeupCheckins = tState.makeupCheckins;
      var courseMap = buildCourseMap(courses);
      var courseRangeMap = buildCourseRangeMap(courses, periods);
      var termBuildingPoints = Object.create(null);

      var dateKeys = Object.keys(checkins);
      for (var i = 0; i < dateKeys.length; i++) {
        var dk = dateKeys[i];
        var dayIds = checkins[dk] || [];
        var dayMakeups = makeupCheckins[dk] || [];
        var hasDayMakeups = dayMakeups.length > 0;
        var seenIds = Object.create(null);
        for (var j = 0; j < dayIds.length; j++) {
          var cid = dayIds[j];
          var c = courseMap[cid];
          if (!c) continue;
          totalCheckins += 1;
          if (!mergedCheckins[dk]) mergedCheckins[dk] = [];
          if (mergedCheckins[dk].indexOf(cid) === -1) mergedCheckins[dk].push(cid);
          mergedCourseMap[cid] = c;
          var isMakeup = hasDayMakeups && dayMakeups.indexOf(cid) !== -1;
          if (!isMakeup) {
            onTimeCheckins += 1;
          }
          var rng = courseRangeMap[cid];
          var isEightAM = rng ? rng.startMin <= 8 * 60 + 10 : c.startPeriod === 1;
          var isEvening = rng ? rng.startMin >= 18 * 60 : c.startPeriod >= 9;
          if (isEightAM) earlyBirdCount += 1;
          if (isEvening) nightOwlCount += 1;

          // 按日 courseId 去重累加同名建筑成长值（与 getBuildingGrowth 计分规则严格一致）
          if (cid && !seenIds[cid]) {
            seenIds[cid] = true;
            var bName = c.name ? c.name.trim() : '';
            if (bName) {
              termBuildingPoints[bName] = (termBuildingPoints[bName] || 0) + (isMakeup ? POINTS_MAKEUP : POINTS_NORMAL);
            }
          }
        }
      }

      var fw = countFullWeeks(tState, nowDate, courseRangeMap);
      totalFullWeeks += fw.count;
      if (fw.bestAttended > bestFullAttended || (fw.bestAttended === bestFullAttended && fw.bestTotal > bestFullTotal)) {
        bestFullAttended = fw.bestAttended;
        bestFullTotal = fw.bestTotal;
      }

      for (var ci = 0; ci < courses.length; ci++) {
        if (courses[ci] && courses[ci].createdAt > refNowMs) {
          hasFutureCreatedCourse = true;
        }
        var cn = courses[ci] && courses[ci].name ? courses[ci].name.trim() : '';
        if (cn && !uniqueCourseNames[cn]) {
          uniqueCourseNames[cn] = true;
          uniqueCourseCount += 1;
        }
      }

      var bNames = Object.keys(termBuildingPoints);
      for (var b = 0; b < bNames.length; b++) {
        var lv = getLevelInfo(termBuildingPoints[bNames[b]]).level;
        if (lv > 1) totalBuildingUpgrades += (lv - 1);
      }
    }

    var maxStreak = getMaxStreakDays(mergedCheckins, mergedCourseMap);
    var fullWeekInfo = { count: totalFullWeeks, bestAttended: bestFullAttended, bestTotal: bestFullTotal };

    // 图书馆自习统计
    var studySessions = Array.isArray(safeState.studySessions) ? safeState.studySessions : [];
    var totalStudyMinutes = 0;
    var maxSingleStudy = 0;
    var totalEarnedCoins = 0;
    for (var si = 0; si < studySessions.length; si++) {
      var sess = studySessions[si];
      if (!sess) continue;
      var mins = Math.max(0, Number(sess.minutes) || 0);
      totalStudyMinutes += mins;
      if (mins > maxSingleStudy) maxSingleStudy = mins;
      var sc = typeof sess.coins === 'number' ? sess.coins : Math.floor(mins / 5);
      totalEarnedCoins += Math.max(0, sc);
    }
    var coinMilestone = Math.max(totalEarnedCoins, Math.max(0, Number(safeState.coins) || 0));

    // 校园跑统计
    var campusRuns = Array.isArray(safeState.campusRuns) ? safeState.campusRuns : [];
    var totalRunCount = campusRuns.length;
    var totalRunKm = 0;
    for (var ri = 0; ri < campusRuns.length; ri++) {
      totalRunKm += Math.max(0, Number(campusRuns[ri].km) || 0);
    }

    // 装饰与食堂转盘统计
    var decoCount = Array.isArray(safeState.decorations) ? safeState.decorations.length : 0;
    var canteenSpins = Math.max(0, Math.floor(Number(safeState.canteenSpins) || 0));

    var badges = [
      buildTieredBadge({
        id: 'first_checkin',
        name: '到课新星',
        icon: '🌱',
        category: '出勤',
        desc: '累计完成到课打卡（含补卡）',
        value: totalCheckins,
        unit: '次',
        thresholds: [1, 10, 35, 80]
      }),
      buildTieredBadge({
        id: 'on_time_hero',
        name: '准点赴约',
        icon: '⏰',
        category: '出勤',
        desc: '累计完成按时到课打卡（非补卡）',
        value: onTimeCheckins,
        unit: '次',
        thresholds: [1, 12, 30, 60]
      }),
      buildTieredBadge({
        id: 'streak_3',
        name: '连击达人',
        icon: '🔥',
        category: '出勤',
        desc: '连续多天保持打卡不断档',
        value: maxStreak,
        unit: '天',
        thresholds: [3, 7, 14, 30]
      }),
      buildTieredBadge({
        id: 'full_week',
        name: '全勤周冠',
        icon: '👑',
        category: '出勤',
        desc: '单周内所有有效排课全部完成打卡',
        value: fullWeekInfo.count,
        unit: '周',
        thresholds: [1, 2, 5, 10],
        customProgressText: function (val, lv, nextTarget, nextTier) {
          if (lv >= 4) return '已满级 ✨ 累计达成 ' + val + ' 个全勤周';
          if (val === 0) {
            return fullWeekInfo.bestTotal > 0
              ? '最佳单周：' + fullWeekInfo.bestAttended + ' / ' + fullWeekInfo.bestTotal + ' 课（解锁铜牌）'
              : '添加课程并全勤 1 周解锁铜牌';
          }
          return '已达成 ' + val + ' / ' + nextTarget + ' 周（升至' + nextTier.shortLabel + '）';
        }
      }),
      buildTieredBadge({
        id: 'early_bird',
        name: '早八战神',
        icon: '🐦',
        category: '出勤',
        desc: '累计打卡 8:10 前开课的早课',
        value: earlyBirdCount,
        unit: '次',
        thresholds: [3, 10, 25, 50]
      }),
      buildTieredBadge({
        id: 'night_owl',
        name: '晚课坚守',
        icon: '🦉',
        category: '出勤',
        desc: '累计打卡 18:00 后开课的晚间课程',
        value: nightOwlCount,
        unit: '次',
        thresholds: [1, 5, 15, 30]
      }),
      buildTieredBadge({
        id: 'architect',
        name: '小镇建筑师',
        icon: '🏛️',
        category: '成长',
        desc: '让课程建筑不断升级（累计建筑升级次）',
        value: totalBuildingUpgrades,
        unit: '级',
        thresholds: [1, 4, 10, 20]
      }),
      buildTieredBadge({
        id: 'course_planner',
        name: '满课学者',
        icon: '📚',
        category: '成长',
        desc: '在课表小镇建起更多不同的课程建筑',
        value: uniqueCourseCount,
        unit: '门',
        thresholds: [3, 6, 10, 15]
      }),
      buildTieredBadge({
        id: 'study_minutes',
        name: '图书馆常客',
        icon: '📖',
        category: '校园',
        desc: '在图书馆累计专注自习时长',
        value: totalStudyMinutes,
        unit: '分钟',
        thresholds: [30, 180, 600, 1800]
      }),
      buildTieredBadge({
        id: 'study_deep',
        name: '深度专注者',
        icon: '🎯',
        category: '校园',
        desc: '单次图书馆连续专注最高时长',
        value: maxSingleStudy,
        unit: '分钟',
        thresholds: [25, 60, 120, 180]
      }),
      buildTieredBadge({
        id: 'campus_run_count',
        name: '操场追风者',
        icon: '🏃',
        category: '校园',
        desc: '累计在操场记录校园跑次数',
        value: totalRunCount,
        unit: '次',
        thresholds: [1, 5, 15, 35]
      }),
      buildTieredBadge({
        id: 'campus_run_km',
        name: '耐力长跑家',
        icon: '🏅',
        category: '校园',
        desc: '累计校园跑总公里数',
        value: Math.round(totalRunKm * 100) / 100,
        unit: 'km',
        decimals: 1,
        thresholds: [3, 15, 42, 100]
      }),
      buildTieredBadge({
        id: 'coin_collector',
        name: '小镇理财家',
        icon: '💰',
        category: '成长',
        desc: '通过自习累计收获小镇金币',
        value: coinMilestone,
        unit: '金币',
        thresholds: [10, 50, 200, 600]
      }),
      buildTieredBadge({
        id: 'town_decorator',
        name: '园林装扮师',
        icon: '🌿',
        category: '成长',
        desc: '在小镇草地上摆放装饰装点校园',
        value: decoCount,
        unit: '件',
        thresholds: [1, 3, 6, 10]
      }),
      buildTieredBadge({
        id: 'canteen_foodie',
        name: '食堂美食家',
        icon: '🍜',
        category: '校园',
        desc: '使用食堂「今天吃什么」转盘抽签',
        value: canteenSpins,
        unit: '次',
        thresholds: [1, 5, 15, 35]
      })
    ];

    if (cacheKey && !hasFutureCreatedCourse) {
      badgesCacheKey = cacheKey;
      badgesCacheValue = badges;
      return badges.slice();
    }
    return badges;
  }

  function diffBadgeUpgrades(beforeBadges, afterBadges) {
    var prevMap = Object.create(null);
    var beforeList = beforeBadges || [];
    for (var i = 0; i < beforeList.length; i++) {
      prevMap[beforeList[i].id] = beforeList[i].level || 0;
    }
    var newlyUnlocked = [];
    var upgraded = [];
    var afterList = afterBadges || [];
    for (var j = 0; j < afterList.length; j++) {
      var b = afterList[j];
      var prevLv = prevMap[b.id] || 0;
      if (b.level > prevLv) {
        if (prevLv === 0) newlyUnlocked.push(b);
        else upgraded.push(b);
      }
    }
    return { newlyUnlocked: newlyUnlocked, upgraded: upgraded };
  }

  // 执行打卡/补卡并返回升级与新解锁/升级徽章反馈
  function performCheckin(courseId, now, isMakeup) {
    var date = toValidDate(now);
    var dateKey = formatDateKey(date);
    var beforeState = typeof TT.store.getStateRef === 'function' ? TT.store.getStateRef() : TT.store.getStateSnapshot();
    var targetCourse = null;
    for (var i = 0; i < beforeState.courses.length; i++) {
      if (beforeState.courses[i].id === courseId) {
        targetCourse = beforeState.courses[i];
        break;
      }
    }
    if (!targetCourse) return { ok: false, reason: 'not_found' };

    // 按当前时间重新校验打卡资格与类型（防止停留页面过期按钮在课后仍按正常打卡计分）
    var todayDay = getDayIndex(date);
    if (targetCourse.day !== todayDay || !isCourseActiveOnDate(targetCourse, date, beforeState)) {
      return { ok: false, reason: 'not_scheduled' };
    }
    var range = getCourseRange(targetCourse, beforeState.periods || []);
    var actualIsMakeup = Boolean(isMakeup);
    if (range) {
      var nowMin = date.getHours() * 60 + date.getMinutes();
      if (nowMin < range.startMin - 10) {
        return { ok: false, reason: 'too_early' };
      }
      actualIsMakeup = nowMin >= range.endMin;
    }

    var courseName = targetCourse.name.trim();
    var beforeGrowth = getBuildingGrowth(courseName, beforeState, date);
    var beforeBadges = getBadges(beforeState, date);

    var res = TT.store.recordCheckin(dateKey, courseId, actualIsMakeup);
    if (!res.ok) return res;

    var afterState = typeof TT.store.getStateRef === 'function' ? TT.store.getStateRef() : TT.store.getStateSnapshot();
    var afterGrowth = getBuildingGrowth(courseName, afterState, date);
    var afterBadges = getBadges(afterState, date);
    var badgeDiff = diffBadgeUpgrades(beforeBadges, afterBadges);

    return {
      ok: true,
      courseName: courseName,
      isMakeup: actualIsMakeup,
      pointsAdded: actualIsMakeup ? POINTS_MAKEUP : POINTS_NORMAL,
      leveledUp: afterGrowth.levelInfo.level > beforeGrowth.levelInfo.level,
      newLevel: afterGrowth.levelInfo.level,
      clearedWeeds: beforeGrowth.hasWeeds && !afterGrowth.hasWeeds,
      newlyUnlockedBadges: badgeDiff.newlyUnlocked,
      upgradedBadges: badgeDiff.upgraded
    };
  }

  TT.growth = {
    POINTS_NORMAL: POINTS_NORMAL,
    POINTS_MAKEUP: POINTS_MAKEUP,
    LEVELS: LEVELS,
    BADGE_TIERS: BADGE_TIERS,
    formatDateKey: formatDateKey,
    getLevelInfo: getLevelInfo,
    getCheckinStateForCourse: getCheckinStateForCourse,
    getActiveCheckinTarget: getActiveCheckinTarget,
    getCourseTodayCheckinStatus: getCourseTodayCheckinStatus,
    getBuildingGrowth: getBuildingGrowth,
    getAllBuildingGrowth: getAllBuildingGrowth,
    getWeeklyWeather: getWeeklyWeather,
    getBadges: getBadges,
    diffBadgeUpgrades: diffBadgeUpgrades,
    performCheckin: performCheckin
  };
})(window.TT = window.TT || {});
