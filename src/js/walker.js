(function (TT) {
  'use strict';

  var DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  // 校园路网关键坐标（对应 town.js 的 320×240 逻辑画布）
  var DORM_POINT = { x: 34, y: 207 };
  var LIBRARY_POINT = { x: 33, y: 89 };
  var CANTEEN_POINT = { x: 287, y: 89 };
  var PLAYGROUND_POINT = { x: 286, y: 207 };
  var ROAD_Y = { 0: 109, 1: 168, 2: 223 };
  var SPINE_X = [66, 253];

  // 空闲时小人可散步的风景路点
  var STROLL_POINTS = [
    { x: 40, y: 109 },
    { x: 96, y: 109 },
    { x: 160, y: 109 },
    { x: 224, y: 109 },
    { x: 280, y: 109 },
    { x: 40, y: 168 },
    { x: 112, y: 168 },
    { x: 160, y: 168 },
    { x: 216, y: 168 },
    { x: 280, y: 168 },
    { x: 96, y: 223 },
    { x: 160, y: 223 },
    { x: 224, y: 223 }
  ];

  // 下午与晚间空闲时的活动点（图书馆与操场之间来回走动）
  var AFTERNOON_SPOTS = [
    LIBRARY_POINT,
    PLAYGROUND_POINT,
    { x: 160, y: 109 },
    { x: 160, y: 168 }
  ];

  function toValidDate(now) {
    if (now && typeof now.getTime === 'function' && !isNaN(now.getTime())) {
      return now;
    }
    return new Date();
  }

  function getDayIndex(date) {
    var d = date.getDay();
    return d === 0 ? 7 : d;
  }

  // 解析 "HH:MM" 为当日分钟数
  function parseTimeToMinutes(hhmm) {
    if (typeof hhmm !== 'string') return null;
    var parts = hhmm.split(':');
    if (parts.length !== 2) return null;
    var h = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatClock(now) {
    var d = toValidDate(now);
    return DAY_NAMES[getDayIndex(d) - 1] + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  // 获取昼夜时段（清晨 / 白天 / 傍晚 / 夜晚）
  function getDayPhase(now) {
    var d = toValidDate(now);
    var mins = d.getHours() * 60 + d.getMinutes();
    var isSleepTime = mins >= 22 * 60 || mins < 6 * 60 + 30;

    if (mins >= 5 * 60 + 30 && mins < 8 * 60) {
      return { phase: 'dawn', label: '清晨', icon: '🌅', lightsOn: false, isSleepTime: isSleepTime };
    }
    if (mins >= 8 * 60 && mins < 17 * 60) {
      return { phase: 'day', label: '白天', icon: '☀️', lightsOn: false, isSleepTime: false };
    }
    if (mins >= 17 * 60 && mins < 19 * 60 + 30) {
      return { phase: 'dusk', label: '傍晚', icon: '🌇', lightsOn: true, isSleepTime: false };
    }
    return { phase: 'night', label: '夜晚', icon: '🌙', lightsOn: true, isSleepTime: isSleepTime };
  }

  // 解析某条课程的起止分钟数（优先使用课程自定义时间）
  function getCourseMinutes(course, periods) {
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

  function isCourseActiveOnDate(course, targetDate, semester) {
    if (!TT.store) return true;
    var weekInfo = typeof TT.store.getSemesterWeekMeta === 'function'
      ? TT.store.getSemesterWeekMeta(targetDate, semester)
      : TT.store.getSemesterWeek(targetDate, semester);
    if (!weekInfo.inRange) return false;
    return TT.store.isCourseActiveInWeek(course, weekInfo.rawWeek);
  }

  function buildPeriodMinutes(periods) {
    var starts = new Array(periods.length);
    var ends = new Array(periods.length);
    for (var i = 0; i < periods.length; i++) {
      starts[i] = periods[i] ? parseTimeToMinutes(periods[i].start) : null;
      ends[i] = periods[i] ? parseTimeToMinutes(periods[i].end) : null;
    }
    return { starts: starts, ends: ends };
  }

  function getCourseMinutesFast(course, periodMins) {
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

  // 纯函数：根据时间与课表状态计算小人当前状态（单次计算 todayMeta + 整数推导未来周次）
  function getStatus(now, state) {
    var date = toValidDate(now);
    var todayDay = getDayIndex(date);
    var nowMin = date.getHours() * 60 + date.getMinutes();
    var periods = state && Array.isArray(state.periods) ? state.periods : [];
    var courses = state && Array.isArray(state.courses) ? state.courses : [];
    var semester = state && state.semester ? state.semester : null;

    var hasWeekMeta = Boolean(TT.store && typeof TT.store.getSemesterWeekMeta === 'function');
    var todayMeta = hasWeekMeta ? TT.store.getSemesterWeekMeta(date, semester) : null;
    var periodMins = buildPeriodMinutes(periods);

    var inClassMatch = null;
    var nearestUpcoming = null;

    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (!c || !(c.day >= 1 && c.day <= 7)) continue;
      var range = getCourseMinutesFast(c, periodMins);
      if (!range) continue;

      // 检查今天该课程是否在当前周有效且正在上课
      if (c.day === todayDay && nowMin >= range.startMin && nowMin < range.endMin) {
        var activeToday = hasWeekMeta
          ? (todayMeta.inRange && TT.store.isCourseActiveInWeek(c, todayMeta.rawWeek))
          : isCourseActiveOnDate(c, date, semester);
        if (activeToday && (!inClassMatch || range.startMin < inClassMatch.startMin)) {
          inClassMatch = {
            course: c,
            startMin: range.startMin,
            endMin: range.endMin
          };
        }
      }

      // 计算距离下一次开课的分钟数（单次 todayMeta + 整数周次推导，兼顾单双周与未来多周开课，最多向后扫描 30 周）
      var dayOffset = (c.day - todayDay + 7) % 7;
      var deltaMin = dayOffset * 1440 + range.startMin - nowMin;
      if (deltaMin <= 0) {
        deltaMin += 7 * 1440;
        dayOffset += 7;
      }

      var foundActive = false;
      if (hasWeekMeta) {
        var totalWeeks = todayMeta.totalWeeks;
        var cEndWeek = c.endWeek || 20;
        var maxWeek = cEndWeek < totalWeeks ? cEndWeek : totalWeeks;
        var candWeek = todayMeta.rawWeek + Math.floor((todayDay - 1 + dayOffset) / 7);
        for (var wStep = 0; wStep <= 30; wStep++) {
          if (candWeek > maxWeek) break;
          if (nearestUpcoming && deltaMin >= nearestUpcoming.deltaMin) break;
          if (candWeek >= 1 && TT.store.isCourseActiveInWeek(c, candWeek)) {
            foundActive = true;
            break;
          }
          candWeek += 1;
          dayOffset += 7;
          deltaMin += 7 * 1440;
        }
      } else {
        for (var wStepFallback = 0; wStepFallback <= 30; wStepFallback++) {
          if (nearestUpcoming && deltaMin >= nearestUpcoming.deltaMin) break;
          var candDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset, 0, 0, 0, 0);
          if (isCourseActiveOnDate(c, candDate, semester)) {
            foundActive = true;
            break;
          }
          dayOffset += 7;
          deltaMin += 7 * 1440;
        }
      }
      if (!foundActive) continue;

      if (!nearestUpcoming || deltaMin < nearestUpcoming.deltaMin) {
        nearestUpcoming = {
          course: c,
          deltaMin: deltaMin,
          isToday: dayOffset === 0
        };
      }
    }

    var nextCourse = nearestUpcoming ? nearestUpcoming.course : null;
    var minutesToNext = nearestUpcoming ? nearestUpcoming.deltaMin : null;
    var nextCourseIsToday = Boolean(nearestUpcoming && nearestUpcoming.isToday);

    // 1. 正在上课
    if (inClassMatch) {
      return {
        type: 'in_class',
        course: inClassMatch.course,
        nextCourse: nextCourse,
        minutesToNext: minutesToNext,
        nextCourseIsToday: nextCourseIsToday,
        minutesLeft: Math.max(1, inClassMatch.endMin - nowMin),
        day: todayDay,
        nowMin: nowMin
      };
    }

    // 2. 课前 30 分钟内，准备前往教室
    if (nearestUpcoming && nearestUpcoming.deltaMin <= 30) {
      return {
        type: 'before_class',
        course: nearestUpcoming.course,
        nextCourse: nearestUpcoming.course,
        minutesToNext: nearestUpcoming.deltaMin,
        nextCourseIsToday: nearestUpcoming.isToday,
        minutesLeft: 0,
        day: todayDay,
        nowMin: nowMin
      };
    }

    // 3. 夜间休息时段（22:00–06:30）
    if (nowMin >= 22 * 60 || nowMin < 6 * 60 + 30) {
      return {
        type: 'night',
        course: null,
        nextCourse: nextCourse,
        minutesToNext: minutesToNext,
        nextCourseIsToday: nextCourseIsToday,
        minutesLeft: 0,
        day: todayDay,
        nowMin: nowMin
      };
    }

    // 4. 空闲时间
    return {
      type: 'free',
      course: null,
      nextCourse: nextCourse,
      minutesToNext: minutesToNext,
      nextCourseIsToday: nextCourseIsToday,
      minutesLeft: 0,
      day: todayDay,
      nowMin: nowMin
    };
  }

  // 格式化状态栏展示文案
  function formatStatusText(status) {
    if (!status) return '现在没课，自由时间';
    var c = status.course;
    var loc = c && c.location ? ' · ' + c.location : '';

    if (status.type === 'in_class' && c) {
      return '正在上课：' + c.name + loc + '，还剩 ' + status.minutesLeft + ' 分钟';
    }
    if (status.type === 'before_class' && c) {
      return '接下来：' + c.name + loc + '，还有 ' + status.minutesToNext + ' 分钟';
    }
    if (status.type === 'night') {
      if (status.nowMin >= 5 * 60 + 30 && status.nowMin < 6 * 60 + 30) {
        return '天刚微亮，小人还在宿舍小憩（06:30 起床）';
      }
      return '夜深了，小人已回宿舍休息（22:00–06:30）';
    }
    if (status.nowMin >= 11 * 60 + 40 && status.nowMin < 13 * 60 + 30) {
      return '午饭时间到了，小人正在食堂干饭 🍜';
    }
    if (status.nextCourse && status.nextCourseIsToday) {
      var nextLoc = status.nextCourse.location ? ' · ' + status.nextCourse.location : '';
      return '现在没课，自由时间 · 下一节：' + status.nextCourse.name + nextLoc + '（还有 ' + status.minutesToNext + ' 分钟）';
    }
    return '现在没课，在图书馆和操场间自由活动';
  }

  // ==================== 校园路网寻路与小人动画状态 ====================
  function nearestRoadY(y) {
    if (y <= 136) return ROAD_Y[0];
    if (y <= 194) return ROAD_Y[1];
    return ROAD_Y[2];
  }

  function nearestSpineX(x1, x2) {
    var d0 = Math.abs(x1 - SPINE_X[0]) + Math.abs(x2 - SPINE_X[0]);
    var d1 = Math.abs(x1 - SPINE_X[1]) + Math.abs(x2 - SPINE_X[1]);
    return d0 <= d1 ? SPINE_X[0] : SPINE_X[1];
  }

  function pushUniquePoint(list, x, y) {
    var rx = Math.round(x);
    var ry = Math.round(y);
    if (list.length > 0) {
      var last = list[list.length - 1];
      if (Math.abs(last.x - rx) < 1 && Math.abs(last.y - ry) < 1) return;
    }
    list.push({ x: rx, y: ry });
  }

  // 生成沿道路折线行走的路径点，避免穿房而过
  function buildRoadPath(fromPt, toPt) {
    var pts = [];
    pushUniquePoint(pts, fromPt.x, fromPt.y);

    var roadFrom = nearestRoadY(fromPt.y);
    var roadTo = nearestRoadY(toPt.y);

    pushUniquePoint(pts, fromPt.x, roadFrom);
    if (roadFrom !== roadTo) {
      var spine = nearestSpineX(fromPt.x, toPt.x);
      pushUniquePoint(pts, spine, roadFrom);
      pushUniquePoint(pts, spine, roadTo);
    }
    pushUniquePoint(pts, toPt.x, roadTo);
    pushUniquePoint(pts, toPt.x, toPt.y);
    return pts;
  }

  // 按进度比例（0~1）计算路径上的插值坐标，用于课前演示起点
  function samplePointAlongPath(path, ratio) {
    if (!path || path.length === 0) return { x: DORM_POINT.x, y: DORM_POINT.y, nextIndex: 0 };
    if (path.length === 1) return { x: path[0].x, y: path[0].y, nextIndex: 1 };

    var totalLen = 0;
    var segLens = [];
    for (var i = 0; i < path.length - 1; i++) {
      var len = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
      segLens.push(len);
      totalLen += len;
    }
    if (totalLen <= 0.1) return { x: path[0].x, y: path[0].y, nextIndex: 1 };

    var targetDist = totalLen * Math.max(0, Math.min(1, ratio));
    var acc = 0;
    for (var j = 0; j < segLens.length; j++) {
      if (acc + segLens[j] >= targetDist) {
        var t = segLens[j] > 0 ? (targetDist - acc) / segLens[j] : 0;
        return {
          x: path[j].x + (path[j + 1].x - path[j].x) * t,
          y: path[j].y + (path[j + 1].y - path[j].y) * t,
          nextIndex: j + 1
        };
      }
      acc += segLens[j];
    }
    var last = path[path.length - 1];
    return { x: last.x, y: last.y, nextIndex: path.length };
  }

  function findBuildingForCourse(course, buildings) {
    if (!course || !Array.isArray(buildings)) return null;
    var key = course.name ? course.name.trim() : '';
    for (var i = 0; i < buildings.length; i++) {
      if (buildings[i].key === key) return buildings[i];
    }
    return null;
  }

  function getBuildingDoor(building) {
    return { x: building.cx, y: building.baseY };
  }

  function pickRandomStrollPoint(curX, curY, isAfternoonOrEvening) {
    var pool = isAfternoonOrEvening ? AFTERNOON_SPOTS : STROLL_POINTS;
    var candidates = pool.filter(function (pt) {
      return Math.hypot(pt.x - curX, pt.y - curY) > 45;
    });
    if (candidates.length === 0) candidates = pool;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // 创建小人动画控制器
  function createController() {
    var actor = {
      x: DORM_POINT.x,
      y: DORM_POINT.y,
      facing: 1,
      moving: false,
      animPhase: 0,
      frame: 0,
      mode: 'free',
      freeSubMode: 'stroll',
      badge: null,
      targetKey: null,
      path: [],
      pathIndex: 0,
      speed: 22,
      pauseTimer: 0,
      initialized: false
    };

    function setPath(fromPt, toPt, speed) {
      actor.path = buildRoadPath(fromPt, toPt);
      actor.pathIndex = 1;
      actor.speed = speed;
      actor.moving = actor.path.length > 1;
      actor.pauseTimer = 0;
    }

    function sync(status, buildings, options) {
      var opts = options || {};
      var snap = Boolean(opts.snap || !actor.initialized);
      var isStudying = Boolean(opts.isStudying);
      var nowMin = status && typeof status.nowMin === 'number' ? status.nowMin : 720;

      // 图书馆专注期间优先让小人坐在图书馆
      var mode = isStudying ? 'studying' : (status ? status.type : 'free');
      var freeSubMode = 'stroll';
      if (mode === 'free') {
        if (nowMin >= 11 * 60 + 40 && nowMin < 13 * 60 + 30) {
          freeSubMode = 'canteen';
        } else if (nowMin >= 13 * 60 + 30 && nowMin < 22 * 60) {
          freeSubMode = 'campus';
        }
      }

      var courseKey = !isStudying && status && status.course ? status.course.name.trim() : null;
      var changed =
        actor.mode !== mode ||
        actor.freeSubMode !== freeSubMode ||
        actor.targetKey !== courseKey ||
        snap;

      actor.mode = mode;
      actor.freeSubMode = freeSubMode;
      actor.targetKey = courseKey;
      actor.initialized = true;

      if (!changed) return;

      if (mode === 'studying') {
        actor.badge = 'study';
        if (snap) {
          actor.x = LIBRARY_POINT.x;
          actor.y = LIBRARY_POINT.y;
          actor.facing = 1;
          actor.path = [];
          actor.pathIndex = 0;
          actor.moving = false;
        } else {
          setPath({ x: actor.x, y: actor.y }, LIBRARY_POINT, 40);
        }
        return;
      }

      if (mode === 'night') {
        actor.badge = 'sleep';
        if (snap) {
          actor.x = DORM_POINT.x;
          actor.y = DORM_POINT.y;
          actor.facing = 1;
          actor.path = [];
          actor.pathIndex = 0;
          actor.moving = false;
        } else {
          setPath({ x: actor.x, y: actor.y }, DORM_POINT, 38);
        }
        return;
      }

      if (mode === 'in_class') {
        var bIn = findBuildingForCourse(status.course, buildings);
        var destIn = bIn ? getBuildingDoor(bIn) : { x: 160, y: 168 };
        actor.badge = 'study';
        if (snap) {
          actor.x = destIn.x;
          actor.y = destIn.y;
          actor.facing = 1;
          actor.path = [];
          actor.pathIndex = 0;
          actor.moving = false;
        } else {
          setPath({ x: actor.x, y: actor.y }, destIn, 42);
        }
        return;
      }

      if (mode === 'before_class') {
        var bNext = findBuildingForCourse(status.course, buildings);
        var destNext = bNext ? getBuildingDoor(bNext) : { x: 160, y: 168 };
        actor.badge = 'hurry';
        if (snap) {
          var fullPath = buildRoadPath(DORM_POINT, destNext);
          var sample = samplePointAlongPath(fullPath, 0.25);
          actor.x = sample.x;
          actor.y = sample.y;
          actor.path = fullPath;
          actor.pathIndex = sample.nextIndex;
          actor.speed = 30;
          actor.moving = actor.pathIndex < actor.path.length;
        } else {
          setPath({ x: actor.x, y: actor.y }, destNext, 32);
        }
        return;
      }

      // free 状态：中午去食堂，下午与晚间在图书馆和操场之间走动
      if (freeSubMode === 'canteen') {
        actor.badge = 'eat';
        if (snap) {
          actor.x = CANTEEN_POINT.x;
          actor.y = CANTEEN_POINT.y;
          actor.facing = -1;
          actor.path = [];
          actor.pathIndex = 0;
          actor.moving = false;
        } else {
          setPath({ x: actor.x, y: actor.y }, CANTEEN_POINT, 30);
        }
        return;
      }

      actor.badge = null;
      if (snap) {
        if (freeSubMode === 'campus') {
          actor.x = LIBRARY_POINT.x;
          actor.y = LIBRARY_POINT.y;
        } else {
          actor.x = 160;
          actor.y = 168;
        }
      }
      var nextPt = pickRandomStrollPoint(actor.x, actor.y, freeSubMode === 'campus');
      setPath({ x: actor.x, y: actor.y }, nextPt, 22);
    }

    // 推进一帧动画，dt 限制在 0.08 秒内防止切后台后瞬移，拐角处延续剩余步长保持匀速连贯
    function step(rawDt) {
      var dt = Math.min(Math.max(rawDt || 0, 0), 0.08);

      if (actor.pathIndex < actor.path.length) {
        var remaining = actor.speed * dt;
        var guard = 0;

        while (remaining > 0.0001 && actor.pathIndex < actor.path.length && guard < 8) {
          guard += 1;
          var target = actor.path[actor.pathIndex];
          var dx = target.x - actor.x;
          var dy = target.y - actor.y;
          var dist = Math.hypot(dx, dy);

          if (Math.abs(dx) > 0.05) {
            actor.facing = dx >= 0 ? 1 : -1;
          }

          if (dist <= remaining || dist < 0.05) {
            actor.x = target.x;
            actor.y = target.y;
            remaining = Math.max(0, remaining - dist);
            actor.pathIndex += 1;
          } else {
            actor.x += (dx / dist) * remaining;
            actor.y += (dy / dist) * remaining;
            remaining = 0;
          }
        }

        actor.moving = actor.pathIndex < actor.path.length;
        actor.animPhase += dt * (actor.speed >= 28 ? 9.5 : 7.0);
        actor.frame = Math.floor(actor.animPhase) % 4;
      } else {
        actor.moving = false;
        actor.animPhase += dt * 2.4;
        actor.frame = 0;

        // 空闲闲逛到点后短暂停留，再换下一处目的地（中午食堂则安心留原地干饭）
        if (actor.mode === 'free' && actor.freeSubMode !== 'canteen') {
          actor.pauseTimer += dt;
          if (actor.pauseTimer >= 2.0) {
            var nextPt = pickRandomStrollPoint(actor.x, actor.y, actor.freeSubMode === 'campus');
            setPath({ x: actor.x, y: actor.y }, nextPt, 24);
          }
        }
      }

      return getSnapshot();
    }

    function getSnapshot() {
      return {
        x: actor.x,
        y: actor.y,
        facing: actor.facing,
        moving: actor.moving,
        frame: actor.frame,
        animPhase: actor.animPhase,
        mode: actor.mode,
        badge: actor.badge
      };
    }

    return {
      sync: sync,
      step: step,
      getSnapshot: getSnapshot
    };
  }

  TT.walker = {
    DORM_POINT: DORM_POINT,
    LIBRARY_POINT: LIBRARY_POINT,
    CANTEEN_POINT: CANTEEN_POINT,
    PLAYGROUND_POINT: PLAYGROUND_POINT,
    getDayPhase: getDayPhase,
    formatClock: formatClock,
    getStatus: getStatus,
    formatStatusText: formatStatusText,
    buildRoadPath: buildRoadPath,
    createController: createController
  };
})(window.TT = window.TT || {});
