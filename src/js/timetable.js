(function (TT) {
  'use strict';

  var DAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  var DAY_SHORT_LABELS = ['一', '二', '三', '四', '五', '六', '日'];
  var DAY_FULL_LABELS = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
  var ROW_HEIGHT = 60;
  var SLOT_WEEK_TYPE_OPTIONS = [
    { value: 'all', label: '每周', sub: '单双周均上课' },
    { value: 'odd', label: '仅单周', sub: '1, 3, 5…周' },
    { value: 'even', label: '仅双周', sub: '2, 4, 6…周' }
  ];
  var SLOT_WEEK_TYPE_LABELS = { all: '每周', odd: '仅单周', even: '仅双周' };
  var SLOT_DAY_OPTIONS = [
    { value: 1, label: '周一' },
    { value: 2, label: '周二' },
    { value: 3, label: '周三' },
    { value: 4, label: '周四' },
    { value: 5, label: '周五' },
    { value: 6, label: '周六' },
    { value: 7, label: '周日' }
  ];
  var STAR_STRIP_TEMPLATES = [];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatSlashDate(d) {
    return d.getFullYear() + '/' + pad2(d.getMonth() + 1) + '/' + pad2(d.getDate());
  }

  function formatMonthDay(d) {
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  // 获取今天是周几（1=周一 … 7=周日）
  function getTodayDayIndex(now) {
    var d = (now || new Date()).getDay();
    return d === 0 ? 7 : d;
  }

  // 计算文字颜色以保证对比度
  function getContrastTextColor(hex) {
    if (!hex || hex.length !== 7) return '#ffffff';
    var r = parseInt(hex.slice(1, 3), 16) / 255;
    var g = parseInt(hex.slice(3, 5), 16) / 255;
    var b = parseInt(hex.slice(5, 7), 16) / 255;
    var lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum > 0.66 ? '#3d2c2e' : '#ffffff';
  }

  function hasDistinctCustomClock(course, periods) {
    if (!course || !course.customStart || !course.customEnd) return false;
    var startP = periods && periods[course.startPeriod - 1];
    var endP = periods && periods[course.endPeriod - 1];
    if (startP && endP && course.customStart === startP.start && course.customEnd === endP.end) {
      return false;
    }
    return true;
  }

  function getClockRangeText(course, periods) {
    if (course && course.customStart && course.customEnd) {
      return course.customStart + '–' + course.customEnd;
    }
    var startP = periods[course.startPeriod - 1];
    var endP = periods[course.endPeriod - 1];
    return startP && endP ? startP.start + '–' + endP.end : '';
  }

  // 为同一天内重叠的课程计算分栏布局，避免卡片完全遮挡
  function layoutDayCourses(dayCourses) {
    var sorted = dayCourses.slice().sort(function (a, b) {
      if (a.startPeriod !== b.startPeriod) return a.startPeriod - b.startPeriod;
      return b.endPeriod - a.endPeriod;
    });

    var groups = [];
    for (var i = 0; i < sorted.length; i++) {
      var c = sorted[i];
      var placed = false;
      for (var g = 0; g < groups.length; g++) {
        var grp = groups[g];
        if (c.startPeriod <= grp.maxEnd) {
          grp.items.push(c);
          if (c.endPeriod > grp.maxEnd) grp.maxEnd = c.endPeriod;
          placed = true;
          break;
        }
      }
      if (!placed) {
        groups.push({ maxEnd: c.endPeriod, items: [c] });
      }
    }

    var positioned = [];
    for (var k = 0; k < groups.length; k++) {
      var items = groups[k].items;
      var laneEnds = [];
      var itemLanes = [];

      for (var m = 0; m < items.length; m++) {
        var course = items[m];
        var laneIndex = -1;
        for (var l = 0; l < laneEnds.length; l++) {
          if (laneEnds[l] < course.startPeriod) {
            laneIndex = l;
            laneEnds[l] = course.endPeriod;
            break;
          }
        }
        if (laneIndex === -1) {
          laneIndex = laneEnds.length;
          laneEnds.push(course.endPeriod);
        }
        itemLanes.push({ course: course, lane: laneIndex });
      }

      var totalLanes = laneEnds.length;
      for (var n = 0; n < itemLanes.length; n++) {
        positioned.push({
          course: itemLanes[n].course,
          lane: itemLanes[n].lane,
          totalLanes: totalLanes
        });
      }
    }
    return positioned;
  }

  function countUniqueCourseNames(list) {
    var seen = Object.create(null);
    var count = 0;
    for (var i = 0; i < list.length; i++) {
      var k = list[i] && list[i].name ? list[i].name.trim() : '';
      if (k && !seen[k]) {
        seen[k] = true;
        count += 1;
      }
    }
    return count;
  }

  // 渲染全局空状态（没有任何课程时）
  function renderEmptyState(container, handlers) {
    var wrap = document.createElement('section');
    wrap.className = 'empty-card';

    var art = document.createElement('div');
    art.className = 'empty-art';
    art.setAttribute('aria-hidden', 'true');
    art.innerHTML =
      '<svg viewBox="0 0 120 72" width="120" height="72" shape-rendering="crispEdges">' +
      '<rect x="0" y="0" width="120" height="50" fill="#d9eef8" rx="6"/>' +
      '<rect x="0" y="46" width="120" height="26" fill="#7bb661" rx="4"/>' +
      '<rect x="14" y="12" width="18" height="6" fill="#fffdf7"/>' +
      '<rect x="18" y="8" width="10" height="4" fill="#fffdf7"/>' +
      '<rect x="86" y="16" width="20" height="6" fill="#fffdf7"/>' +
      '<rect x="90" y="12" width="12" height="4" fill="#fffdf7"/>' +
      '<rect x="57" y="34" width="6" height="22" fill="#8c5a3c"/>' +
      '<rect x="38" y="24" width="44" height="16" fill="#f4a261" stroke="#3d2c2e" stroke-width="2"/>' +
      '<rect x="44" y="30" width="32" height="4" fill="#fffdf7"/>' +
      '<rect x="20" y="36" width="10" height="12" fill="#5e9b47"/>' +
      '<rect x="24" y="48" width="2" height="6" fill="#7c4f33"/>' +
      '<rect x="92" y="38" width="10" height="10" fill="#5e9b47"/>' +
      '<rect x="96" y="48" width="2" height="6" fill="#7c4f33"/>' +
      '</svg>';

    var title = document.createElement('h2');
    title.className = 'empty-title';
    title.textContent = '课表小镇还是一片空地';

    var desc = document.createElement('p');
    desc.className = 'empty-desc';
    desc.textContent = '点击下方手动加课，或直接从 Word / Excel / PDF / 分享口令快速导入你的课表。';

    var actions = document.createElement('div');
    actions.className = 'empty-actions';

    var btnAdd = document.createElement('button');
    btnAdd.type = 'button';
    btnAdd.className = 'btn btn-primary';
    btnAdd.textContent = '+ 添加第一门课';
    btnAdd.addEventListener('click', function () {
      if (handlers && handlers.onAddClick) handlers.onAddClick();
    });
    actions.appendChild(btnAdd);

    if (handlers && handlers.onOpenImport) {
      var btnImport = document.createElement('button');
      btnImport.type = 'button';
      btnImport.className = 'btn btn-secondary';
      btnImport.textContent = '📥 导入课表';
      btnImport.addEventListener('click', function () {
        handlers.onOpenImport();
      });
      actions.appendChild(btnImport);
    }

    var activeTerm = handlers && handlers.activeTerm;
    var hasOtherTerms = Boolean(handlers && handlers.termsCount > 1);
    if (hasOtherTerms && handlers && handlers.onOpenTermSwitcher) {
      var emptyTermBtn = document.createElement('button');
      emptyTermBtn.type = 'button';
      emptyTermBtn.className = 'btn btn-ghost btn-tiny empty-term-switch';
      emptyTermBtn.textContent = '🎓 当前：' + ((activeTerm && activeTerm.label) || '当前学期') + '（点此切换其他学期 ▾）';
      emptyTermBtn.addEventListener('click', function () {
        handlers.onOpenTermSwitcher();
      });
      wrap.appendChild(emptyTermBtn);
    }

    wrap.appendChild(art);
    wrap.appendChild(title);
    wrap.appendChild(desc);
    wrap.appendChild(actions);
    container.appendChild(wrap);
  }

  // 绑定左右滑动切换周次（支持实时跟手拖拽、边界橡皮筋回弹，以及跨学期无缝滑屏衔接）
  // 复用的 DOM 元素重复调用时仅刷新上下文状态，不重复绑定监听器
  function attachWeekSwipe(el, scrollEl, dragTarget, viewingWeek, totalWeeks, onWeekChange, crossTermOpts) {
    if (!el || typeof onWeekChange !== 'function') return;
    if (el._ttWeekSwipe) {
      var existing = el._ttWeekSwipe;
      existing.scrollEl = scrollEl;
      existing.dragTarget = dragTarget;
      existing.viewingWeek = viewingWeek;
      existing.totalWeeks = totalWeeks;
      existing.onWeekChange = onWeekChange;
      existing.crossTermOpts = crossTermOpts;
      return;
    }

    var st = {
      scrollEl: scrollEl,
      dragTarget: dragTarget,
      viewingWeek: viewingWeek,
      totalWeeks: totalWeeks,
      onWeekChange: onWeekChange,
      crossTermOpts: crossTermOpts
    };
    el._ttWeekSwipe = st;

    var startX = 0;
    var startY = 0;
    var startScrollLeft = 0;
    var startTime = 0;
    var stageW = 340;
    var maxScroll = 0;
    var mode = 'idle'; // idle | pending | drag | ignore
    var lastDragX = 0;
    var pendingDragX = 0;
    var rafId = 0;
    var snapBackTimer = null;
    var isSpringingBack = false;
    var activeSpringTarget = null;

    function cancelPendingRaf() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function onSpringEnd(ev) {
      if (ev && ev.target !== activeSpringTarget) return;
      if (ev && ev.propertyName && ev.propertyName !== 'transform') return;
      finishSpringBack();
    }

    function finishSpringBack() {
      if (snapBackTimer) {
        clearTimeout(snapBackTimer);
        snapBackTimer = null;
      }
      if (activeSpringTarget) {
        activeSpringTarget.removeEventListener('transitionend', onSpringEnd);
        activeSpringTarget.style.transition = '';
        activeSpringTarget.style.transform = '';
        activeSpringTarget.style.willChange = '';
        activeSpringTarget = null;
      }
      isSpringingBack = false;
    }

    function clearSnapBack() {
      if (isSpringingBack) {
        finishSpringBack();
      } else if (snapBackTimer) {
        clearTimeout(snapBackTimer);
        snapBackTimer = null;
      }
    }

    function springBack() {
      var target = st.dragTarget;
      if (!target) return;
      clearSnapBack();
      isSpringingBack = true;
      activeSpringTarget = target;
      target.addEventListener('transitionend', onSpringEnd);
      target.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      target.style.transform = 'translate3d(0, 0, 0)';
      snapBackTimer = setTimeout(finishSpringBack, 250);
    }

    function flushDragTransform() {
      rafId = 0;
      if (mode !== 'drag' || !st.dragTarget) return;
      st.dragTarget.style.transform = 'translate3d(' + pendingDragX.toFixed(1) + 'px, 0, 0)';
    }

    el.addEventListener('touchstart', function (ev) {
      if (!ev.touches || ev.touches.length !== 1) return;
      cancelPendingRaf();
      clearSnapBack();
      startX = ev.touches[0].clientX;
      startY = ev.touches[0].clientY;
      startScrollLeft = st.scrollEl ? st.scrollEl.scrollLeft : 0;
      stageW = (st.dragTarget && st.dragTarget.clientWidth) || 340;
      maxScroll = (st.scrollEl && el === st.scrollEl)
        ? Math.max(0, st.scrollEl.scrollWidth - st.scrollEl.clientWidth)
        : 0;
      startTime = Date.now();
      lastDragX = 0;
      pendingDragX = 0;
      mode = 'pending';
    }, { passive: true });

    el.addEventListener('touchmove', function (ev) {
      if (mode === 'idle' || mode === 'ignore' || !ev.touches || ev.touches.length !== 1) return;
      var dx = ev.touches[0].clientX - startX;
      var dy = ev.touches[0].clientY - startY;

      if (mode === 'pending') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx) * 0.9) {
          mode = 'ignore';
          return;
        }
        // 横向可滚动网格：仅在起始点位于左/右边缘并继续向外拉时进入翻周跟手拖拽，避免干扰周一至周日横向浏览
        if (st.scrollEl && el === st.scrollEl && maxScroll > 6) {
          if (dx > 0 && startScrollLeft > 4) {
            mode = 'ignore';
            return;
          }
          if (dx < 0 && startScrollLeft < maxScroll - 4) {
            mode = 'ignore';
            return;
          }
        }
        mode = 'drag';
        if (st.dragTarget) {
          st.dragTarget.style.willChange = 'transform';
          st.dragTarget.style.transition = 'none';
        }
      }

      if (mode === 'drag') {
        if (ev.cancelable) ev.preventDefault();
        var crossOpts = st.crossTermOpts;
        var hasPrevTerm = Boolean(crossOpts && crossOpts.prevTerm && typeof crossOpts.onCrossTerm === 'function');
        var hasNextTerm = Boolean(crossOpts && crossOpts.nextTerm && typeof crossOpts.onCrossTerm === 'function');
        var hitLeftEdge = dx > 0 && st.viewingWeek <= 1 && !hasPrevTerm;
        var hitRightEdge = dx < 0 && st.viewingWeek >= st.totalWeeks && !hasNextTerm;
        var dragX;
        if (hitLeftEdge || hitRightEdge) {
          dragX = Math.max(-52, Math.min(52, dx * 0.22));
        } else {
          dragX = Math.max(-stageW * 0.65, Math.min(stageW * 0.65, dx * 0.85));
        }
        lastDragX = dragX;
        pendingDragX = dragX;
        if (!rafId && st.dragTarget) {
          if (typeof requestAnimationFrame === 'function') {
            rafId = requestAnimationFrame(flushDragTransform);
          } else {
            flushDragTransform();
          }
        }
      }
    }, { passive: false });

    function finishSwipe(ev, cancelled) {
      cancelPendingRaf();
      if (mode !== 'drag') {
        mode = 'idle';
        return;
      }
      mode = 'idle';
      if (cancelled || !ev || !ev.changedTouches || ev.changedTouches.length === 0) {
        springBack();
        return;
      }
      var dx = ev.changedTouches[0].clientX - startX;
      var elapsed = Math.max(1, Date.now() - startTime);
      var velocity = Math.abs(dx) / elapsed;
      var shouldSwitch = Math.abs(dx) >= 52 || (Math.abs(dx) >= 28 && velocity >= 0.35);
      var crossOpts = st.crossTermOpts;
      var hasPrevTerm = Boolean(crossOpts && crossOpts.prevTerm && typeof crossOpts.onCrossTerm === 'function');
      var hasNextTerm = Boolean(crossOpts && crossOpts.nextTerm && typeof crossOpts.onCrossTerm === 'function');

      if (shouldSwitch && dx < 0 && st.viewingWeek < st.totalWeeks) {
        if (TT.native) TT.native.haptic('selection');
        st.onWeekChange(st.viewingWeek + 1, { dir: 1, fromOffsetPx: lastDragX });
      } else if (shouldSwitch && dx < 0 && st.viewingWeek >= st.totalWeeks && hasNextTerm) {
        if (TT.native) TT.native.haptic('medium');
        crossOpts.onCrossTerm(crossOpts.nextTerm.id, 'next', { dir: 1, fromOffsetPx: lastDragX });
      } else if (shouldSwitch && dx > 0 && st.viewingWeek > 1) {
        if (TT.native) TT.native.haptic('selection');
        st.onWeekChange(st.viewingWeek - 1, { dir: -1, fromOffsetPx: lastDragX });
      } else if (shouldSwitch && dx > 0 && st.viewingWeek <= 1 && hasPrevTerm) {
        if (TT.native) TT.native.haptic('medium');
        crossOpts.onCrossTerm(crossOpts.prevTerm.id, 'prev', { dir: -1, fromOffsetPx: lastDragX });
      } else {
        springBack();
      }
    }

    el.addEventListener('touchend', function (ev) {
      finishSwipe(ev, false);
    }, { passive: true });

    el.addEventListener('touchcancel', function (ev) {
      finishSwipe(ev, true);
    }, { passive: true });
  }

  function prefersReducedMotion() {
    return Boolean(
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function computePeriodsSig(periods) {
    var parts = [];
    for (var i = 0; i < periods.length; i++) {
      var p = periods[i];
      parts.push(p.n + ':' + p.start + '-' + p.end);
    }
    return parts.join('|');
  }

  function animateWeekText(el, slideDir) {
    if (!el) return;
    if (typeof el.animate === 'function') {
      var fromX = slideDir > 0 ? 16 : -16;
      el.animate(
        [
          { opacity: 0.25, transform: 'translate3d(' + fromX + 'px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' }
        ],
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' }
      );
    } else {
      el.classList.remove('week-text-enter-next', 'week-text-enter-prev');
      el.classList.add(slideDir > 0 ? 'week-text-enter-next' : 'week-text-enter-prev');
    }
  }

  // 构建可复用的周视图持久骨架（仅在首次或节次作息变更时重建）
  function createWeekShell(periods, canEditPeriods, periodsSig) {
    var shell = {
      periodsSig: periodsSig,
      canEditPeriods: canEditPeriods,
      cleanupSlide: null,
      cardRefs: [],
      needsFit: false,
      ctx: {
        viewingWeek: 1,
        totalWeeks: 20,
        currentWeek: 1,
        inRange: true,
        isReadOnly: false,
        adjacentTerms: { prev: null, next: null },
        naturalTerm: null,
        handlers: null,
        courseById: Object.create(null)
      }
    };

    var card = document.createElement('section');
    card.className = 'week-card';

    var navBar = document.createElement('div');
    navBar.className = 'week-nav-bar';

    var headingBox = document.createElement('div');
    headingBox.className = 'week-nav-heading';

    var weekTitleRow = document.createElement('div');
    weekTitleRow.className = 'week-nav-title-row';

    var weekTitle = document.createElement('h2');
    weekTitle.id = 'week-current-title';
    weekTitle.className = 'week-nav-title';

    var termPillBtn = document.createElement('button');
    termPillBtn.type = 'button';
    termPillBtn.id = 'btn-week-term-switch';
    termPillBtn.className = 'week-term-pill';
    termPillBtn.setAttribute('aria-label', '切换学期课表');
    termPillBtn.hidden = true;
    termPillBtn.addEventListener('click', function () {
      var h = shell.ctx.handlers;
      if (h && typeof h.onOpenTermSwitcher === 'function') {
        if (TT.native) TT.native.haptic('selection');
        h.onOpenTermSwitcher();
      }
    });

    var nonCurrentPill = document.createElement('span');
    nonCurrentPill.className = 'week-noncurrent-pill';
    nonCurrentPill.hidden = true;

    weekTitleRow.appendChild(weekTitle);
    weekTitleRow.appendChild(termPillBtn);
    weekTitleRow.appendChild(nonCurrentPill);

    var dateSubRow = document.createElement('div');
    dateSubRow.className = 'week-nav-subrow';

    var dateSub = document.createElement('span');
    dateSub.id = 'week-date-subtitle';
    dateSub.className = 'week-nav-date';

    var countBadge = document.createElement('span');
    countBadge.className = 'count-badge count-badge-inline';

    var backTermBtn = document.createElement('button');
    backTermBtn.type = 'button';
    backTermBtn.id = 'btn-week-back-term';
    backTermBtn.className = 'btn btn-secondary btn-week-mini btn-week-back-inline';
    backTermBtn.hidden = true;
    backTermBtn.addEventListener('click', function () {
      var ctx = shell.ctx;
      if (ctx.naturalTerm && ctx.handlers && typeof ctx.handlers.onSwitchTerm === 'function') {
        if (TT.native) TT.native.haptic('selection');
        ctx.handlers.onSwitchTerm(ctx.naturalTerm.id);
      }
    });

    var backNowBtn = document.createElement('button');
    backNowBtn.type = 'button';
    backNowBtn.id = 'btn-week-today';
    backNowBtn.className = 'btn btn-secondary btn-week-mini btn-week-back-inline';
    backNowBtn.hidden = true;
    backNowBtn.addEventListener('click', function () {
      var ctx = shell.ctx;
      if (TT.native) TT.native.haptic('selection');
      if (ctx.handlers && typeof ctx.handlers.onWeekChange === 'function') {
        ctx.handlers.onWeekChange(ctx.currentWeek);
      }
    });

    dateSubRow.appendChild(dateSub);
    dateSubRow.appendChild(countBadge);
    dateSubRow.appendChild(backTermBtn);
    dateSubRow.appendChild(backNowBtn);

    headingBox.appendChild(weekTitleRow);
    headingBox.appendChild(dateSubRow);

    var controlsBox = document.createElement('div');
    controlsBox.className = 'week-nav-controls';

    var prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.id = 'btn-week-prev';
    prevBtn.className = 'btn btn-ghost btn-week-step';
    prevBtn.textContent = '‹';
    prevBtn.addEventListener('click', function () {
      var ctx = shell.ctx;
      var h = ctx.handlers;
      if (ctx.viewingWeek > 1 && h && typeof h.onWeekChange === 'function') {
        if (TT.native) TT.native.haptic('selection');
        h.onWeekChange(ctx.viewingWeek - 1);
      } else if (ctx.viewingWeek <= 1 && ctx.adjacentTerms.prev && h && typeof h.onCrossTermChange === 'function') {
        if (TT.native) TT.native.haptic('medium');
        h.onCrossTermChange(ctx.adjacentTerms.prev.id, 'prev', { dir: -1, fromOffsetPx: 0 });
      }
    });

    var weekTrigger = document.createElement('button');
    weekTrigger.type = 'button';
    weekTrigger.id = 'week-picker-select';
    weekTrigger.className = 'week-picker-trigger';
    weekTrigger.setAttribute('aria-label', '选择查看周次');

    var weekTriggerText = document.createElement('span');
    weekTriggerText.className = 'week-picker-trigger-text';

    var weekTriggerCaret = document.createElement('span');
    weekTriggerCaret.className = 'week-picker-trigger-caret';
    weekTriggerCaret.setAttribute('aria-hidden', 'true');
    weekTriggerCaret.textContent = '▾';

    weekTrigger.appendChild(weekTriggerText);
    weekTrigger.appendChild(weekTriggerCaret);

    weekTrigger.addEventListener('click', function () {
      var ctx = shell.ctx;
      if (TT.native) TT.native.haptic('selection');
      if (TT.pickers && typeof TT.pickers.openWeekPicker === 'function') {
        TT.pickers.openWeekPicker({
          totalWeeks: ctx.totalWeeks,
          currentWeek: ctx.currentWeek,
          selectedWeek: ctx.viewingWeek,
          inRange: ctx.inRange,
          onSelect: function (nextW) {
            if (ctx.handlers && typeof ctx.handlers.onWeekChange === 'function') {
              ctx.handlers.onWeekChange(nextW);
            }
          }
        });
      }
    });

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.id = 'btn-week-next';
    nextBtn.className = 'btn btn-ghost btn-week-step';
    nextBtn.textContent = '›';
    nextBtn.addEventListener('click', function () {
      var ctx = shell.ctx;
      var h = ctx.handlers;
      if (ctx.viewingWeek < ctx.totalWeeks && h && typeof h.onWeekChange === 'function') {
        if (TT.native) TT.native.haptic('selection');
        h.onWeekChange(ctx.viewingWeek + 1);
      } else if (ctx.viewingWeek >= ctx.totalWeeks && ctx.adjacentTerms.next && h && typeof h.onCrossTermChange === 'function') {
        if (TT.native) TT.native.haptic('medium');
        h.onCrossTermChange(ctx.adjacentTerms.next.id, 'next', { dir: 1, fromOffsetPx: 0 });
      }
    });

    controlsBox.appendChild(prevBtn);
    controlsBox.appendChild(weekTrigger);
    controlsBox.appendChild(nextBtn);

    navBar.appendChild(headingBox);
    navBar.appendChild(controlsBox);
    card.appendChild(navBar);

    var stage = document.createElement('div');
    stage.className = 'week-stage';

    var scrollWrap = document.createElement('div');
    scrollWrap.className = 'week-scroll';

    var grid = document.createElement('div');
    grid.className = 'week-grid';

    // 统一事件委托：1 个监听替代 ~120 个节次/格子/课程块独立监听
    grid.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || typeof target.closest !== 'function') return;
      var ctx = shell.ctx;
      if (ctx.isReadOnly) return;
      var h = ctx.handlers;
      if (!h) return;

      var courseBtn = target.closest('.course-block');
      if (courseBtn && grid.contains(courseBtn)) {
        var cid = courseBtn.getAttribute('data-course-id');
        var course = cid ? ctx.courseById[cid] : null;
        if (course && typeof h.onCourseClick === 'function') {
          h.onCourseClick(course);
        }
        return;
      }

      var slotBtn = target.closest('.grid-slot');
      if (slotBtn && grid.contains(slotBtn)) {
        var dayNum = parseInt(slotBtn.getAttribute('data-day'), 10);
        var periodNum = parseInt(slotBtn.getAttribute('data-period'), 10);
        if (dayNum >= 1 && periodNum >= 1 && typeof h.onSlotClick === 'function') {
          h.onSlotClick(dayNum, periodNum);
        }
        return;
      }

      var periodBtn = target.closest('.period-cell');
      if (periodBtn && grid.contains(periodBtn) && periodBtn.classList.contains('is-editable')) {
        var pNum = parseInt(periodBtn.getAttribute('data-period'), 10);
        if (pNum >= 1 && typeof h.onOpenPeriodsSettings === 'function') {
          if (TT.native) TT.native.haptic('selection');
          h.onOpenPeriodsSettings(pNum);
        }
      }
    });

    // 表头行
    var headerRow = document.createElement('div');
    headerRow.className = 'week-header-row';

    var cornerCell = document.createElement('div');
    cornerCell.className = 'week-corner sticky-col';
    var monthSpan = document.createElement('span');
    monthSpan.className = 'week-corner-month';
    var monthUnit = document.createElement('span');
    monthUnit.className = 'week-corner-unit';
    monthUnit.textContent = '月';
    cornerCell.appendChild(monthSpan);
    cornerCell.appendChild(monthUnit);
    headerRow.appendChild(cornerCell);

    var dayHeads = [];
    var dayDates = [];
    for (var d = 1; d <= 7; d++) {
      var dayHead = document.createElement('div');
      dayHead.className = 'week-day-head';

      var dayName = document.createElement('span');
      dayName.className = 'week-day-char';
      dayName.textContent = DAY_SHORT_LABELS[d - 1];

      var dayDate = document.createElement('span');
      dayDate.className = 'week-day-date';

      dayHead.appendChild(dayName);
      dayHead.appendChild(dayDate);
      headerRow.appendChild(dayHead);
      dayHeads.push(dayHead);
      dayDates.push(dayDate);
    }
    grid.appendChild(headerRow);

    // 主体行：首列节次 + 7 天列
    var bodyRow = document.createElement('div');
    bodyRow.className = 'week-body-row';

    var periodCol = document.createElement('div');
    periodCol.className = 'period-col sticky-col';

    for (var pIdx = 0; pIdx < periods.length; pIdx++) {
      var p = periods[pIdx];
      var pCell = document.createElement(canEditPeriods ? 'button' : 'div');
      if (canEditPeriods) {
        pCell.type = 'button';
        pCell.setAttribute('aria-label', '第 ' + p.n + ' 节 ' + p.start + ' 至 ' + p.end + '，点击调整节次作息时间');
      }
      pCell.className = 'period-cell' +
        (p.n === 4 || p.n === 8 ? ' is-break-after' : '') +
        (canEditPeriods ? ' is-editable' : '');
      pCell.style.height = ROW_HEIGHT + 'px';
      pCell.setAttribute('data-period', String(p.n));

      var pNum = document.createElement('span');
      pNum.className = 'period-num';
      pNum.textContent = String(p.n);

      var pStart = document.createElement('span');
      pStart.className = 'period-time';
      pStart.textContent = p.start;

      var pEnd = document.createElement('span');
      pEnd.className = 'period-time period-time-end';
      pEnd.textContent = p.end;

      pCell.appendChild(pNum);
      pCell.appendChild(pStart);
      pCell.appendChild(pEnd);
      periodCol.appendChild(pCell);
    }
    bodyRow.appendChild(periodCol);

    var dayCols = [];
    var courseLayers = [];
    var colHeightPx = periods.length * ROW_HEIGHT + 'px';

    for (var day = 1; day <= 7; day++) {
      var dayCol = document.createElement('div');
      dayCol.className = 'day-col';
      dayCol.style.height = colHeightPx;

      for (var j = 0; j < periods.length; j++) {
        var periodNum = periods[j].n;
        var slotBtn = document.createElement('button');
        slotBtn.type = 'button';
        slotBtn.className = 'grid-slot' + (periodNum === 4 || periodNum === 8 ? ' is-break-after' : '');
        slotBtn.style.height = ROW_HEIGHT + 'px';
        slotBtn.setAttribute('data-day', String(day));
        slotBtn.setAttribute('data-period', String(periodNum));
        slotBtn.setAttribute('aria-label', DAY_LABELS[day - 1] + '第' + periodNum + '节，点击添加课程');
        dayCol.appendChild(slotBtn);
      }

      var courseLayer = document.createElement('div');
      courseLayer.className = 'day-courses-layer';
      dayCol.appendChild(courseLayer);
      bodyRow.appendChild(dayCol);

      dayCols.push(dayCol);
      courseLayers.push(courseLayer);
    }

    grid.appendChild(bodyRow);
    scrollWrap.appendChild(grid);
    stage.appendChild(scrollWrap);
    card.appendChild(stage);

    shell.card = card;
    shell.navBar = navBar;
    shell.headingBox = headingBox;
    shell.weekTitle = weekTitle;
    shell.termPillBtn = termPillBtn;
    shell.nonCurrentPill = nonCurrentPill;
    shell.dateSub = dateSub;
    shell.countBadge = countBadge;
    shell.backTermBtn = backTermBtn;
    shell.backNowBtn = backNowBtn;
    shell.prevBtn = prevBtn;
    shell.weekTriggerText = weekTriggerText;
    shell.nextBtn = nextBtn;
    shell.stage = stage;
    shell.scrollWrap = scrollWrap;
    shell.grid = grid;
    shell.monthSpan = monthSpan;
    shell.dayHeads = dayHeads;
    shell.dayDates = dayDates;
    shell.dayCols = dayCols;
    shell.courseLayers = courseLayers;

    return shell;
  }

  // 动态自适应周视图课程卡的课程名与教室行数上限：
  // 剩余空间足够时全量展示，仅在真实超出卡片净高时按整行精准折叠（零半行截断、绝不挤出时间/单双周标签）
  var sharedMeasureRange = null;

  function measureTextLineBottoms(el, fallbackLineH) {
    var rect = el.getBoundingClientRect();
    var totalH = rect.height;
    if (totalH <= 0) return [];

    if (el.firstChild && typeof document.createRange === 'function') {
      if (!sharedMeasureRange) sharedMeasureRange = document.createRange();
      sharedMeasureRange.selectNodeContents(el);
      var rects = sharedMeasureRange.getClientRects();
      if (rects && rects.length > 0) {
        var baseTop = rect.top;
        var lineTops = [];
        var lineBottoms = [];
        var sameLineTol = Math.max(2.5, (fallbackLineH || 12) * 0.45);
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i];
          if (r.height <= 0 || r.width <= 0) continue;
          var lastIdx = lineTops.length - 1;
          if (lastIdx < 0 || Math.abs(r.top - lineTops[lastIdx]) > sameLineTol) {
            lineTops.push(r.top);
            lineBottoms.push(r.bottom);
          } else {
            if (r.top < lineTops[lastIdx]) lineTops[lastIdx] = r.top;
            if (r.bottom > lineBottoms[lastIdx]) lineBottoms[lastIdx] = r.bottom;
          }
        }
        var lineCount = lineTops.length;
        if (lineCount > 0) {
          var avgLineH = totalH / lineCount;
          var out = [];
          for (var j = 0; j < lineCount - 1; j++) {
            var boundary = ((lineBottoms[j] + lineTops[j + 1]) * 0.5) - baseTop;
            out.push(Math.max(0, boundary, (j + 1) * avgLineH));
          }
          out.push(totalH);
          return out;
        }
      }
    }

    var lh = fallbackLineH > 0 ? fallbackLineH : 12;
    var count = Math.max(1, Math.round(totalH / lh));
    var step = totalH / count;
    var fallback = [];
    for (var k = 1; k <= count; k++) {
      fallback.push(k * step);
    }
    return fallback;
  }

  function maxFitLines(heights, budget) {
    var fit = 0;
    for (var i = 0; i < heights.length; i++) {
      if (heights[i] <= budget + 0.15) {
        fit = i + 1;
      } else {
        break;
      }
    }
    return fit;
  }

  function computeBlockClamp(availH, nameHeights, locHeights, span) {
    var natNameLines = nameHeights ? nameHeights.length : 0;
    var natNameH = natNameLines > 0 ? nameHeights[natNameLines - 1] : 0;

    if (!locHeights || locHeights.length === 0) {
      if (natNameLines === 0 || natNameH <= availH + 0.15) {
        return { nameClamp: 0, locClamp: 0 };
      }
      var fitOnlyName = Math.max(1, maxFitLines(nameHeights, availH));
      return {
        nameClamp: fitOnlyName < natNameLines ? fitOnlyName : 0,
        locClamp: 0
      };
    }

    var natLocLines = locHeights.length;
    var natLocH = locHeights[natLocLines - 1];

    if (natNameLines === 0) {
      if (natLocH <= availH + 0.15) {
        return { nameClamp: 0, locClamp: 0 };
      }
      var fitOnlyLoc = Math.max(1, maxFitLines(locHeights, availH));
      return {
        nameClamp: 0,
        locClamp: fitOnlyLoc < natLocLines ? fitOnlyLoc : 0
      };
    }

    if (natNameH + natLocH <= availH + 0.15) {
      return { nameClamp: 0, locClamp: 0 };
    }

    var baseNameCap = span <= 1 ? 1 : (span === 2 ? 3 : 4);
    var nameLines = Math.min(natNameLines, baseNameCap);
    var minLocH = locHeights[0];

    while (nameLines > 1 && nameHeights[nameLines - 1] + minLocH > availH + 0.15) {
      nameLines -= 1;
    }

    var usedNameH = nameHeights[nameLines - 1];
    var remForLoc = Math.max(0, availH - usedNameH);
    var locLines = Math.max(1, Math.min(natLocLines, maxFitLines(locHeights, remForLoc)));

    if (nameLines < natNameLines) {
      var usedLocH = locHeights[locLines - 1];
      var remForName = Math.max(0, availH - usedLocH);
      var expandedName = Math.min(natNameLines, maxFitLines(nameHeights, remForName));
      if (expandedName > nameLines) {
        nameLines = expandedName;
      }
    }

    return {
      nameClamp: nameLines < natNameLines ? nameLines : 0,
      locClamp: locLines < natLocLines ? locLines : 0
    };
  }

  function fitWeekCourseBlocks(shell, resetExisting) {
    if (!shell || !shell.cardRefs || shell.cardRefs.length === 0) {
      if (shell) shell.needsFit = false;
      return;
    }
    var refs = shell.cardRefs;
    if (!shell.grid || shell.grid.clientWidth <= 0) {
      shell.needsFit = true;
      return;
    }

    if (resetExisting) {
      for (var r = 0; r < refs.length; r++) {
        var refReset = refs[r];
        if (refReset.nameEl.classList.contains('is-clamped')) {
          refReset.nameEl.classList.remove('is-clamped');
          refReset.nameEl.style.removeProperty('--tt-clamp');
        }
        if (refReset.locEl && refReset.locEl.classList.contains('is-clamped')) {
          refReset.locEl.classList.remove('is-clamped');
          refReset.locEl.style.removeProperty('--tt-clamp');
        }
      }
    }

    // 单趟纯读：按卡片变体缓存 computedStyle，零读写交错回流
    var variantMetrics = Object.create(null);
    var writes = [];

    for (var i = 0; i < refs.length; i++) {
      var ref = refs[i];
      var card = ref.card;
      var cardRect = card.getBoundingClientRect();
      if (cardRect.height <= 0) {
        shell.needsFit = true;
        return;
      }

      var vKey = (ref.isSingle ? 's' : 'm') + (ref.isNarrow ? 'n' : 'w');
      var vm = variantMetrics[vKey];
      if (!vm) {
        var cardCs = window.getComputedStyle(card);
        var nameCs = window.getComputedStyle(ref.nameEl);
        vm = {
          chromeV: (parseFloat(cardCs.borderTopWidth) || 0) +
            (parseFloat(cardCs.borderBottomWidth) || 0) +
            (parseFloat(cardCs.paddingTop) || 0) +
            (parseFloat(cardCs.paddingBottom) || 0),
          gap: parseFloat(cardCs.rowGap) || parseFloat(cardCs.gap) || 0,
          nameLH: parseFloat(nameCs.lineHeight) || (parseFloat(nameCs.fontSize) * 1.2) || 13,
          locLH: 0
        };
        variantMetrics[vKey] = vm;
      }
      if (ref.locEl && !vm.locLH) {
        var locCs = window.getComputedStyle(ref.locEl);
        vm.locLH = parseFloat(locCs.lineHeight) || (parseFloat(locCs.fontSize) * 1.2) || 12;
      }

      var itemCount = 1 + (ref.locEl ? 1 : 0) + (ref.timeEl ? 1 : 0) + (ref.weekTagEl ? 1 : 0);
      var timeH = ref.timeEl ? ref.timeEl.getBoundingClientRect().height : 0;
      var tagH = ref.weekTagEl ? ref.weekTagEl.getBoundingClientRect().height : 0;
      var availH = cardRect.height - vm.chromeV - timeH - tagH - (itemCount - 1) * vm.gap;
      if (availH <= 0) continue;

      var nameH = ref.nameEl.getBoundingClientRect().height;
      var locH = ref.locEl ? ref.locEl.getBoundingClientRect().height : 0;

      // 快速路径：课程名 + 教室全部自然放得下，零 Range 测量、零 DOM 写入
      if (nameH + locH <= availH + 0.15) continue;

      var nameHeights = measureTextLineBottoms(ref.nameEl, vm.nameLH);
      var locHeights = ref.locEl ? measureTextLineBottoms(ref.locEl, vm.locLH) : null;
      var plan = computeBlockClamp(availH, nameHeights, locHeights, ref.span);
      if (plan.nameClamp > 0 || plan.locClamp > 0) {
        writes.push({
          nameEl: ref.nameEl,
          locEl: ref.locEl,
          nameClamp: plan.nameClamp,
          locClamp: plan.locClamp
        });
      }
    }

    // 单趟纯写：仅对真正溢出的卡片设置精确行数折叠
    for (var w = 0; w < writes.length; w++) {
      var wr = writes[w];
      if (wr.nameClamp > 0) {
        wr.nameEl.style.setProperty('--tt-clamp', String(wr.nameClamp));
        wr.nameEl.classList.add('is-clamped');
      }
      if (wr.locClamp > 0 && wr.locEl) {
        wr.locEl.style.setProperty('--tt-clamp', String(wr.locClamp));
        wr.locEl.classList.add('is-clamped');
      }
    }

    shell.needsFit = false;
  }

  function refitWeekLayout(container) {
    if (!container || !container._ttWeekShell) return;
    fitWeekCourseBlocks(container._ttWeekShell, true);
  }

  // 渲染周视图（支持第几周显示、单双周筛选、左右滑动/按钮平滑翻周动画、持久化骨架复用）
  function renderWeekView(container, state, handlers, prevWeekSnapshot, reusableShell) {
    var now = (handlers && handlers.now) || new Date();
    var periods = state.periods;
    var courses = state.courses;
    var todayDay = getTodayDayIndex(now);
    var isReadOnly = Boolean(handlers && handlers.readOnly);

    var sem = state.semester || TT.store.getSemester();
    var semInfo = TT.store.getSemesterWeek(now, sem);
    var totalWeeks = semInfo.totalWeeks || 20;
    var currentWeek = semInfo.weekNum;
    var viewingWeek = handlers && typeof handlers.viewingWeek === 'number'
      ? Math.max(1, Math.min(totalWeeks, handlers.viewingWeek))
      : currentWeek;
    var isCurrentWeek = viewingWeek === currentWeek && semInfo.inRange;
    var weekDates = TT.store.getWeekDates(viewingWeek, sem);
    var onWeekChange = handlers && handlers.onWeekChange;
    var weekTransition = handlers && handlers.weekTransition;
    var animateSlide = Boolean(weekTransition && weekTransition.dir && !prefersReducedMotion());
    var slideDir = animateSlide ? (weekTransition.dir > 0 ? 1 : -1) : 0;

    var activeWeekCourses = courses.filter(function (c) {
      return TT.store.isCourseActiveInWeek(c, viewingWeek);
    });

    var activeTerm = handlers && handlers.activeTerm;
    var adjacentTerms = (handlers && handlers.adjacentTerms) || { prev: null, next: null };
    var naturalTerm = handlers && handlers.naturalTerm;
    var isViewingOtherTerm = Boolean(naturalTerm && activeTerm && naturalTerm.id !== activeTerm.id);
    var canEditPeriods = Boolean(!isReadOnly && handlers && typeof handlers.onOpenPeriodsSettings === 'function');

    var shell;
    if (reusableShell) {
      shell = reusableShell;
      if (typeof shell.cleanupSlide === 'function') {
        shell.cleanupSlide();
      }
      shell.scrollWrap.style.transition = '';
      shell.scrollWrap.style.transform = '';
      shell.scrollWrap.style.opacity = '';
      shell.scrollWrap.style.willChange = '';
    } else {
      shell = createWeekShell(periods, canEditPeriods, computePeriodsSig(periods));
      container.appendChild(shell.card);
      container._ttWeekShell = shell;
    }

    // 刷新交互上下文
    var courseById = Object.create(null);
    shell.ctx.viewingWeek = viewingWeek;
    shell.ctx.totalWeeks = totalWeeks;
    shell.ctx.currentWeek = currentWeek;
    shell.ctx.inRange = semInfo.inRange;
    shell.ctx.isReadOnly = isReadOnly;
    shell.ctx.adjacentTerms = adjacentTerms;
    shell.ctx.naturalTerm = naturalTerm;
    shell.ctx.handlers = handlers;
    shell.ctx.courseById = courseById;

    // 补丁更新顶部导航条
    shell.weekTitle.textContent = isCurrentWeek
      ? '第' + viewingWeek + '周 ' + DAY_LABELS[todayDay - 1]
      : '第' + viewingWeek + '周';

    var showTermPill = Boolean(!isReadOnly && handlers && typeof handlers.onOpenTermSwitcher === 'function');
    shell.termPillBtn.hidden = !showTermPill;
    if (showTermPill) {
      shell.termPillBtn.classList.toggle('is-other-term', isViewingOtherTerm);
      shell.termPillBtn.textContent = '🎓 ' + ((activeTerm && activeTerm.label) || '当前学期') + ' ▾';
    }

    shell.nonCurrentPill.hidden = isCurrentWeek;
    if (!isCurrentWeek) {
      shell.nonCurrentPill.textContent = isViewingOtherTerm
        ? (semInfo.rawWeek < 1 ? '待开课' : '已结课')
        : '非本周';
    }

    shell.dateSub.textContent = isCurrentWeek
      ? formatSlashDate(now)
      : formatSlashDate(weekDates[0]) + ' – ' + formatMonthDay(weekDates[6]);

    var uniqueWeekCourses = countUniqueCourseNames(activeWeekCourses);
    shell.countBadge.textContent = '本周 ' + uniqueWeekCourses + ' 门 · ' + activeWeekCourses.length + ' 时段';

    var showBackTerm = Boolean(isViewingOtherTerm && handlers && typeof handlers.onSwitchTerm === 'function');
    var showBackNow = Boolean(!showBackTerm && viewingWeek !== currentWeek);
    shell.backTermBtn.hidden = !showBackTerm;
    if (showBackTerm) {
      shell.backTermBtn.textContent = '回' + naturalTerm.label;
    }
    shell.backNowBtn.hidden = !showBackNow;
    if (showBackNow) {
      shell.backNowBtn.textContent = semInfo.inRange ? '回本周' : '回第' + currentWeek + '周';
    }

    var canCrossPrev = Boolean(adjacentTerms.prev && handlers && typeof handlers.onCrossTermChange === 'function');
    var canCrossNext = Boolean(adjacentTerms.next && handlers && typeof handlers.onCrossTermChange === 'function');

    shell.prevBtn.setAttribute('aria-label', viewingWeek <= 1 && canCrossPrev ? '上一学期 ' + adjacentTerms.prev.label : '上一周');
    shell.prevBtn.disabled = viewingWeek <= 1 && !canCrossPrev;

    shell.weekTriggerText.textContent = isCurrentWeek
      ? '第 ' + viewingWeek + ' 周 · 本周'
      : '第 ' + viewingWeek + ' 周';

    shell.nextBtn.setAttribute('aria-label', viewingWeek >= totalWeeks && canCrossNext ? '下一学期 ' + adjacentTerms.next.label : '下一周');
    shell.nextBtn.disabled = viewingWeek >= totalWeeks && !canCrossNext;

    if (animateSlide) {
      animateWeekText(shell.headingBox, slideDir);
      animateWeekText(shell.weekTriggerText, slideDir);
    }

    // 补丁更新表头月份与 7 天日期
    shell.monthSpan.textContent = String(weekDates[0].getMonth() + 1);
    for (var d = 1; d <= 7; d++) {
      var dateObj = weekDates[d - 1];
      var isTodayCol = isCurrentWeek && d === todayDay;
      shell.dayHeads[d - 1].classList.toggle('is-today', isTodayCol);
      shell.dayDates[d - 1].classList.toggle('is-today-date', isTodayCol);
      shell.dayDates[d - 1].textContent = dateObj.getDate() === 1
        ? (dateObj.getMonth() + 1) + '月'
        : String(dateObj.getDate());
    }

    // 按天分组本周课程，仅替换 .day-courses-layer 子节点
    var dayBuckets = [[], [], [], [], [], [], []];
    for (var ci = 0; ci < activeWeekCourses.length; ci++) {
      var courseItem = activeWeekCourses[ci];
      if (courseItem && courseItem.day >= 1 && courseItem.day <= 7) {
        dayBuckets[courseItem.day - 1].push(courseItem);
      }
    }

    var cardRefs = [];
    for (var day = 1; day <= 7; day++) {
      var isTodayDayCol = isCurrentWeek && day === todayDay;
      shell.dayCols[day - 1].classList.toggle('is-today', isTodayDayCol);

      var courseLayer = shell.courseLayers[day - 1];
      courseLayer.textContent = '';

      var dayCourses = dayBuckets[day - 1];
      if (dayCourses.length === 0) continue;

      var positioned = layoutDayCourses(dayCourses);
      var frag = document.createDocumentFragment();

      for (var k = 0; k < positioned.length; k++) {
        var item = positioned[k];
        var c = item.course;
        var cid = c.id ? String(c.id) : ('c_' + day + '_' + k);
        courseById[cid] = c;

        var span = c.endPeriod - c.startPeriod + 1;
        var topPx = (c.startPeriod - 1) * ROW_HEIGHT + 3;
        var heightPx = span * ROW_HEIGHT - 6;
        var isSingle = span === 1;
        var isNarrow = item.totalLanes > 1;

        var cardBtn = document.createElement('button');
        cardBtn.type = 'button';
        cardBtn.className = 'course-block' + (isSingle ? ' is-single' : '');
        cardBtn.setAttribute('data-course-id', cid);
        cardBtn.style.top = topPx + 'px';
        cardBtn.style.height = heightPx + 'px';
        cardBtn.style.backgroundColor = c.color;
        cardBtn.style.color = getContrastTextColor(c.color);

        if (isNarrow) {
          var widthPct = 100 / item.totalLanes;
          cardBtn.style.left = 'calc(' + (item.lane * widthPct) + '% + 2px)';
          cardBtn.style.width = 'calc(' + widthPct + '% - 4px)';
          cardBtn.classList.add('is-narrow');
        }

        var nameEl = document.createElement('span');
        nameEl.className = 'course-block-name';
        nameEl.textContent = c.name;
        cardBtn.appendChild(nameEl);

        var locEl = null;
        if (c.location) {
          locEl = document.createElement('span');
          locEl.className = 'course-block-loc';
          locEl.textContent = '@' + c.location;
          cardBtn.appendChild(locEl);
        }

        var customEl = null;
        if (hasDistinctCustomClock(c, periods) && span >= 2) {
          customEl = document.createElement('span');
          customEl.className = 'course-block-time';
          customEl.textContent = c.customStart + '–' + c.customEnd;
          cardBtn.appendChild(customEl);
        }

        var weekTag = null;
        if (c.weekType === 'odd' || c.weekType === 'even') {
          weekTag = document.createElement('span');
          weekTag.className = 'course-block-weektag';
          weekTag.textContent = c.weekType === 'odd' ? '单周' : '双周';
          cardBtn.appendChild(weekTag);
        }

        cardRefs.push({
          card: cardBtn,
          nameEl: nameEl,
          locEl: locEl,
          timeEl: customEl,
          weekTagEl: weekTag,
          span: span,
          isSingle: isSingle,
          isNarrow: isNarrow
        });
        frag.appendChild(cardBtn);
      }

      courseLayer.appendChild(frag);
    }

    shell.cardRefs = cardRefs;
    fitWeekCourseBlocks(shell, false);

    // 双向滑屏翻周动画（WAAPI 合成线程 60/120Hz）：使用 DOM 变更前预读取的 stageW，帧 0 零强制同步布局
    var stage = shell.stage;
    var scrollWrap = shell.scrollWrap;
    if (animateSlide && prevWeekSnapshot && prevWeekSnapshot.gridEl) {
      var fromPx = typeof weekTransition.fromOffsetPx === 'number' ? weekTransition.fromOffsetPx : 0;
      var ghostWrap = document.createElement('div');
      ghostWrap.className = 'week-slide-ghost';
      ghostWrap.setAttribute('aria-hidden', 'true');

      var ghostGrid = prevWeekSnapshot.gridEl;
      var snapScrollLeft = prevWeekSnapshot.scrollLeft || 0;
      if (snapScrollLeft > 0) {
        ghostGrid.style.transform = 'translate3d(' + (-snapScrollLeft) + 'px, 0, 0)';
        var stickyCols = ghostGrid.querySelectorAll('.sticky-col');
        for (var sc = 0; sc < stickyCols.length; sc++) {
          stickyCols[sc].style.transform = 'translate3d(' + snapScrollLeft + 'px, 0, 0)';
        }
      } else {
        ghostGrid.style.transform = '';
      }
      ghostWrap.appendChild(ghostGrid);
      stage.appendChild(ghostWrap);

      var stageW = prevWeekSnapshot.stageW || 340;
      var outEndPx = slideDir > 0 ? -stageW : stageW;
      var inStartPx = (slideDir > 0 ? stageW : -stageW) + fromPx;
      var animDuration = 300;
      var animEasing = 'cubic-bezier(0.22, 1, 0.36, 1)';
      var cleaned = false;
      var outAnim = null;
      var inAnim = null;
      var fallbackTimer = null;

      function finishSlideTransition() {
        if (cleaned) return;
        cleaned = true;
        if (shell.cleanupSlide === finishSlideTransition) {
          shell.cleanupSlide = null;
        }
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        if (outAnim) {
          try { outAnim.cancel(); } catch (e1) {}
          outAnim = null;
        }
        if (inAnim) {
          try { inAnim.cancel(); } catch (e2) {}
          inAnim = null;
        }
        if (ghostWrap.parentNode) ghostWrap.parentNode.removeChild(ghostWrap);
        scrollWrap.style.transition = '';
        scrollWrap.style.transform = '';
        scrollWrap.style.opacity = '';
        scrollWrap.style.willChange = '';
      }

      shell.cleanupSlide = finishSlideTransition;

      if (typeof scrollWrap.animate === 'function' && typeof ghostWrap.animate === 'function') {
        scrollWrap.style.willChange = 'transform, opacity';
        outAnim = ghostWrap.animate(
          [
            { transform: 'translate3d(' + fromPx.toFixed(1) + 'px, 0, 0)', opacity: 1 },
            { transform: 'translate3d(' + outEndPx.toFixed(1) + 'px, 0, 0)', opacity: 0.28 }
          ],
          { duration: animDuration, easing: animEasing, fill: 'forwards' }
        );
        inAnim = scrollWrap.animate(
          [
            { transform: 'translate3d(' + inStartPx.toFixed(1) + 'px, 0, 0)', opacity: 0.72 },
            { transform: 'translate3d(0px, 0, 0)', opacity: 1 }
          ],
          { duration: animDuration, easing: animEasing, fill: 'none' }
        );
        inAnim.onfinish = finishSlideTransition;
        inAnim.oncancel = finishSlideTransition;
        fallbackTimer = setTimeout(finishSlideTransition, animDuration + 80);
      } else {
        ghostWrap.style.transform = 'translate3d(' + fromPx.toFixed(1) + 'px, 0, 0)';
        ghostWrap.style.opacity = '1';
        scrollWrap.style.willChange = 'transform, opacity';
        scrollWrap.style.transition = 'none';
        scrollWrap.style.transform = 'translate3d(' + inStartPx.toFixed(1) + 'px, 0, 0)';
        scrollWrap.style.opacity = '0.72';
        void stage.offsetWidth;
        ghostWrap.style.transition = 'transform ' + animDuration + 'ms ' + animEasing + ', opacity 240ms ease-out';
        ghostWrap.style.transform = 'translate3d(' + outEndPx.toFixed(1) + 'px, 0, 0)';
        ghostWrap.style.opacity = '0.28';
        scrollWrap.style.transition = 'transform ' + animDuration + 'ms ' + animEasing + ', opacity 220ms ease-out';
        scrollWrap.style.transform = 'translate3d(0px, 0, 0)';
        scrollWrap.style.opacity = '1';
        fallbackTimer = setTimeout(finishSlideTransition, animDuration + 60);
      }
    }

    // 绑定或刷新左右滑动翻周手势（顶部导航条随时可滑，网格区域在滚动边缘顺滑跟手翻周；首末周无缝衔接相邻学期）
    var crossOpts = {
      prevTerm: adjacentTerms.prev,
      nextTerm: adjacentTerms.next,
      onCrossTerm: handlers && handlers.onCrossTermChange
    };
    attachWeekSwipe(shell.navBar, null, scrollWrap, viewingWeek, totalWeeks, onWeekChange, crossOpts);
    attachWeekSwipe(scrollWrap, scrollWrap, scrollWrap, viewingWeek, totalWeeks, onWeekChange, crossOpts);
  }

  function formatShortDateTime(ms) {
    var d = new Date(ms);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatHomeworkDueMeta(dueAt, nowMs) {
    var diff = dueAt - nowMs;
    var DAY_MS = 24 * 60 * 60 * 1000;
    if (diff <= 0) {
      var overMins = Math.max(1, Math.floor(Math.abs(diff) / 60000));
      var overStr;
      if (overMins < 60) overStr = overMins + '分钟';
      else if (overMins < 1440) overStr = Math.floor(overMins / 60) + '小时';
      else overStr = Math.floor(overMins / 1440) + '天';
      return {
        status: 'overdue',
        badgeText: '已超时 ' + overStr,
        dueText: '截止 ' + formatShortDateTime(dueAt)
      };
    }
    if (diff <= DAY_MS) {
      var leftMins = Math.max(1, Math.ceil(diff / 60000));
      var leftStr = leftMins < 60
        ? leftMins + '分钟'
        : Math.floor(leftMins / 60) + '小时' + (leftMins % 60 > 0 ? (leftMins % 60) + '分' : '');
      return {
        status: 'urgent',
        badgeText: '24h内 · 剩 ' + leftStr,
        dueText: '截止 ' + formatShortDateTime(dueAt)
      };
    }
    var days = Math.floor(diff / DAY_MS);
    var remHours = Math.floor((diff % DAY_MS) / 3600000);
    return {
      status: 'normal',
      badgeText: remHours > 0 ? '剩 ' + days + '天' + remHours + '小时' : '剩 ' + days + '天',
      dueText: '截止 ' + formatShortDateTime(dueAt)
    };
  }

  function getStarStripSvgTemplate(count) {
    if (STAR_STRIP_TEMPLATES[count]) return STAR_STRIP_TEMPLATES[count];
    var ns = 'http://www.w3.org/2000/svg';
    var vbW = count * 26 - 2;
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + vbW + ' 24');
    svg.setAttribute('width', String(count * 14 - 1));
    svg.setAttribute('height', '13');
    svg.setAttribute('class', 'task-star-svg is-filled');
    svg.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < count; i++) {
      var use = document.createElementNS(ns, 'use');
      use.setAttribute('href', '#tt-star');
      use.setAttribute('x', String(i * 26));
      use.setAttribute('y', '0');
      use.setAttribute('width', '24');
      use.setAttribute('height', '24');
      svg.appendChild(use);
    }
    STAR_STRIP_TEMPLATES[count] = svg;
    return svg;
  }

  function createStarStripEl(stars) {
    var count = Math.max(0, Math.min(6, parseInt(stars, 10) || 0));
    var wrap = document.createElement('span');
    wrap.className = 'task-stars-strip' + (count === 0 ? ' is-zero' : '');
    wrap.setAttribute('aria-label', count + ' 颗星重要级');
    if (count === 0) {
      wrap.textContent = '0★';
      return wrap;
    }
    wrap.appendChild(getStarStripSvgTemplate(count).cloneNode(true));
    return wrap;
  }

  function formatDateKey(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function buildTodayCourseData(state, now) {
    var todayDay = getTodayDayIndex(now);
    var semInfo = TT.store.getSemesterWeek(now, state.semester);
    var currentWeek = semInfo.rawWeek;
    var todayCourses = !semInfo.inRange
      ? []
      : state.courses
          .filter(function (c) {
            if (c.day !== todayDay) return false;
            return TT.store.isCourseActiveInWeek(c, currentWeek);
          })
          .sort(function (a, b) {
            if (a.startPeriod !== b.startPeriod) return a.startPeriod - b.startPeriod;
            return a.endPeriod - b.endPeriod;
          });
    var sigParts = [
      (state.courses && state.courses.length > 0) ? '1' : '0',
      semInfo.inRange ? '1' : '0',
      String(semInfo.weekNum),
      String(semInfo.rawWeek)
    ];
    for (var i = 0; i < todayCourses.length; i++) {
      var c = todayCourses[i];
      sigParts.push(
        (c.id || i) + ':' + c.startPeriod + '-' + c.endPeriod + ':' +
        (c.customStart || '') + '-' + (c.customEnd || '') + ':' + (c.name || '')
      );
    }
    return {
      todayDay: todayDay,
      semInfo: semInfo,
      todayCourses: todayCourses,
      courseSig: sigParts.join('|')
    };
  }

  function buildTodayPinnedData(state, nowMs) {
    var activeHomeworks = (state.homeworks || []).filter(function (h) { return h && !h.completed; });
    var pinnedNotes = (state.courseNotes || []).filter(function (n) { return n && n.pinToToday; });
    var pinnedRemarks = (state.remarks || []).filter(function (r) { return r && r.pinToToday; });

    if (TT.store && typeof TT.store.sortHomeworks === 'function') {
      activeHomeworks = TT.store.sortHomeworks(activeHomeworks, 'due', 'asc');
    }
    if (TT.store && typeof TT.store.sortCourseNotes === 'function') {
      pinnedNotes = TT.store.sortCourseNotes(pinnedNotes, 'remind', 'asc', nowMs);
    }
    if (TT.store && typeof TT.store.sortRemarks === 'function') {
      pinnedRemarks = TT.store.sortRemarks(pinnedRemarks, 'remind', 'asc', nowMs);
    }

    var hwSig = activeHomeworks.map(function (h) {
      return h.id + ':' + (h.updatedAt || 0) + ':' + h.dueAt + ':' + (h.stars || 0);
    }).join(',');
    var noteSig = pinnedNotes.map(function (n) {
      return n.id + ':' + (n.updatedAt || 0) + ':' + (n.remindEnabled ? (n.reminders ? n.reminders.length : 0) : -1) + ':' + (n.stars || 0);
    }).join(',');
    var remarkSig = pinnedRemarks.map(function (r) {
      return r.id + ':' + (r.updatedAt || 0) + ':' + (r.remindEnabled ? (r.reminders ? r.reminders.length : 0) : -1) + ':' + (r.stars || 0);
    }).join(',');

    return {
      activeHomeworks: activeHomeworks,
      pinnedNotes: pinnedNotes,
      pinnedRemarks: pinnedRemarks,
      itemsSig: hwSig + '||' + noteSig + '||' + remarkSig
    };
  }

  function getTodayCheckinKey(checkStatus, isReadOnly) {
    if (isReadOnly) return 'ro';
    if (checkStatus.state === 'checked') {
      return checkStatus.isMakeup ? 'checked:makeup' : 'checked:normal';
    }
    if (checkStatus.state === 'can_checkin') return 'can_checkin';
    if (checkStatus.state === 'can_makeup') return 'can_makeup';
    return 'upcoming';
  }

  function createTodayCheckinStatusEl(course, checkStatus, isReadOnly, handlers) {
    if (isReadOnly) {
      var roHint = document.createElement('span');
      roHint.className = 'today-item-edit';
      roHint.textContent = '只读';
      return roHint;
    }
    if (checkStatus.state === 'checked') {
      var doneTag = document.createElement('span');
      doneTag.className = checkStatus.isMakeup ? 'checkin-tag is-makeup' : 'checkin-tag is-done';
      doneTag.textContent = checkStatus.isMakeup ? '已补卡 +5' : '已打卡 +10';
      return doneTag;
    }
    if (checkStatus.state === 'can_checkin') {
      var btnCheckin = document.createElement('button');
      btnCheckin.type = 'button';
      btnCheckin.className = 'btn btn-checkin btn-today-action';
      btnCheckin.textContent = '我到教室了 ✓';
      btnCheckin.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (handlers && handlers.onCheckin) handlers.onCheckin(course, false);
      });
      return btnCheckin;
    }
    if (checkStatus.state === 'can_makeup') {
      var btnMakeup = document.createElement('button');
      btnMakeup.type = 'button';
      btnMakeup.className = 'btn btn-makeup btn-today-action';
      btnMakeup.textContent = '补卡 (+5)';
      btnMakeup.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (handlers && handlers.onCheckin) handlers.onCheckin(course, true);
      });
      return btnMakeup;
    }
    var editHint = document.createElement('span');
    editHint.className = 'today-item-edit';
    editHint.textContent = '待上课 ›';
    return editHint;
  }

  function renderTodayPinnedItems(section, pinnedData, nowMs, handlers, dynamicMeta) {
    var activeHomeworks = pinnedData.activeHomeworks;
    var pinnedNotes = pinnedData.pinnedNotes;
    var pinnedRemarks = pinnedData.pinnedRemarks;
    var totalItems = activeHomeworks.length + pinnedNotes.length + pinnedRemarks.length;

    var block = document.createElement('div');
    block.className = 'today-items-section';

    var head = document.createElement('div');
    head.className = 'today-items-head';

    var headLeft = document.createElement('div');
    headLeft.className = 'today-items-head-left';

    var title = document.createElement('h3');
    title.className = 'today-items-title';
    title.textContent = '📋 今日事项';
    headLeft.appendChild(title);

    var counts = [];
    if (activeHomeworks.length > 0) counts.push('作业 ' + activeHomeworks.length);
    if (pinnedNotes.length > 0) counts.push('记要 ' + pinnedNotes.length);
    if (pinnedRemarks.length > 0) counts.push('备注 ' + pinnedRemarks.length);
    if (counts.length > 0) {
      var countPill = document.createElement('span');
      countPill.className = 'count-badge count-badge-inline';
      countPill.textContent = counts.join(' · ');
      headLeft.appendChild(countPill);
    }

    head.appendChild(headLeft);

    if (handlers && typeof handlers.onOpenItems === 'function') {
      var allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'btn btn-ghost btn-tiny today-items-more-btn';
      allBtn.textContent = '全部事项 ›';
      allBtn.addEventListener('click', function () {
        if (TT.native) TT.native.haptic('selection');
        handlers.onOpenItems('homework');
      });
      head.appendChild(allBtn);
    }

    block.appendChild(head);

    if (totalItems === 0) {
      var emptyBox = document.createElement('div');
      emptyBox.className = 'today-items-empty';
      emptyBox.textContent = '暂无常驻今日的作业、记要或备注，点击课程旁「记一笔」或上方「备注」即可记录';
      block.appendChild(emptyBox);
      section.appendChild(block);
      return;
    }

    var listWrap = document.createElement('div');
    listWrap.className = 'today-task-list';

    // 1. 作业（常驻今日，左侧带「已完成☑️」勾选）
    for (var i = 0; i < activeHomeworks.length; i++) {
      (function (hw) {
        var dueMeta = formatHomeworkDueMeta(hw.dueAt, nowMs);
        var card = document.createElement('div');
        card.className = 'today-task-card is-homework' +
          (dueMeta.status === 'overdue' ? ' is-overdue' : (dueMeta.status === 'urgent' ? ' is-urgent' : ''));

        var checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'hw-check-btn';
        checkBtn.setAttribute('role', 'checkbox');
        checkBtn.setAttribute('aria-checked', 'false');
        checkBtn.setAttribute('aria-label', '完成作业：' + hw.content);
        checkBtn.title = '勾选已完成（完成后自动隐藏）';

        var checkBox = document.createElement('span');
        checkBox.className = 'hw-check-box';
        checkBox.setAttribute('aria-hidden', 'true');
        checkBtn.appendChild(checkBox);

        checkBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          if (handlers && typeof handlers.onToggleHomework === 'function') {
            handlers.onToggleHomework(hw);
          }
        });

        var body = document.createElement('div');
        body.className = 'today-task-body';

        var metaRow = document.createElement('div');
        metaRow.className = 'today-task-meta';

        var kindPill = document.createElement('span');
        kindPill.className = 'task-kind-pill is-homework';
        kindPill.textContent = '作业';
        metaRow.appendChild(kindPill);

        if (hw.courseName) {
          var cPill = document.createElement('span');
          cPill.className = 'task-course-pill';
          var dot = document.createElement('span');
          dot.className = 'task-course-dot';
          dot.style.backgroundColor = hw.courseColor || '#e76f51';
          cPill.appendChild(dot);
          var cTxt = document.createElement('span');
          cTxt.textContent = hw.courseName;
          cPill.appendChild(cTxt);
          metaRow.appendChild(cPill);
        }

        metaRow.appendChild(createStarStripEl(hw.stars));

        var contentEl = document.createElement('div');
        contentEl.className = 'today-task-content';
        contentEl.textContent = hw.content;

        var footRow = document.createElement('div');
        footRow.className = 'today-task-foot';

        var dueTxt = document.createElement('span');
        dueTxt.className = 'task-time-text';
        dueTxt.textContent = dueMeta.dueText;

        var statusPill = document.createElement('span');
        statusPill.className = 'task-status-pill is-' + dueMeta.status;
        statusPill.textContent = dueMeta.badgeText;

        footRow.appendChild(dueTxt);
        footRow.appendChild(statusPill);

        body.appendChild(metaRow);
        body.appendChild(contentEl);
        body.appendChild(footRow);

        card.appendChild(checkBtn);
        card.appendChild(body);

        card.addEventListener('click', function (ev) {
          if (ev.target && ev.target.closest && ev.target.closest('button')) return;
          if (handlers && typeof handlers.onEditHomework === 'function') {
            handlers.onEditHomework(hw);
          }
        });

        if (dynamicMeta) {
          dynamicMeta.hwRows.push({
            id: hw.id,
            cardEl: card,
            dueTxtEl: dueTxt,
            statusPillEl: statusPill,
            lastStatus: dueMeta.status,
            lastBadgeText: dueMeta.badgeText,
            lastDueText: dueMeta.dueText
          });
        }

        listWrap.appendChild(card);
      })(activeHomeworks[i]);
    }

    // 2. 放于「今日」的记要
    for (var j = 0; j < pinnedNotes.length; j++) {
      (function (cn) {
        var card = document.createElement('div');
        card.className = 'today-task-card is-note';

        var bar = document.createElement('span');
        bar.className = 'today-task-accent';
        bar.style.backgroundColor = cn.courseColor || '#5fa8d3';

        var body = document.createElement('div');
        body.className = 'today-task-body';

        var metaRow = document.createElement('div');
        metaRow.className = 'today-task-meta';

        var kindPill = document.createElement('span');
        kindPill.className = 'task-kind-pill is-note';
        kindPill.textContent = '记要';
        metaRow.appendChild(kindPill);

        if (cn.courseName) {
          var cPill = document.createElement('span');
          cPill.className = 'task-course-pill';
          var dot = document.createElement('span');
          dot.className = 'task-course-dot';
          dot.style.backgroundColor = cn.courseColor || '#5fa8d3';
          cPill.appendChild(dot);
          var cTxt = document.createElement('span');
          cTxt.textContent = cn.courseName;
          cPill.appendChild(cTxt);
          metaRow.appendChild(cPill);
        }

        metaRow.appendChild(createStarStripEl(cn.stars));

        var contentEl = document.createElement('div');
        contentEl.className = 'today-task-content';
        contentEl.textContent = cn.content;

        body.appendChild(metaRow);
        body.appendChild(contentEl);

        var remPill = null;
        var remText = '';
        var remPast = false;
        if (cn.remindEnabled && cn.reminders && cn.reminders.length > 0) {
          var primaryTs = TT.store && typeof TT.store.getPrimaryReminderTime === 'function'
            ? TT.store.getPrimaryReminderTime(cn, nowMs)
            : cn.reminders[0];
          remPast = primaryTs <= nowMs;
          remText = '🔔 ' + formatShortDateTime(primaryTs) + (cn.reminders.length > 1 ? ' (共' + cn.reminders.length + '次)' : '');
          var footRow = document.createElement('div');
          footRow.className = 'today-task-foot';
          remPill = document.createElement('span');
          remPill.className = 'task-remind-pill' + (remPast ? ' is-past' : '');
          remPill.textContent = remText;
          footRow.appendChild(remPill);
          body.appendChild(footRow);
        }

        card.appendChild(bar);
        card.appendChild(body);
        card.addEventListener('click', function () {
          if (handlers && typeof handlers.onEditCourseNote === 'function') {
            handlers.onEditCourseNote(cn);
          }
        });

        if (dynamicMeta) {
          dynamicMeta.noteRows.push({
            id: cn.id,
            remPillEl: remPill,
            lastRemText: remText,
            lastIsPast: remPast
          });
        }

        listWrap.appendChild(card);
      })(pinnedNotes[j]);
    }

    // 3. 放于「今日」的备注（全局重要通知）
    for (var k = 0; k < pinnedRemarks.length; k++) {
      (function (rm) {
        var card = document.createElement('div');
        card.className = 'today-task-card is-remark';

        var bar = document.createElement('span');
        bar.className = 'today-task-accent is-remark-accent';

        var body = document.createElement('div');
        body.className = 'today-task-body';

        var metaRow = document.createElement('div');
        metaRow.className = 'today-task-meta';

        var kindPill = document.createElement('span');
        kindPill.className = 'task-kind-pill is-remark';
        kindPill.textContent = '备注';
        metaRow.appendChild(kindPill);

        metaRow.appendChild(createStarStripEl(rm.stars));

        var contentEl = document.createElement('div');
        contentEl.className = 'today-task-content';
        contentEl.textContent = rm.content;

        body.appendChild(metaRow);
        body.appendChild(contentEl);

        var remPillR = null;
        var remTextR = '';
        var remPastR = false;
        if (rm.remindEnabled && rm.reminders && rm.reminders.length > 0) {
          var primaryTsR = TT.store && typeof TT.store.getPrimaryReminderTime === 'function'
            ? TT.store.getPrimaryReminderTime(rm, nowMs)
            : rm.reminders[0];
          remPastR = primaryTsR <= nowMs;
          remTextR = '🔔 ' + formatShortDateTime(primaryTsR) + (rm.reminders.length > 1 ? ' (共' + rm.reminders.length + '次)' : '');
          var footRowR = document.createElement('div');
          footRowR.className = 'today-task-foot';
          remPillR = document.createElement('span');
          remPillR.className = 'task-remind-pill' + (remPastR ? ' is-past' : '');
          remPillR.textContent = remTextR;
          footRowR.appendChild(remPillR);
          body.appendChild(footRowR);
        }

        card.appendChild(bar);
        card.appendChild(body);
        card.addEventListener('click', function () {
          if (handlers && typeof handlers.onEditRemark === 'function') {
            handlers.onEditRemark(rm);
          }
        });

        if (dynamicMeta) {
          dynamicMeta.remarkRows.push({
            id: rm.id,
            remPillEl: remPillR,
            lastRemText: remTextR,
            lastIsPast: remPastR
          });
        }

        listWrap.appendChild(card);
      })(pinnedRemarks[k]);
    }

    block.appendChild(listWrap);
    section.appendChild(block);
  }

  // 渲染今日视图（按当前周次过滤单双周，并展示学分/老师/自定义时间/备注 + 今日事项）
  function renderTodayView(container, state, handlers) {
    var now = (handlers && handlers.now) || new Date();
    var nowMs = now.getTime();
    var periods = state.periods;
    var courseData = buildTodayCourseData(state, now);
    var todayDay = courseData.todayDay;
    var semInfo = courseData.semInfo;
    var todayCourses = courseData.todayCourses;
    var isReadOnly = Boolean(handlers && handlers.readOnly);
    var pinnedData = isReadOnly ? null : buildTodayPinnedData(state, nowMs);

    var section = document.createElement('section');
    section.className = 'today-view';

    var dynamicMeta = {
      section: section,
      dateKey: formatDateKey(now),
      termId: state.activeTermId || '',
      isReadOnly: isReadOnly,
      courseSig: courseData.courseSig,
      itemsSig: pinnedData ? pinnedData.itemsSig : '',
      handlers: handlers || null,
      courseRows: [],
      hwRows: [],
      noteRows: [],
      remarkRows: []
    };

    var banner = document.createElement('div');
    banner.className = 'today-banner';

    var dateWrap = document.createElement('div');
    var dateTitle = document.createElement('h2');
    dateTitle.className = 'today-date';
    var activeTermToday = handlers && handlers.activeTerm;
    var naturalTermToday = handlers && handlers.naturalTerm;
    var termTagToday = activeTermToday && activeTermToday.termKey ? activeTermToday.label + ' · ' : '';
    var weekBadgeStr = semInfo.inRange
      ? ' · ' + termTagToday + '第 ' + semInfo.weekNum + ' 周'
      : ' · ' + termTagToday + (semInfo.rawWeek < 1 ? '待开课' : '假期/学期外');
    dateTitle.textContent = (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + DAY_FULL_LABELS[todayDay - 1] + weekBadgeStr;

    var uniqueTodayCount = countUniqueCourseNames(todayCourses);
    var dateSub = document.createElement('p');
    dateSub.className = 'today-sub';
    if (todayCourses.length === 0) {
      dateSub.textContent = '今天没有排课，好好安排自由时间吧';
    } else if (uniqueTodayCount === todayCourses.length) {
      dateSub.textContent = '今天共有 ' + uniqueTodayCount + ' 门课程安排';
    } else {
      dateSub.textContent = '今天共有 ' + uniqueTodayCount + ' 门课（' + todayCourses.length + ' 个时段）';
    }

    dateWrap.appendChild(dateTitle);
    dateWrap.appendChild(dateSub);

    var bannerActions = document.createElement('div');
    bannerActions.className = 'today-banner-actions';

    var addTodayBtn = document.createElement('button');
    addTodayBtn.type = 'button';
    addTodayBtn.className = 'btn btn-secondary btn-compact';
    addTodayBtn.textContent = '+ 今日加课';
    addTodayBtn.addEventListener('click', function () {
      if (handlers.onSlotClick) {
        handlers.onSlotClick(todayDay, 1);
      }
    });

    var addRemarkBtn = document.createElement('button');
    addRemarkBtn.type = 'button';
    addRemarkBtn.id = 'btn-today-remark';
    addRemarkBtn.className = 'btn btn-primary btn-compact';
    addRemarkBtn.textContent = '📝 备注';
    addRemarkBtn.addEventListener('click', function () {
      if (TT.native) TT.native.haptic('selection');
      if (handlers && typeof handlers.onAddRemark === 'function') {
        handlers.onAddRemark();
      }
    });

    bannerActions.appendChild(addTodayBtn);
    bannerActions.appendChild(addRemarkBtn);

    banner.appendChild(dateWrap);
    if (!isReadOnly) {
      banner.appendChild(bannerActions);
    }
    section.appendChild(banner);

    if (todayCourses.length === 0) {
      var freeCard = document.createElement('div');
      freeCard.className = 'today-free-card';

      var freeIcon = document.createElement('div');
      freeIcon.className = 'today-free-icon';
      freeIcon.setAttribute('aria-hidden', 'true');
      freeIcon.textContent = '📚';

      var freeText = document.createElement('p');
      freeText.className = 'today-free-text';
      if (!state.courses || state.courses.length === 0) {
        freeText.textContent = '当前学期还没有课程，点击上方「+ 今日加课」或导入课表吧';
      } else if (!semInfo.inRange && naturalTermToday && activeTermToday && naturalTermToday.id !== activeTermToday.id) {
        freeText.textContent = '当前查看的是「' + activeTermToday.label + '」，今天正值「' + naturalTermToday.label + '」上课期间';
      } else {
        freeText.textContent = '今天没课，去图书馆逛逛？';
      }

      freeCard.appendChild(freeIcon);
      freeCard.appendChild(freeText);
      if ((!state.courses || state.courses.length === 0) && handlers && handlers.onOpenImport) {
        var emptyTodayImportBtn = document.createElement('button');
        emptyTodayImportBtn.type = 'button';
        emptyTodayImportBtn.className = 'btn btn-secondary';
        emptyTodayImportBtn.textContent = '📥 导入课表';
        emptyTodayImportBtn.addEventListener('click', function () {
          handlers.onOpenImport();
        });
        freeCard.appendChild(emptyTodayImportBtn);
      } else if (!semInfo.inRange && naturalTermToday && activeTermToday && naturalTermToday.id !== activeTermToday.id && handlers && typeof handlers.onSwitchTerm === 'function') {
        var backCurTermBtn = document.createElement('button');
        backCurTermBtn.type = 'button';
        backCurTermBtn.className = 'btn btn-primary';
        backCurTermBtn.textContent = '切回「' + naturalTermToday.label + '」查看今日课表';
        backCurTermBtn.addEventListener('click', function () {
          if (TT.native) TT.native.haptic('selection');
          handlers.onSwitchTerm(naturalTermToday.id);
        });
        freeCard.appendChild(backCurTermBtn);
      }
      section.appendChild(freeCard);
      if (!isReadOnly) {
        renderTodayPinnedItems(section, pinnedData, nowMs, handlers, dynamicMeta);
      }
      container.appendChild(section);
      container._ttTodayMeta = dynamicMeta;
      return;
    }

    var list = document.createElement('div');
    list.className = 'today-list';

    for (var i = 0; i < todayCourses.length; i++) {
      (function (c) {
        var periodRange = c.startPeriod === c.endPeriod
          ? '第 ' + c.startPeriod + ' 节'
          : '第 ' + c.startPeriod + '–' + c.endPeriod + ' 节';
        var timeRange = getClockRangeText(c, periods);

        var itemCard = document.createElement('div');
        itemCard.className = 'today-item';

        var bar = document.createElement('span');
        bar.className = 'today-item-bar';
        bar.style.backgroundColor = c.color;

        var body = document.createElement('div');
        body.className = 'today-item-body';
        if (!isReadOnly) {
          body.setAttribute('role', 'button');
          body.setAttribute('tabindex', '0');
          body.setAttribute('aria-label', '编辑课程 ' + c.name);
        }

        var metaRow = document.createElement('div');
        metaRow.className = 'today-item-meta';

        var pBadge = document.createElement('span');
        pBadge.className = 'today-period-badge';
        pBadge.textContent = periodRange;
        metaRow.appendChild(pBadge);

        if (timeRange) {
          var timeSpan = document.createElement('span');
          timeSpan.className = 'today-time';
          timeSpan.textContent = timeRange + (hasDistinctCustomClock(c, periods) ? ' (自定义)' : '');
          metaRow.appendChild(timeSpan);
        }

        if (c.weekType === 'odd' || c.weekType === 'even') {
          var wtBadge = document.createElement('span');
          wtBadge.className = 'today-weektype-badge';
          wtBadge.textContent = c.weekType === 'odd' ? '单周' : '双周';
          metaRow.appendChild(wtBadge);
        }

        if (c.credits) {
          var creditBadge = document.createElement('span');
          creditBadge.className = 'today-credit-badge';
          creditBadge.textContent = c.credits + ' 学分';
          metaRow.appendChild(creditBadge);
        }

        var titleEl = document.createElement('div');
        titleEl.className = 'today-item-name';
        titleEl.textContent = c.name;

        body.appendChild(metaRow);
        body.appendChild(titleEl);

        var detailParts = [];
        if (c.location) detailParts.push('地点：' + c.location);
        if (c.teacher) detailParts.push('老师：' + c.teacher);
        if (detailParts.length > 0) {
          var locEl = document.createElement('div');
          locEl.className = 'today-item-loc';
          locEl.textContent = detailParts.join(' · ');
          body.appendChild(locEl);
        }

        if (c.notes) {
          var noteEl = document.createElement('div');
          noteEl.className = 'today-item-note';
          noteEl.textContent = '备注：' + c.notes;
          body.appendChild(noteEl);
        }

        var actionZone = document.createElement('div');
        actionZone.className = 'today-item-actions';

        var checkStatus = TT.growth
          ? TT.growth.getCourseTodayCheckinStatus(c, now, state)
          : { state: 'upcoming', isMakeup: false };

        if (!isReadOnly && handlers && typeof handlers.onQuickNote === 'function') {
          var btnQuickNote = document.createElement('button');
          btnQuickNote.type = 'button';
          btnQuickNote.className = 'btn btn-quick-note';
          btnQuickNote.textContent = '记一笔';
          btnQuickNote.setAttribute('aria-label', '为 ' + c.name + ' 记一笔（作业或记要）');
          btnQuickNote.addEventListener('click', function (ev) {
            ev.stopPropagation();
            if (TT.native) TT.native.haptic('selection');
            handlers.onQuickNote(c);
          });
          actionZone.appendChild(btnQuickNote);
        }

        var statusKey = getTodayCheckinKey(checkStatus, isReadOnly);
        var statusNode = createTodayCheckinStatusEl(c, checkStatus, isReadOnly, handlers);
        actionZone.appendChild(statusNode);

        dynamicMeta.courseRows.push({
          course: c,
          actionZone: actionZone,
          statusNode: statusNode,
          lastStatusKey: statusKey
        });

        itemCard.appendChild(bar);
        itemCard.appendChild(body);
        itemCard.appendChild(actionZone);

        if (!isReadOnly) {
          itemCard.addEventListener('click', function (ev) {
            if (ev.target && ev.target.closest && ev.target.closest('button')) return;
            if (handlers.onCourseClick) {
              handlers.onCourseClick(c);
            }
          });
          body.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              if (handlers.onCourseClick) handlers.onCourseClick(c);
            }
          });
        }

        list.appendChild(itemCard);
      })(todayCourses[i]);
    }

    section.appendChild(list);
    if (!isReadOnly) {
      renderTodayPinnedItems(section, pinnedData, nowMs, handlers, dynamicMeta);
    }
    container.appendChild(section);
    container._ttTodayMeta = dynamicMeta;
  }

  // 原地刷新今日视图动态状态（打卡按钮窗口、作业倒计时/超时样式、记要与备注提醒状态），不清空 DOM
  function refreshTodayDynamic(container, state, now) {
    if (!container || !state) return false;
    var meta = container._ttTodayMeta;
    if (!meta || !meta.section || meta.section.parentNode !== container) return false;

    var curNow = now || new Date();
    var nowMs = curNow.getTime();
    if (formatDateKey(curNow) !== meta.dateKey) return false;
    if ((state.activeTermId || '') !== meta.termId) return false;

    var courseData = buildTodayCourseData(state, curNow);
    if (courseData.courseSig !== meta.courseSig) return false;

    var pinnedData = null;
    if (!meta.isReadOnly) {
      pinnedData = buildTodayPinnedData(state, nowMs);
      if (pinnedData.itemsSig !== meta.itemsSig) return false;
    }

    // 1. 原地更新每节课的打卡状态按钮/徽标
    var todayCourses = courseData.todayCourses;
    if (todayCourses.length !== meta.courseRows.length) return false;
    if (!meta.isReadOnly) {
      for (var i = 0; i < todayCourses.length; i++) {
        var row = meta.courseRows[i];
        var c = todayCourses[i];
        row.course = c;
        var checkStatus = TT.growth
          ? TT.growth.getCourseTodayCheckinStatus(c, curNow, state)
          : { state: 'upcoming', isMakeup: false };
        var nextKey = getTodayCheckinKey(checkStatus, false);
        if (nextKey !== row.lastStatusKey) {
          var nextNode = createTodayCheckinStatusEl(c, checkStatus, false, meta.handlers);
          if (row.statusNode && row.statusNode.parentNode === row.actionZone) {
            row.actionZone.replaceChild(nextNode, row.statusNode);
          } else {
            row.actionZone.appendChild(nextNode);
          }
          row.statusNode = nextNode;
          row.lastStatusKey = nextKey;
        }
      }
    }

    // 2. 原地更新作业截止倒计时、urgent/overdue 胶囊与卡片边框态
    if (pinnedData) {
      var hws = pinnedData.activeHomeworks;
      if (hws.length !== meta.hwRows.length) return false;
      for (var hIdx = 0; hIdx < hws.length; hIdx++) {
        var hwRow = meta.hwRows[hIdx];
        var hw = hws[hIdx];
        if (hwRow.id !== hw.id) return false;
        var dueMeta = formatHomeworkDueMeta(hw.dueAt, nowMs);
        if (dueMeta.status !== hwRow.lastStatus) {
          hwRow.cardEl.classList.toggle('is-overdue', dueMeta.status === 'overdue');
          hwRow.cardEl.classList.toggle('is-urgent', dueMeta.status === 'urgent');
          hwRow.statusPillEl.className = 'task-status-pill is-' + dueMeta.status;
          hwRow.lastStatus = dueMeta.status;
        }
        if (dueMeta.badgeText !== hwRow.lastBadgeText) {
          hwRow.statusPillEl.textContent = dueMeta.badgeText;
          hwRow.lastBadgeText = dueMeta.badgeText;
        }
        if (dueMeta.dueText !== hwRow.lastDueText) {
          hwRow.dueTxtEl.textContent = dueMeta.dueText;
          hwRow.lastDueText = dueMeta.dueText;
        }
      }

      // 3. 原地更新记要提醒状态胶囊
      var notes = pinnedData.pinnedNotes;
      if (notes.length !== meta.noteRows.length) return false;
      for (var nIdx = 0; nIdx < notes.length; nIdx++) {
        var nRow = meta.noteRows[nIdx];
        var cn = notes[nIdx];
        if (nRow.id !== cn.id) return false;
        var hasRemN = Boolean(cn.remindEnabled && cn.reminders && cn.reminders.length > 0);
        if (hasRemN !== Boolean(nRow.remPillEl)) return false;
        if (hasRemN) {
          var primaryTs = TT.store && typeof TT.store.getPrimaryReminderTime === 'function'
            ? TT.store.getPrimaryReminderTime(cn, nowMs)
            : cn.reminders[0];
          var isPastN = primaryTs <= nowMs;
          var remTextN = '🔔 ' + formatShortDateTime(primaryTs) + (cn.reminders.length > 1 ? ' (共' + cn.reminders.length + '次)' : '');
          if (isPastN !== nRow.lastIsPast) {
            nRow.remPillEl.classList.toggle('is-past', isPastN);
            nRow.lastIsPast = isPastN;
          }
          if (remTextN !== nRow.lastRemText) {
            nRow.remPillEl.textContent = remTextN;
            nRow.lastRemText = remTextN;
          }
        }
      }

      // 4. 原地更新备注提醒状态胶囊
      var remarks = pinnedData.pinnedRemarks;
      if (remarks.length !== meta.remarkRows.length) return false;
      for (var rIdx = 0; rIdx < remarks.length; rIdx++) {
        var rRow = meta.remarkRows[rIdx];
        var rm = remarks[rIdx];
        if (rRow.id !== rm.id) return false;
        var hasRemR = Boolean(rm.remindEnabled && rm.reminders && rm.reminders.length > 0);
        if (hasRemR !== Boolean(rRow.remPillEl)) return false;
        if (hasRemR) {
          var primaryTsR = TT.store && typeof TT.store.getPrimaryReminderTime === 'function'
            ? TT.store.getPrimaryReminderTime(rm, nowMs)
            : rm.reminders[0];
          var isPastR = primaryTsR <= nowMs;
          var remTextR = '🔔 ' + formatShortDateTime(primaryTsR) + (rm.reminders.length > 1 ? ' (共' + rm.reminders.length + '次)' : '');
          if (isPastR !== rRow.lastIsPast) {
            rRow.remPillEl.classList.toggle('is-past', isPastR);
            rRow.lastIsPast = isPastR;
          }
          if (remTextR !== rRow.lastRemText) {
            rRow.remPillEl.textContent = remTextR;
            rRow.lastRemText = remTextR;
          }
        }
      }
    }

    return true;
  }

  // 入口渲染方法
  function render(container, view, state, handlers) {
    if (view === 'today') {
      container._ttWeekShell = null;
      container.textContent = '';
      renderTodayView(container, state, handlers);
      return;
    }

    container._ttTodayMeta = null;
    if (!state.courses || state.courses.length === 0) {
      container._ttWeekShell = null;
      container.textContent = '';
      renderEmptyState(container, handlers);
      return;
    }

    var periods = state.periods;
    var isReadOnly = Boolean(handlers && handlers.readOnly);
    var canEditPeriods = Boolean(!isReadOnly && handlers && typeof handlers.onOpenPeriodsSettings === 'function');
    var periodsSig = computePeriodsSig(periods);
    var existingShell = container._ttWeekShell;
    var canReuse = Boolean(
      existingShell &&
      existingShell.card &&
      existingShell.card.parentNode === container &&
      existingShell.periodsSig === periodsSig &&
      existingShell.canEditPeriods === canEditPeriods
    );

    // 在任何 DOM 变更前读取布局尺寸并捕获上一周残影快照，消除滑屏首帧强制同步布局
    var prevWeekSnapshot = null;
    if (handlers && handlers.weekTransition && handlers.weekTransition.dir && !prefersReducedMotion() && container) {
      var prevScroll = canReuse ? existingShell.scrollWrap : container.querySelector('.week-scroll');
      var prevGrid = canReuse ? existingShell.grid : (prevScroll ? prevScroll.querySelector('.week-grid') : null);
      if (prevScroll && prevGrid) {
        var measuredScrollLeft = prevScroll.scrollLeft || 0;
        var measuredStageW = prevScroll.clientWidth || (canReuse ? existingShell.stage.clientWidth : 0) || 340;
        prevWeekSnapshot = {
          gridEl: canReuse ? prevGrid.cloneNode(true) : prevGrid,
          scrollLeft: measuredScrollLeft,
          stageW: measuredStageW
        };
      }
    }

    if (canReuse) {
      renderWeekView(container, state, handlers, prevWeekSnapshot, existingShell);
    } else {
      container._ttWeekShell = null;
      container.textContent = '';
      renderWeekView(container, state, handlers, prevWeekSnapshot, null);
    }
  }

  // ==================== 完整大学课程多时段表单弹窗 ====================
  var formDom = {};
  var formHooks = {};
  var editingCourseId = null;
  var selectedColor = '#e76f51';
  var formSlots = [];
  var conflictConfirmedKey = null;

  function createDefaultSlot(opts) {
    var o = opts || {};
    var sem = TT.store.getSemester();
    var totalWeeks = sem.totalWeeks || 20;
    var sp = o.startPeriod || 1;
    var ep = o.endPeriod || Math.min(TT.store.getPeriods().length, sp + 1);
    if (o.endPeriod !== undefined) ep = o.endPeriod;
    return {
      startWeek: o.startWeek || 1,
      endWeek: o.endWeek || totalWeeks,
      weekType: o.weekType === 'odd' || o.weekType === 'even' ? o.weekType : 'all',
      day: o.day || getTodayDayIndex(),
      startPeriod: sp,
      endPeriod: Math.max(sp, ep),
      useCustomTime: Boolean(o.customStart && o.customEnd),
      customStart: o.customStart || '',
      customEnd: o.customEnd || '',
      location: o.location || '',
      teacher: o.teacher || '',
      notes: o.notes || ''
    };
  }

  function cloneSlot(s) {
    return {
      startWeek: s.startWeek,
      endWeek: s.endWeek,
      weekType: s.weekType,
      day: s.day,
      startPeriod: s.startPeriod,
      endPeriod: s.endPeriod,
      useCustomTime: s.useCustomTime,
      customStart: s.customStart,
      customEnd: s.customEnd,
      location: s.location,
      teacher: s.teacher,
      notes: s.notes
    };
  }

  function showFormError(msg) {
    if (!msg) {
      formDom.errorBox.hidden = true;
      formDom.errorBox.textContent = '';
      return;
    }
    formDom.errorBox.textContent = msg;
    formDom.errorBox.hidden = false;
  }

  function buildAllConflictsKey() {
    var parts = [editingCourseId || 'new'];
    for (var i = 0; i < formSlots.length; i++) {
      var s = formSlots[i];
      parts.push([s.day, s.startPeriod, s.endPeriod, s.startWeek, s.endWeek, s.weekType].join(','));
    }
    return parts.join('|');
  }

  function collectAllConflicts() {
    var all = [];
    var seen = Object.create(null);
    for (var i = 0; i < formSlots.length; i++) {
      var s = formSlots[i];
      if (s.endPeriod < s.startPeriod || s.endWeek < s.startWeek) continue;
      var excludeId = i === 0 ? editingCourseId : null;
      var hits = TT.store.findConflicts(s.day, s.startPeriod, s.endPeriod, excludeId, {
        startWeek: s.startWeek,
        endWeek: s.endWeek,
        weekType: s.weekType
      });
      for (var j = 0; j < hits.length; j++) {
        var h = hits[j];
        var key = h.id + ':' + i;
        if (!seen[key]) {
          seen[key] = true;
          all.push({ slotIndex: i, course: h });
        }
      }
      // 同一表单内不同时段相互重叠检测
      for (var m = i + 1; m < formSlots.length; m++) {
        var s2 = formSlots[m];
        if (s2.endPeriod < s2.startPeriod || s2.endWeek < s2.startWeek) continue;
        if (s.day === s2.day && s.startPeriod <= s2.endPeriod && s.endPeriod >= s2.startPeriod && TT.store.weeksOverlap(s, s2)) {
          all.push({ slotIndex: i, selfOverlapWith: m });
        }
      }
    }
    return all;
  }

  function formatConflictSummary(conflicts, requireConfirmStep) {
    var parts = conflicts.map(function (item) {
      if (item.selfOverlapWith !== undefined) {
        return '时段' + (item.slotIndex + 1) + '与时段' + (item.selfOverlapWith + 1) + '时间重叠';
      }
      var c = item.course;
      var range = c.startPeriod === c.endPeriod
        ? '第 ' + c.startPeriod + ' 节'
        : '第 ' + c.startPeriod + '–' + c.endPeriod + ' 节';
      var wt = c.weekType === 'odd' ? '·单周' : (c.weekType === 'even' ? '·双周' : '');
      return '时段' + (item.slotIndex + 1) + '与「' + c.name + '（' + DAY_LABELS[c.day - 1] + ' ' + range + wt + '）」重叠';
    });
    if (requireConfirmStep) {
      return '排课冲突：' + parts.join('；') + '。如需同时保留，请再次点击「仍然保存」。';
    }
    return '提示：' + parts.join('；') + '，保存前将再次确认（注：单周与双周同节不会冲突）。';
  }

  function updateConflictBanner(requireConfirmStep) {
    var conflicts = collectAllConflicts();
    if (conflicts.length === 0) {
      formDom.conflictBox.hidden = true;
      formDom.conflictBox.textContent = '';
      formDom.saveBtn.textContent = '保存';
      conflictConfirmedKey = null;
      return [];
    }
    formDom.conflictBox.textContent = formatConflictSummary(conflicts, requireConfirmStep);
    formDom.conflictBox.hidden = false;
    formDom.saveBtn.textContent = requireConfirmStep ? '仍然保存' : '保存';
    return conflicts;
  }

  function renderColorPicker() {
    var colors = TT.store.getPresetColors();
    formDom.colorList.textContent = '';
    for (var i = 0; i < colors.length; i++) {
      (function (item) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-swatch' + (item.value.toLowerCase() === selectedColor.toLowerCase() ? ' is-selected' : '');
        btn.style.backgroundColor = item.value;
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-label', item.name);
        btn.setAttribute('aria-checked', item.value.toLowerCase() === selectedColor.toLowerCase() ? 'true' : 'false');
        btn.setAttribute('data-color', item.value);
        btn.addEventListener('click', function () {
          setSelectedColor(item.value);
        });
        formDom.colorList.appendChild(btn);
      })(colors[i]);
    }
    if (formDom.customColorInput) {
      formDom.customColorInput.value = /^#[0-9a-f]{6}$/i.test(selectedColor) ? selectedColor : '#e76f51';
    }
  }

  function setSelectedColor(color) {
    selectedColor = color;
    var swatches = formDom.colorList.querySelectorAll('.color-swatch');
    for (var i = 0; i < swatches.length; i++) {
      var active = swatches[i].getAttribute('data-color').toLowerCase() === color.toLowerCase();
      swatches[i].classList.toggle('is-selected', active);
      swatches[i].setAttribute('aria-checked', active ? 'true' : 'false');
    }
    if (formDom.customColorInput && /^#[0-9a-f]{6}$/i.test(color)) {
      formDom.customColorInput.value = color;
    }
  }

  var editorSlotCtx = null;

  function createSlotPickerBtn(text, ariaLabel) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'picker-trigger-btn picker-trigger-sm';
    if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
    var spanTxt = document.createElement('span');
    spanTxt.className = 'picker-trigger-text';
    spanTxt.textContent = text;
    var spanArr = document.createElement('span');
    spanArr.className = 'picker-trigger-arrow';
    spanArr.setAttribute('aria-hidden', 'true');
    spanArr.textContent = '▾';
    btn.appendChild(spanTxt);
    btn.appendChild(spanArr);
    btn._labelEl = spanTxt;
    return btn;
  }

  function buildEditorSlotContext() {
    var periods = TT.store.getPeriods();
    var sem = TT.store.getSemester();
    var maxWeeks = Math.max(sem.totalWeeks || 20, 20);
    for (var mw = 0; mw < formSlots.length; mw++) {
      if (formSlots[mw].endWeek > maxWeeks) maxWeeks = Math.min(30, formSlots[mw].endWeek);
    }
    var weekOptions = [];
    for (var wk = 1; wk <= maxWeeks; wk++) {
      weekOptions.push({ value: wk, label: '第' + wk + '周' });
    }
    var startPeriodOpts = periods.map(function (p) {
      return { value: p.n, label: '第' + p.n + '节', sub: p.start + ' 上课' };
    });
    var endPeriodOpts = periods.map(function (p) {
      return { value: p.n, label: '第' + p.n + '节', sub: p.end + ' 下课' };
    });
    return {
      periods: periods,
      maxWeeks: maxWeeks,
      weekOptions: weekOptions,
      startPeriodOpts: startPeriodOpts,
      endPeriodOpts: endPeriodOpts
    };
  }

  function syncSlotCardHeaders() {
    var cards = formDom.slotsList.children;
    var canDelete = formSlots.length > 1;
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (card._titleEl) card._titleEl.textContent = '时段 ' + (i + 1);
      if (card._delBtn) card._delBtn.hidden = !canDelete;
    }
  }

  function createSlotCardEl(s, ctx) {
    var periods = ctx.periods;
    var maxWeeks = ctx.maxWeeks;
    var weekOptions = ctx.weekOptions;
    var startPeriodOpts = ctx.startPeriodOpts;
    var endPeriodOpts = ctx.endPeriodOpts;

    var card = document.createElement('div');
    card.className = 'slot-card';

    // 卡片头：时段N + 复制 + 删除
    var head = document.createElement('div');
    head.className = 'slot-card-head';

    var label = document.createElement('span');
    label.className = 'slot-card-title';
    card._titleEl = label;

    var actions = document.createElement('div');
    actions.className = 'slot-card-actions';

    var dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'btn-slot-action is-copy';
    dupBtn.textContent = '复制';
    dupBtn.addEventListener('click', function () {
      var curIdx = formSlots.indexOf(s);
      if (curIdx < 0) return;
      var copy = cloneSlot(s);
      formSlots.splice(curIdx + 1, 0, copy);
      conflictConfirmedKey = null;
      var newCard = createSlotCardEl(copy, editorSlotCtx || ctx);
      formDom.slotsList.insertBefore(newCard, card.nextSibling);
      syncSlotCardHeaders();
      updateConflictBanner(false);
    });
    actions.appendChild(dupBtn);

    var delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-slot-action is-del';
    delBtn.textContent = '删除';
    delBtn.hidden = formSlots.length <= 1;
    delBtn.addEventListener('click', function () {
      if (formSlots.length <= 1) return;
      var curIdx = formSlots.indexOf(s);
      if (curIdx < 0) return;
      formSlots.splice(curIdx, 1);
      conflictConfirmedKey = null;
      if (card.parentNode) card.parentNode.removeChild(card);
      syncSlotCardHeaders();
      updateConflictBanner(false);
    });
    card._delBtn = delBtn;
    actions.appendChild(delBtn);

    head.appendChild(label);
    head.appendChild(actions);
    card.appendChild(head);

    // 周数行：开始周 - 结束周 + 单双周（全部使用温暖风格自定义底部抽屉选择器）
    var weekRow = document.createElement('div');
    weekRow.className = 'slot-field-grid slot-field-weeks';

    var swField = document.createElement('div');
    swField.className = 'form-field';
    var swLabel = document.createElement('span');
    swLabel.className = 'form-label-sm';
    swLabel.textContent = '起始周';
    var swBtn = createSlotPickerBtn('第 ' + s.startWeek + ' 周', '选择起始周');

    var ewField = document.createElement('div');
    ewField.className = 'form-field';
    var ewLabel = document.createElement('span');
    ewLabel.className = 'form-label-sm';
    ewLabel.textContent = '结束周';
    var ewBtn = createSlotPickerBtn('第 ' + s.endWeek + ' 周', '选择结束周');

    swBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openOptionPicker({
        title: '选择起始周',
        options: weekOptions,
        selectedValue: s.startWeek,
        columns: 5,
        onSelect: function (val) {
          s.startWeek = parseInt(val, 10) || 1;
          swBtn._labelEl.textContent = '第 ' + s.startWeek + ' 周';
          if (s.endWeek < s.startWeek) {
            s.endWeek = s.startWeek;
            ewBtn._labelEl.textContent = '第 ' + s.endWeek + ' 周';
          }
          conflictConfirmedKey = null;
          showFormError('');
          updateConflictBanner(false);
        }
      });
    });
    swField.appendChild(swLabel);
    swField.appendChild(swBtn);

    ewBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openOptionPicker({
        title: '选择结束周',
        options: weekOptions,
        selectedValue: s.endWeek,
        columns: 5,
        onSelect: function (val) {
          s.endWeek = parseInt(val, 10) || maxWeeks;
          ewBtn._labelEl.textContent = '第 ' + s.endWeek + ' 周';
          conflictConfirmedKey = null;
          if (s.endWeek < s.startWeek) showFormError('结束周不能小于起始周');
          else showFormError('');
          updateConflictBanner(false);
        }
      });
    });
    ewField.appendChild(ewLabel);
    ewField.appendChild(ewBtn);

    var wtField = document.createElement('div');
    wtField.className = 'form-field';
    var wtLabel = document.createElement('span');
    wtLabel.className = 'form-label-sm';
    wtLabel.textContent = '单双周';
    var wtBtn = createSlotPickerBtn(SLOT_WEEK_TYPE_LABELS[s.weekType] || '每周', '选择单双周');
    wtBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openOptionPicker({
        title: '选择单双周',
        options: SLOT_WEEK_TYPE_OPTIONS,
        selectedValue: s.weekType,
        columns: 3,
        onSelect: function (val) {
          s.weekType = String(val || 'all');
          wtBtn._labelEl.textContent = SLOT_WEEK_TYPE_LABELS[s.weekType] || '每周';
          conflictConfirmedKey = null;
          updateConflictBanner(false);
        }
      });
    });
    wtField.appendChild(wtLabel);
    wtField.appendChild(wtBtn);

    weekRow.appendChild(swField);
    weekRow.appendChild(ewField);
    weekRow.appendChild(wtField);
    card.appendChild(weekRow);

    // 节数行：星期 + 开始节 + 结束节
    var periodRow = document.createElement('div');
    periodRow.className = 'slot-field-grid slot-field-weeks';

    var dayField = document.createElement('div');
    dayField.className = 'form-field';
    var dayLabel = document.createElement('span');
    dayLabel.className = 'form-label-sm';
    dayLabel.textContent = '星期';
    var dayBtn = createSlotPickerBtn(DAY_LABELS[(s.day || 1) - 1] || '周一', '选择星期');
    dayBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openOptionPicker({
        title: '选择星期',
        options: SLOT_DAY_OPTIONS,
        selectedValue: s.day,
        columns: 4,
        onSelect: function (val) {
          s.day = parseInt(val, 10) || 1;
          dayBtn._labelEl.textContent = DAY_LABELS[s.day - 1] || '周一';
          conflictConfirmedKey = null;
          updateConflictBanner(false);
        }
      });
    });
    dayField.appendChild(dayLabel);
    dayField.appendChild(dayBtn);

    var spField = document.createElement('div');
    spField.className = 'form-field';
    var spLabel = document.createElement('span');
    spLabel.className = 'form-label-sm';
    spLabel.textContent = '开始节次';
    var spBtn = createSlotPickerBtn('第' + s.startPeriod + '节', '选择开始节次');

    var epField = document.createElement('div');
    epField.className = 'form-field';
    var epLabel = document.createElement('span');
    epLabel.className = 'form-label-sm';
    epLabel.textContent = '结束节次';
    var epBtn = createSlotPickerBtn('第' + s.endPeriod + '节', '选择结束节次');

    spBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openOptionPicker({
        title: '选择开始节次',
        options: startPeriodOpts,
        selectedValue: s.startPeriod,
        columns: 3,
        onSelect: function (val) {
          s.startPeriod = parseInt(val, 10) || 1;
          spBtn._labelEl.textContent = '第' + s.startPeriod + '节';
          if (s.endPeriod < s.startPeriod) {
            s.endPeriod = s.startPeriod;
            epBtn._labelEl.textContent = '第' + s.endPeriod + '节';
          }
          conflictConfirmedKey = null;
          showFormError('');
          updateConflictBanner(false);
        }
      });
    });
    spField.appendChild(spLabel);
    spField.appendChild(spBtn);

    epBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openOptionPicker({
        title: '选择结束节次',
        options: endPeriodOpts,
        selectedValue: s.endPeriod,
        columns: 3,
        onSelect: function (val) {
          s.endPeriod = parseInt(val, 10) || s.startPeriod;
          epBtn._labelEl.textContent = '第' + s.endPeriod + '节';
          conflictConfirmedKey = null;
          if (s.endPeriod < s.startPeriod) showFormError('结束节次不能小于开始节次');
          else showFormError('');
          updateConflictBanner(false);
        }
      });
    });
    epField.appendChild(epLabel);
    epField.appendChild(epBtn);

    periodRow.appendChild(dayField);
    periodRow.appendChild(spField);
    periodRow.appendChild(epField);
    card.appendChild(periodRow);

    // 自定义时间行（温暖像素风自定义时间选择器）
    var customWrap = document.createElement('div');
    customWrap.className = 'slot-custom-time-box';

    var customToggleLabel = document.createElement('label');
    customToggleLabel.className = 'slot-custom-toggle';
    var customChk = document.createElement('input');
    customChk.type = 'checkbox';
    customChk.checked = s.useCustomTime;
    var customTxt = document.createElement('span');
    customTxt.textContent = '自定义上下课时间（如晚课/实验课与默认节次不同）';
    customToggleLabel.appendChild(customChk);
    customToggleLabel.appendChild(customTxt);
    customWrap.appendChild(customToggleLabel);

    var customInputs = document.createElement('div');
    customInputs.className = 'slot-custom-inputs';
    customInputs.hidden = !s.useCustomTime;

    var defaultStartClock = s.customStart || (periods[s.startPeriod - 1] ? periods[s.startPeriod - 1].start : '08:00');
    var defaultEndClock = s.customEnd || (periods[s.endPeriod - 1] ? periods[s.endPeriod - 1].end : '09:40');

    var csBtn = createSlotPickerBtn(defaultStartClock, '自定义开始时间');
    csBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openTimePicker({
        title: '⏰ 自定义上课时间',
        value: s.customStart || defaultStartClock,
        onSelect: function (val) {
          s.customStart = val;
          csBtn._labelEl.textContent = val;
          showFormError('');
        }
      });
    });

    var sepSpan = document.createElement('span');
    sepSpan.className = 'slot-time-sep';
    sepSpan.textContent = '至';

    var ceBtn = createSlotPickerBtn(defaultEndClock, '自定义结束时间');
    ceBtn.addEventListener('click', function () {
      if (!TT.pickers) return;
      TT.pickers.openTimePicker({
        title: '⏰ 自定义下课时间',
        value: s.customEnd || defaultEndClock,
        onSelect: function (val) {
          s.customEnd = val;
          ceBtn._labelEl.textContent = val;
          showFormError('');
        }
      });
    });

    customChk.addEventListener('change', function () {
      s.useCustomTime = customChk.checked;
      customInputs.hidden = !s.useCustomTime;
      if (s.useCustomTime) {
        if (!s.customStart) {
          s.customStart = periods[s.startPeriod - 1] ? periods[s.startPeriod - 1].start : '08:00';
          csBtn._labelEl.textContent = s.customStart;
        }
        if (!s.customEnd) {
          s.customEnd = periods[s.endPeriod - 1] ? periods[s.endPeriod - 1].end : '09:40';
          ceBtn._labelEl.textContent = s.customEnd;
        }
      }
      showFormError('');
    });

    customInputs.appendChild(csBtn);
    customInputs.appendChild(sepSpan);
    customInputs.appendChild(ceBtn);
    customWrap.appendChild(customInputs);
    card.appendChild(customWrap);

    // 教室 + 老师
    var locTeacherRow = document.createElement('div');
    locTeacherRow.className = 'form-row form-row-2col';

    var locField = document.createElement('div');
    locField.className = 'form-field';
    var locLabel = document.createElement('label');
    locLabel.className = 'form-label-sm';
    locLabel.textContent = '教室';
    var locInput = document.createElement('input');
    locInput.type = 'text';
    locInput.className = 'form-input form-input-sm';
    locInput.maxLength = 40;
    locInput.placeholder = '选填，如 教三 201';
    locInput.value = s.location;
    locInput.addEventListener('input', function () {
      s.location = locInput.value;
    });
    locField.appendChild(locLabel);
    locField.appendChild(locInput);

    var teacherField = document.createElement('div');
    teacherField.className = 'form-field';
    var teacherLabel = document.createElement('label');
    teacherLabel.className = 'form-label-sm';
    teacherLabel.textContent = '老师';
    var teacherInput = document.createElement('input');
    teacherInput.type = 'text';
    teacherInput.className = 'form-input form-input-sm';
    teacherInput.maxLength = 24;
    teacherInput.placeholder = '选填，如 陈老师';
    teacherInput.value = s.teacher;
    teacherInput.addEventListener('input', function () {
      s.teacher = teacherInput.value;
    });
    teacherField.appendChild(teacherLabel);
    teacherField.appendChild(teacherInput);

    locTeacherRow.appendChild(locField);
    locTeacherRow.appendChild(teacherField);
    card.appendChild(locTeacherRow);

    // 备注
    var noteField = document.createElement('div');
    noteField.className = 'form-field';
    var noteLabel = document.createElement('label');
    noteLabel.className = 'form-label-sm';
    noteLabel.textContent = '备注';
    var noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'form-input form-input-sm';
    noteInput.maxLength = 80;
    noteInput.placeholder = '选填，如 带实验报告 / 期末开卷';
    noteInput.value = s.notes;
    noteInput.addEventListener('input', function () {
      s.notes = noteInput.value;
    });
    noteField.appendChild(noteLabel);
    noteField.appendChild(noteInput);
    card.appendChild(noteField);

    return card;
  }

  function renderSlotsEditor() {
    editorSlotCtx = buildEditorSlotContext();
    formDom.slotsList.textContent = '';
    var frag = document.createDocumentFragment();
    for (var idx = 0; idx < formSlots.length; idx++) {
      frag.appendChild(createSlotCardEl(formSlots[idx], editorSlotCtx));
    }
    formDom.slotsList.appendChild(frag);
    syncSlotCardHeaders();
  }

  function openForm(options) {
    var opts = options || {};
    var isEdit = opts.mode === 'edit' && opts.course;
    var colors = TT.store.getPresetColors();

    conflictConfirmedKey = null;
    showFormError('');

    if (isEdit) {
      var c = opts.course;
      editingCourseId = c.id;
      formDom.title.textContent = '编辑课程';
      formDom.nameInput.value = c.name;
      formDom.creditsInput.value = c.credits || '';
      selectedColor = c.color || colors[0].value;
      formSlots = [createDefaultSlot(c)];
      formDom.deleteBtn.hidden = false;
    } else {
      editingCourseId = null;
      formDom.title.textContent = '添加课程';
      formDom.nameInput.value = '';
      formDom.creditsInput.value = '';
      var count = TT.store.getCourses().length;
      selectedColor = colors[count % colors.length].value;
      var sp = opts.startPeriod || 1;
      var ep = opts.endPeriod !== undefined ? opts.endPeriod : Math.min(TT.store.getPeriods().length, sp + 1);
      formSlots = [createDefaultSlot({
        day: opts.day || getTodayDayIndex(),
        startPeriod: sp,
        endPeriod: ep
      })];
      formDom.deleteBtn.hidden = true;
    }

    renderColorPicker();
    renderSlotsEditor();
    updateConflictBanner(false);
    formDom.modal.hidden = false;
    formDom.nameInput.focus();
  }

  function closeForm() {
    if (!formDom.modal || formDom.modal.hidden) return;
    formDom.modal.hidden = true;
    editingCourseId = null;
    conflictConfirmedKey = null;
    if (formHooks.onClose) formHooks.onClose();
  }

  function isFormOpen() {
    return Boolean(formDom.modal && !formDom.modal.hidden);
  }

  function handleFormSubmit(ev) {
    ev.preventDefault();
    var name = formDom.nameInput.value.trim();
    var credits = formDom.creditsInput.value.trim();

    if (!name) {
      showFormError('请输入课程名称');
      formDom.nameInput.focus();
      return;
    }

    if (credits && !/^\d{1,2}(\.\d{1,2})?$/.test(credits)) {
      showFormError('学分请填写数字，例如 3 或 2.5');
      formDom.creditsInput.focus();
      return;
    }

    for (var i = 0; i < formSlots.length; i++) {
      var s = formSlots[i];
      if (s.endWeek < s.startWeek) {
        showFormError('时段 ' + (i + 1) + ' 的结束周不能小于起始周');
        return;
      }
      if (s.startWeek === s.endWeek &&
        ((s.weekType === 'odd' && s.startWeek % 2 === 0) ||
         (s.weekType === 'even' && s.startWeek % 2 === 1))) {
        showFormError('时段 ' + (i + 1) + ' 仅包含第 ' + s.startWeek + ' 周，与所选单/双周矛盾，该时段不会排课');
        return;
      }
      if (s.endPeriod < s.startPeriod) {
        showFormError('时段 ' + (i + 1) + ' 的结束节次不能小于开始节次');
        return;
      }
      if (s.useCustomTime) {
        if (!s.customStart || !s.customEnd) {
          showFormError('请填写时段 ' + (i + 1) + ' 的完整自定义上下课时间');
          return;
        }
        if (s.customEnd <= s.customStart) {
          showFormError('时段 ' + (i + 1) + ' 的自定义下课时间必须晚于上课时间');
          return;
        }
      }
    }
    showFormError('');

    var key = buildAllConflictsKey();
    var conflicts = collectAllConflicts();
    if (conflicts.length > 0 && conflictConfirmedKey !== key) {
      conflictConfirmedKey = key;
      updateConflictBanner(true);
      formDom.saveBtn.focus();
      return;
    }

    function toPayload(slot) {
      return {
        name: name,
        credits: credits,
        color: selectedColor,
        day: slot.day,
        startPeriod: slot.startPeriod,
        endPeriod: slot.endPeriod,
        startWeek: slot.startWeek,
        endWeek: slot.endWeek,
        weekType: slot.weekType,
        customStart: slot.useCustomTime ? slot.customStart : '',
        customEnd: slot.useCustomTime ? slot.customEnd : '',
        location: slot.location.trim(),
        teacher: slot.teacher.trim(),
        notes: slot.notes.trim()
      };
    }

    function runBatch(fn) {
      return TT.store && typeof TT.store.batch === 'function' ? TT.store.batch(fn) : fn();
    }

    if (editingCourseId) {
      var updated = null;
      runBatch(function () {
        updated = TT.store.updateCourse(editingCourseId, toPayload(formSlots[0]));
        if (!updated) return;
        for (var extra = 1; extra < formSlots.length; extra++) {
          TT.store.addCourse(toPayload(formSlots[extra]));
        }
      });
      if (!updated) {
        showFormError('保存失败：该课程可能已在其他标签页被删除，请关闭后重试');
        return;
      }
      var extraCount = formSlots.length - 1;
      closeForm();
      var editMsg = extraCount > 0
        ? '已更新「' + name + '」并新增 ' + extraCount + ' 个时段'
        : '已更新课程「' + name + '」';
      if (formHooks.onChanged) formHooks.onChanged(editMsg);
    } else {
      runBatch(function () {
        for (var k = 0; k < formSlots.length; k++) {
          TT.store.addCourse(toPayload(formSlots[k]));
        }
      });
      var addedCount = formSlots.length;
      closeForm();
      var addMsg = addedCount > 1
        ? '已添加课程「' + name + '」（共 ' + addedCount + ' 个时段）'
        : '已添加课程「' + name + '」';
      if (formHooks.onChanged) formHooks.onChanged(addMsg);
    }
  }

  function handleDeleteClick() {
    if (!editingCourseId) return;
    var targetId = editingCourseId;
    var courseName = formDom.nameInput.value.trim() || '该课程';
    if (formHooks.openConfirm) {
      formHooks.openConfirm({
        title: '删除课程',
        message: '确定要删除课程「' + courseName + '」的这个时段吗？',
        confirmText: '确认删除',
        danger: true,
        onConfirm: function () {
          TT.store.removeCourse(targetId);
          closeForm();
          if (formHooks.onChanged) formHooks.onChanged('已删除课程「' + courseName + '」');
        }
      });
    }
  }

  function initForm(hooks) {
    formHooks = hooks || {};
    formDom.modal = document.getElementById('course-modal');
    formDom.title = document.getElementById('course-modal-title');
    formDom.closeBtn = document.getElementById('course-modal-close');
    formDom.cancelBtn = document.getElementById('btn-cancel-course');
    formDom.deleteBtn = document.getElementById('btn-delete-course');
    formDom.saveBtn = document.getElementById('btn-save-course');
    formDom.form = document.getElementById('course-form');
    formDom.nameInput = document.getElementById('field-name');
    formDom.creditsInput = document.getElementById('field-credits');
    formDom.colorList = document.getElementById('field-color-list');
    formDom.customColorInput = document.getElementById('field-custom-color');
    formDom.slotsList = document.getElementById('course-slots-list');
    formDom.addSlotBtn = document.getElementById('btn-add-slot');
    formDom.errorBox = document.getElementById('form-error');
    formDom.conflictBox = document.getElementById('form-conflict');

    formDom.form.addEventListener('submit', handleFormSubmit);
    formDom.closeBtn.addEventListener('click', closeForm);
    formDom.cancelBtn.addEventListener('click', closeForm);
    formDom.deleteBtn.addEventListener('click', handleDeleteClick);
    formDom.addSlotBtn.addEventListener('click', function () {
      var last = formSlots[formSlots.length - 1];
      var nextSlot = last ? cloneSlot(last) : createDefaultSlot();
      nextSlot.day = (nextSlot.day % 7) + 1;
      formSlots.push(nextSlot);
      conflictConfirmedKey = null;
      if (editorSlotCtx && nextSlot.endWeek <= editorSlotCtx.maxWeeks) {
        formDom.slotsList.appendChild(createSlotCardEl(nextSlot, editorSlotCtx));
        syncSlotCardHeaders();
      } else {
        renderSlotsEditor();
      }
      updateConflictBanner(false);
    });
    if (formDom.customColorInput) {
      formDom.customColorInput.addEventListener('input', function () {
        setSelectedColor(formDom.customColorInput.value);
      });
    }
    formDom.nameInput.addEventListener('input', function () {
      if (formDom.nameInput.value.trim()) showFormError('');
    });
    formDom.modal.addEventListener('click', function (ev) {
      if (ev.target === formDom.modal) closeForm();
    });
  }

  TT.timetable = {
    DAY_LABELS: DAY_LABELS,
    getTodayDayIndex: getTodayDayIndex,
    formatShortDateTime: formatShortDateTime,
    formatHomeworkDueMeta: formatHomeworkDueMeta,
    createStarStripEl: createStarStripEl,
    render: render,
    refitWeekLayout: refitWeekLayout,
    refreshTodayDynamic: refreshTodayDynamic,
    initForm: initForm,
    openForm: openForm,
    closeForm: closeForm,
    isFormOpen: isFormOpen
  };
})(window.TT = window.TT || {});
