(function (TT) {
  'use strict';

  var activeOverlay = null;

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatYmd(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseYmd(str) {
    if (typeof str !== 'string') return null;
    var m = str.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return null;
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var da = parseInt(m[3], 10);
    var dt = new Date(y, mo - 1, da, 0, 0, 0, 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== da) return null;
    return dt;
  }

  function alignToMonday(d) {
    var copy = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    var day = copy.getDay();
    var diff = day === 0 ? -6 : 1 - day;
    copy.setDate(copy.getDate() + diff);
    return copy;
  }

  function hapticSelect() {
    if (TT.native && typeof TT.native.haptic === 'function') {
      TT.native.haptic('selection');
    }
  }

  function closeTop() {
    if (!activeOverlay) return false;
    var el = activeOverlay;
    activeOverlay = null;
    if (typeof el._ttCleanup === 'function') {
      el._ttCleanup();
    }
    if (el.parentNode) {
      el.parentNode.removeChild(el);
    }
    return true;
  }

  function isOpen() {
    return Boolean(activeOverlay);
  }

  // 创建统一风格的底部抽屉外壳（构建完成后通过 shell.mount() 一次性挂载，支持顺滑下拉关闭与回弹）
  function createSheetShell(titleText, badgeText) {
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop picker-backdrop';
    backdrop.setAttribute('role', 'presentation');

    var sheet = document.createElement('div');
    sheet.className = 'modal-dialog picker-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');

    var handleWrap = document.createElement('div');
    handleWrap.className = 'picker-handle-wrap';
    var handleBar = document.createElement('span');
    handleBar.className = 'picker-handle-bar';
    handleWrap.appendChild(handleBar);

    var header = document.createElement('div');
    header.className = 'modal-header picker-header';

    var titleWrap = document.createElement('div');
    titleWrap.className = 'building-modal-heading';

    var titleEl = document.createElement('h2');
    titleEl.className = 'modal-title';
    titleEl.textContent = titleText || '请选择';
    titleWrap.appendChild(titleEl);

    if (badgeText) {
      var badgeEl = document.createElement('span');
      badgeEl.className = 'count-badge';
      badgeEl.textContent = badgeText;
      titleWrap.appendChild(badgeEl);
    }

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn-close';
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeTop);

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'modal-body picker-body';

    sheet.appendChild(handleWrap);
    sheet.appendChild(header);
    sheet.appendChild(body);
    backdrop.appendChild(sheet);

    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) closeTop();
    });

    // 顶部手柄与标题栏下拉关闭手势（忽略按钮起点、6px 纵向防误触、rAF 合并 transform、回弹过渡与 touchcancel）
    var dragStartY = 0;
    var dragStartX = 0;
    var dragging = false;
    var dragActive = false;
    var requireSlop = false;
    var lastDy = 0;
    var pendingDy = 0;
    var dragRafId = 0;
    var settleTimer = null;

    function cancelDragRaf() {
      if (dragRafId) {
        cancelAnimationFrame(dragRafId);
        dragRafId = 0;
      }
    }

    function onSettleEnd(ev) {
      if (ev && ev.target !== sheet) return;
      if (ev && ev.propertyName && ev.propertyName !== 'transform') return;
      finishSettle();
    }

    function finishSettle() {
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      sheet.removeEventListener('transitionend', onSettleEnd);
      sheet.classList.remove('is-settling');
      sheet.style.transform = '';
      sheet.style.willChange = '';
    }

    function clearSettle() {
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      sheet.removeEventListener('transitionend', onSettleEnd);
      sheet.classList.remove('is-settling');
    }

    function flushDrag() {
      dragRafId = 0;
      if (!dragActive) return;
      sheet.style.transform = 'translate3d(0, ' + Math.min(pendingDy, 280).toFixed(1) + 'px, 0)';
    }

    function springBack() {
      cancelDragRaf();
      if (lastDy <= 0) {
        finishSettle();
        return;
      }
      clearSettle();
      sheet.addEventListener('transitionend', onSettleEnd);
      sheet.classList.add('is-settling');
      sheet.style.transform = 'translate3d(0, 0, 0)';
      settleTimer = setTimeout(finishSettle, 260);
    }

    backdrop._ttCleanup = function () {
      cancelDragRaf();
      clearSettle();
      dragging = false;
      dragActive = false;
    };

    function onTouchStart(ev) {
      if (!ev.touches || ev.touches.length !== 1) return;
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      cancelDragRaf();
      clearSettle();
      dragStartY = ev.touches[0].clientY;
      dragStartX = ev.touches[0].clientX;
      dragging = true;
      dragActive = false;
      requireSlop = ev.currentTarget === header;
      lastDy = 0;
      pendingDy = 0;
    }

    function onTouchMove(ev) {
      if (!dragging || !ev.touches || ev.touches.length !== 1) return;
      var dy = ev.touches[0].clientY - dragStartY;
      var dx = ev.touches[0].clientX - dragStartX;
      if (!dragActive) {
        var slop = requireSlop ? 6 : 2;
        if (dy < slop) return;
        if (requireSlop && Math.abs(dx) > dy) {
          dragging = false;
          return;
        }
        dragActive = true;
        sheet.style.animation = 'none';
        sheet.classList.remove('is-settling');
        sheet.style.willChange = 'transform';
      }
      var clampedDy = dy > 0 ? dy : 0;
      lastDy = clampedDy;
      pendingDy = clampedDy;
      if (!dragRafId) {
        if (typeof requestAnimationFrame === 'function') {
          dragRafId = requestAnimationFrame(flushDrag);
        } else {
          flushDrag();
        }
      }
    }

    function finishDrag(ev, cancelled) {
      cancelDragRaf();
      if (!dragging) return;
      var wasActive = dragActive;
      dragging = false;
      dragActive = false;
      if (!wasActive) return;
      if (cancelled) {
        springBack();
        return;
      }
      var dy = ev && ev.changedTouches && ev.changedTouches[0]
        ? ev.changedTouches[0].clientY - dragStartY
        : lastDy;
      if (dy > 72) {
        closeTop();
      } else {
        springBack();
      }
    }

    function onTouchEnd(ev) {
      finishDrag(ev, false);
    }

    function onTouchCancel(ev) {
      finishDrag(ev, true);
    }

    handleWrap.addEventListener('touchstart', onTouchStart, { passive: true });
    handleWrap.addEventListener('touchmove', onTouchMove, { passive: true });
    handleWrap.addEventListener('touchend', onTouchEnd, { passive: true });
    handleWrap.addEventListener('touchcancel', onTouchCancel, { passive: true });
    header.addEventListener('touchstart', onTouchStart, { passive: true });
    header.addEventListener('touchmove', onTouchMove, { passive: true });
    header.addEventListener('touchend', onTouchEnd, { passive: true });
    header.addEventListener('touchcancel', onTouchCancel, { passive: true });

    var mounted = false;
    function mount() {
      if (mounted) return;
      mounted = true;
      closeTop();
      document.body.appendChild(backdrop);
      activeOverlay = backdrop;
    }

    return { backdrop: backdrop, sheet: sheet, body: body, mount: mount };
  }

  // ==================== 1. 周次宫格选择器 ====================
  function openWeekPicker(opts) {
    var totalWeeks = Math.max(1, Math.min(30, parseInt(opts.totalWeeks, 10) || 20));
    var currentWeek = parseInt(opts.currentWeek, 10) || 1;
    var selectedWeek = parseInt(opts.selectedWeek, 10) || currentWeek;
    var inRange = Boolean(opts.inRange);

    var badge = inRange ? '当前第 ' + currentWeek + ' 周' : '共 ' + totalWeeks + ' 周';
    var shell = createSheetShell('🗓️ 选择查看周次', badge);

    var grid = document.createElement('div');
    grid.className = 'picker-grid picker-grid-4';

    var frag = document.createDocumentFragment();
    for (var w = 1; w <= totalWeeks; w++) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'picker-tile' +
        (w === selectedWeek ? ' is-selected' : '') +
        (inRange && w === currentWeek ? ' is-current' : '');
      btn.dataset.week = String(w);

      var main = document.createElement('span');
      main.className = 'picker-tile-main';
      main.textContent = '第' + w + '周';
      btn.appendChild(main);

      if (inRange && w === currentWeek) {
        var tag = document.createElement('span');
        tag.className = 'picker-tile-tag';
        tag.textContent = '本周';
        btn.appendChild(tag);
      }

      frag.appendChild(btn);
    }
    grid.appendChild(frag);

    grid.addEventListener('click', function (ev) {
      var tile = ev.target && ev.target.closest ? ev.target.closest('.picker-tile') : null;
      if (!tile || !grid.contains(tile)) return;
      var weekNum = parseInt(tile.dataset.week, 10);
      if (isNaN(weekNum)) return;
      hapticSelect();
      closeTop();
      if (typeof opts.onSelect === 'function') opts.onSelect(weekNum);
    });

    shell.body.appendChild(grid);

    var footer = document.createElement('div');
    footer.className = 'modal-footer modal-footer-between';

    if (selectedWeek !== currentWeek) {
      var todayBtn = document.createElement('button');
      todayBtn.type = 'button';
      todayBtn.className = 'btn btn-secondary';
      todayBtn.textContent = inRange ? '回到本周 (第' + currentWeek + '周)' : '回到第 ' + currentWeek + ' 周';
      todayBtn.addEventListener('click', function () {
        hapticSelect();
        closeTop();
        if (typeof opts.onSelect === 'function') opts.onSelect(currentWeek);
      });
      footer.appendChild(todayBtn);
    } else {
      var spacer = document.createElement('span');
      footer.appendChild(spacer);
    }

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', closeTop);
    footer.appendChild(cancelBtn);

    shell.sheet.appendChild(footer);
    shell.mount();
  }

  // ==================== 2. 通用选项底部抽屉 ====================
  function openOptionPicker(opts) {
    var options = Array.isArray(opts.options) ? opts.options : [];
    var selectedValue = String(opts.selectedValue !== undefined ? opts.selectedValue : '');
    var cols = opts.columns || (options.length <= 3 ? options.length : (options.length <= 7 ? 4 : 5));
    if (cols < 1) cols = 1;
    if (cols > 5) cols = 5;

    var shell = createSheetShell(opts.title || '请选择', opts.badge || '');

    if (opts.subtitle) {
      var sub = document.createElement('p');
      sub.className = 'campus-subtext';
      sub.textContent = opts.subtitle;
      shell.body.appendChild(sub);
    }

    var grid = document.createElement('div');
    grid.className = 'picker-grid picker-grid-' + cols;

    var frag = document.createDocumentFragment();
    for (var i = 0; i < options.length; i++) {
      var item = options[i];
      var val = String(item.value);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'picker-tile' +
        (val === selectedValue ? ' is-selected' : '') +
        (item.sub ? ' has-sub' : '');
      btn.dataset.idx = String(i);

      var main = document.createElement('span');
      main.className = 'picker-tile-main';
      main.textContent = item.label;
      btn.appendChild(main);

      if (item.sub) {
        var subSpan = document.createElement('span');
        subSpan.className = 'picker-tile-sub';
        subSpan.textContent = item.sub;
        btn.appendChild(subSpan);
      }

      frag.appendChild(btn);
    }
    grid.appendChild(frag);

    grid.addEventListener('click', function (ev) {
      var tile = ev.target && ev.target.closest ? ev.target.closest('.picker-tile') : null;
      if (!tile || !grid.contains(tile)) return;
      var idx = parseInt(tile.dataset.idx, 10);
      if (isNaN(idx) || idx < 0 || idx >= options.length) return;
      var chosen = options[idx];
      hapticSelect();
      closeTop();
      if (typeof opts.onSelect === 'function') opts.onSelect(chosen.value, chosen);
    });

    shell.body.appendChild(grid);

    var footer = document.createElement('div');
    footer.className = 'modal-footer';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', closeTop);
    footer.appendChild(cancelBtn);
    shell.sheet.appendChild(footer);
    shell.mount();
  }

  // ==================== 3. 温暖像素风自定义月历选择器 ====================
  function openDatePicker(opts) {
    var today = new Date();
    var todayKey = formatYmd(today);
    var initialDate = parseYmd(opts.value) || new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var selectedDate = new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate());
    var viewYear = selectedDate.getFullYear();
    var viewMonth = selectedDate.getMonth(); // 0..11

    var shell = createSheetShell(opts.title || '📅 选择日期');

    // 月份切换条
    var nav = document.createElement('div');
    nav.className = 'cal-nav';

    var prevYearBtn = document.createElement('button');
    prevYearBtn.type = 'button';
    prevYearBtn.className = 'btn btn-ghost cal-step-btn';
    prevYearBtn.textContent = '«';
    prevYearBtn.setAttribute('aria-label', '上一年');

    var prevMonBtn = document.createElement('button');
    prevMonBtn.type = 'button';
    prevMonBtn.className = 'btn btn-ghost cal-step-btn';
    prevMonBtn.textContent = '‹';
    prevMonBtn.setAttribute('aria-label', '上一月');

    var monthTitle = document.createElement('div');
    monthTitle.className = 'cal-month-title';

    var nextMonBtn = document.createElement('button');
    nextMonBtn.type = 'button';
    nextMonBtn.className = 'btn btn-ghost cal-step-btn';
    nextMonBtn.textContent = '›';
    nextMonBtn.setAttribute('aria-label', '下一月');

    var nextYearBtn = document.createElement('button');
    nextYearBtn.type = 'button';
    nextYearBtn.className = 'btn btn-ghost cal-step-btn';
    nextYearBtn.textContent = '»';
    nextYearBtn.setAttribute('aria-label', '下一年');

    nav.appendChild(prevYearBtn);
    nav.appendChild(prevMonBtn);
    nav.appendChild(monthTitle);
    nav.appendChild(nextMonBtn);
    nav.appendChild(nextYearBtn);

    // 星期表头（周一到周日）
    var wdRow = document.createElement('div');
    wdRow.className = 'cal-weekdays';
    ['一', '二', '三', '四', '五', '六', '日'].forEach(function (w) {
      var span = document.createElement('span');
      span.className = 'cal-wd';
      span.textContent = w;
      wdRow.appendChild(span);
    });

    var daysGrid = document.createElement('div');
    daysGrid.className = 'cal-days-grid';

    // 预先创建 42 个固定日期格并复用，配合 1 个委托监听
    var dayCells = [];
    var calFrag = document.createDocumentFragment();
    for (var ci = 0; ci < 42; ci++) {
      var cellBtn = document.createElement('button');
      cellBtn.type = 'button';
      cellBtn.className = 'cal-day-btn';
      dayCells.push(cellBtn);
      calFrag.appendChild(cellBtn);
    }
    daysGrid.appendChild(calFrag);

    daysGrid.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.cal-day-btn') : null;
      if (!btn || !daysGrid.contains(btn)) return;
      var parsed = parseYmd(btn.dataset.ymd);
      if (!parsed) return;
      hapticSelect();
      selectedDate = parsed;
      viewYear = parsed.getFullYear();
      viewMonth = parsed.getMonth();
      renderCalendar();
    });

    var hintBar = document.createElement('div');
    hintBar.className = 'cal-hint-pill';

    function updateHint() {
      var selKey = formatYmd(selectedDate);
      if (opts.alignToMondayHint) {
        var mon = alignToMonday(selectedDate);
        var monKey = formatYmd(mon);
        hintBar.textContent = monKey === selKey
          ? '已选开学第一周周一：' + monKey
          : '已选 ' + selKey + '（保存将自动对齐至周一 ' + monKey + '）';
      } else {
        hintBar.textContent = '已选日期：' + selKey;
      }
    }

    function renderCalendar() {
      monthTitle.textContent = viewYear + ' 年 ' + (viewMonth + 1) + ' 月';

      var firstOfMonth = new Date(viewYear, viewMonth, 1);
      var firstDow = firstOfMonth.getDay(); // 0=Sun..6=Sat
      var leadDays = firstDow === 0 ? 6 : firstDow - 1;
      var gridStart = new Date(viewYear, viewMonth, 1 - leadDays);

      var selKey = formatYmd(selectedDate);
      var selMonday = opts.alignToMondayHint ? alignToMonday(selectedDate) : null;
      var selMonTime = selMonday ? selMonday.getTime() : 0;
      var selSunTime = selMonday ? selMonTime + 6 * 86400000 : 0;

      for (var i = 0; i < 42; i++) {
        var cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
        var cellKey = formatYmd(cellDate);
        var isCurMonth = cellDate.getMonth() === viewMonth;
        var isSelected = cellKey === selKey;
        var isToday = cellKey === todayKey;
        var inSelectedWeek = Boolean(selMonday && cellDate.getTime() >= selMonTime && cellDate.getTime() <= selSunTime);

        var btn = dayCells[i];
        var dayText = String(cellDate.getDate());
        if (btn.textContent !== dayText) btn.textContent = dayText;
        btn.dataset.ymd = cellKey;
        btn.classList.toggle('is-other-month', !isCurMonth);
        btn.classList.toggle('is-in-week', inSelectedWeek);
        btn.classList.toggle('is-today', isToday);
        btn.classList.toggle('is-selected', isSelected);
      }

      updateHint();
    }

    prevYearBtn.addEventListener('click', function () {
      hapticSelect();
      viewYear -= 1;
      renderCalendar();
    });
    nextYearBtn.addEventListener('click', function () {
      hapticSelect();
      viewYear += 1;
      renderCalendar();
    });
    prevMonBtn.addEventListener('click', function () {
      hapticSelect();
      viewMonth -= 1;
      if (viewMonth < 0) {
        viewMonth = 11;
        viewYear -= 1;
      }
      renderCalendar();
    });
    nextMonBtn.addEventListener('click', function () {
      hapticSelect();
      viewMonth += 1;
      if (viewMonth > 11) {
        viewMonth = 0;
        viewYear += 1;
      }
      renderCalendar();
    });

    shell.body.appendChild(nav);
    shell.body.appendChild(wdRow);
    shell.body.appendChild(daysGrid);
    shell.body.appendChild(hintBar);

    var footer = document.createElement('div');
    footer.className = 'modal-footer modal-footer-between';

    var todayBtn = document.createElement('button');
    todayBtn.type = 'button';
    todayBtn.className = 'btn btn-ghost';
    todayBtn.textContent = '今天';
    todayBtn.addEventListener('click', function () {
      hapticSelect();
      selectedDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      viewYear = selectedDate.getFullYear();
      viewMonth = selectedDate.getMonth();
      renderCalendar();
    });

    var rightWrap = document.createElement('div');
    rightWrap.className = 'modal-footer-right';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', closeTop);

    var okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn btn-primary';
    okBtn.textContent = opts.confirmText || '确认日期';
    okBtn.addEventListener('click', function () {
      hapticSelect();
      var chosen = formatYmd(selectedDate);
      closeTop();
      if (typeof opts.onSelect === 'function') opts.onSelect(chosen);
    });

    rightWrap.appendChild(cancelBtn);
    rightWrap.appendChild(okBtn);
    footer.appendChild(todayBtn);
    footer.appendChild(rightWrap);
    shell.sheet.appendChild(footer);

    renderCalendar();
    shell.mount();
  }

  // ==================== 4. 温暖像素风自定义时间选择器 ====================
  function openTimePicker(opts) {
    var initParts = String(opts.value || '08:00').split(':');
    var curH = parseInt(initParts[0], 10);
    var curM = parseInt(initParts[1], 10);
    if (isNaN(curH) || curH < 0 || curH > 23) curH = 8;
    if (isNaN(curM) || curM < 0 || curM > 59) curM = 0;

    var shell = createSheetShell(opts.title || '⏰ 选择时间');

    var displayRow = document.createElement('div');
    displayRow.className = 'time-picker-display';

    var minusMinBtn = document.createElement('button');
    minusMinBtn.type = 'button';
    minusMinBtn.className = 'btn btn-ghost time-fine-btn';
    minusMinBtn.textContent = '-1分';

    var clockText = document.createElement('span');
    clockText.className = 'time-picker-clock';

    var plusMinBtn = document.createElement('button');
    plusMinBtn.type = 'button';
    plusMinBtn.className = 'btn btn-ghost time-fine-btn';
    plusMinBtn.textContent = '+1分';

    displayRow.appendChild(minusMinBtn);
    displayRow.appendChild(clockText);
    displayRow.appendChild(plusMinBtn);

    // 常用校园时刻快捷胶囊（委托监听）
    var presetRow = document.createElement('div');
    presetRow.className = 'time-preset-row';
    var presets = Array.isArray(opts.presets) && opts.presets.length > 0
      ? opts.presets
      : ['08:00', '09:40', '10:00', '14:00', '18:30', '19:00', '21:00'];
    var presetFrag = document.createDocumentFragment();
    for (var p = 0; p < presets.length; p++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'run-chip-btn';
      b.textContent = presets[p];
      b.dataset.preset = presets[p];
      presetFrag.appendChild(b);
    }
    presetRow.appendChild(presetFrag);
    presetRow.addEventListener('click', function (ev) {
      var chip = ev.target && ev.target.closest ? ev.target.closest('.run-chip-btn') : null;
      if (!chip || !presetRow.contains(chip) || !chip.dataset.preset) return;
      hapticSelect();
      var pp = chip.dataset.preset.split(':');
      curH = parseInt(pp[0], 10);
      curM = parseInt(pp[1], 10);
      syncUI();
    });

    var hourLabel = document.createElement('div');
    hourLabel.className = 'form-label-sm';
    hourLabel.textContent = '选择小时';

    var hourGrid = document.createElement('div');
    hourGrid.className = 'picker-grid picker-grid-6';
    var hourBtns = [];
    var hourFrag = document.createDocumentFragment();
    var startHour = opts.fullDay ? 0 : 6;
    for (var h = startHour; h <= 23; h++) {
      var hBtn = document.createElement('button');
      hBtn.type = 'button';
      hBtn.className = 'picker-tile picker-tile-compact';
      hBtn.textContent = pad2(h);
      hBtn.dataset.hour = String(h);
      hourBtns.push({ val: h, el: hBtn });
      hourFrag.appendChild(hBtn);
    }
    hourGrid.appendChild(hourFrag);
    hourGrid.addEventListener('click', function (ev) {
      var tile = ev.target && ev.target.closest ? ev.target.closest('.picker-tile') : null;
      if (!tile || !hourGrid.contains(tile)) return;
      var hh = parseInt(tile.dataset.hour, 10);
      if (isNaN(hh)) return;
      hapticSelect();
      curH = hh;
      syncUI();
    });

    var minLabel = document.createElement('div');
    minLabel.className = 'form-label-sm';
    minLabel.textContent = '选择分钟（支持上方 ±1 分微调）';

    var minGrid = document.createElement('div');
    minGrid.className = 'picker-grid picker-grid-6';
    var minBtns = [];
    var minFrag = document.createDocumentFragment();
    for (var m = 0; m < 60; m += 5) {
      var mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = 'picker-tile picker-tile-compact';
      mBtn.textContent = pad2(m);
      mBtn.dataset.min = String(m);
      minBtns.push({ val: m, el: mBtn });
      minFrag.appendChild(mBtn);
    }
    minGrid.appendChild(minFrag);
    minGrid.addEventListener('click', function (ev) {
      var tile = ev.target && ev.target.closest ? ev.target.closest('.picker-tile') : null;
      if (!tile || !minGrid.contains(tile)) return;
      var mm = parseInt(tile.dataset.min, 10);
      if (isNaN(mm)) return;
      hapticSelect();
      curM = mm;
      syncUI();
    });

    function syncUI() {
      clockText.textContent = pad2(curH) + ' : ' + pad2(curM);
      for (var i = 0; i < hourBtns.length; i++) {
        hourBtns[i].el.classList.toggle('is-selected', hourBtns[i].val === curH);
      }
      for (var j = 0; j < minBtns.length; j++) {
        minBtns[j].el.classList.toggle('is-selected', minBtns[j].val === curM);
      }
    }

    minusMinBtn.addEventListener('click', function () {
      hapticSelect();
      curM -= 1;
      if (curM < 0) {
        curM = 59;
        curH = (curH + 23) % 24;
      }
      syncUI();
    });
    plusMinBtn.addEventListener('click', function () {
      hapticSelect();
      curM += 1;
      if (curM > 59) {
        curM = 0;
        curH = (curH + 1) % 24;
      }
      syncUI();
    });

    shell.body.appendChild(displayRow);
    shell.body.appendChild(presetRow);
    shell.body.appendChild(hourLabel);
    shell.body.appendChild(hourGrid);
    shell.body.appendChild(minLabel);
    shell.body.appendChild(minGrid);

    var footer = document.createElement('div');
    footer.className = 'modal-footer';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', closeTop);

    var okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn btn-primary';
    okBtn.textContent = opts.confirmText || '确认时间';
    okBtn.addEventListener('click', function () {
      hapticSelect();
      var val = pad2(curH) + ':' + pad2(curM);
      closeTop();
      if (typeof opts.onSelect === 'function') opts.onSelect(val);
    });

    footer.appendChild(cancelBtn);
    footer.appendChild(okBtn);
    shell.sheet.appendChild(footer);

    syncUI();
    shell.mount();
  }

  // ==================== 5. 年级学期选择器（大一上…大四下 / 大五 / 研究生） ====================
  function openGradeTermPicker(opts) {
    var o = opts || {};
    var catalog = TT.store && typeof TT.store.getTermCatalog === 'function' ? TT.store.getTermCatalog() : [];
    var savedTerms = TT.store && typeof TT.store.getTerms === 'function' ? TT.store.getTerms() : [];
    var activeTerm = TT.store && typeof TT.store.getActiveTerm === 'function' ? TT.store.getActiveTerm() : null;
    var selectedKey = String(o.selectedKey || '');
    var excludeKey = String(o.excludeKey || '');
    var highlightHalf = o.highlightHalf === 1 || o.highlightHalf === 2 ? o.highlightHalf : 0;

    var savedByKey = Object.create(null);
    for (var s = 0; s < savedTerms.length; s++) {
      if (savedTerms[s] && savedTerms[s].termKey) {
        savedByKey[savedTerms[s].termKey] = savedTerms[s];
      }
    }

    var shell = createSheetShell(o.title || '🎓 选择对应年级与学期', o.badge || '');

    if (o.subtitle) {
      var sub = document.createElement('p');
      sub.className = 'campus-subtext';
      sub.textContent = o.subtitle;
      shell.body.appendChild(sub);
    }

    function renderGroup(groupKey, groupTitle) {
      var items = catalog.filter(function (c) {
        return c.group === groupKey && (!excludeKey || c.key !== excludeKey);
      });
      if (items.length === 0) return;

      var lbl = document.createElement('div');
      lbl.className = 'periods-group-title';
      lbl.textContent = groupTitle;
      shell.body.appendChild(lbl);

      var grid = document.createElement('div');
      grid.className = 'picker-grid picker-grid-4';

      var itemByKey = Object.create(null);
      var frag = document.createDocumentFragment();
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        itemByKey[item.key] = item;
        var existing = savedByKey[item.key];
        var isCur = Boolean(existing && activeTerm && existing.id === activeTerm.id);
        var isSel = item.key === selectedKey;
        var isHalfHint = Boolean(highlightHalf && item.half === highlightHalf && !isSel);

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'picker-tile' +
          (isSel ? ' is-selected' : '') +
          (isCur ? ' is-current' : '') +
          (isHalfHint ? ' is-hint-half' : '');
        btn.dataset.termKey = item.key;

        var main = document.createElement('span');
        main.className = 'picker-tile-main';
        main.textContent = item.label;
        btn.appendChild(main);

        if (existing && o.showSavedTags !== false) {
          var tag = document.createElement('span');
          tag.className = 'picker-tile-tag';
          tag.textContent = isCur ? '当前' : (existing.courseCount > 0 ? existing.courseCount + '门' : '已建');
          btn.appendChild(tag);
        }

        frag.appendChild(btn);
      }
      grid.appendChild(frag);

      grid.addEventListener('click', function (ev) {
        var tile = ev.target && ev.target.closest ? ev.target.closest('.picker-tile') : null;
        if (!tile || !grid.contains(tile)) return;
        var chosen = tile.dataset.termKey ? itemByKey[tile.dataset.termKey] : null;
        if (!chosen) return;
        hapticSelect();
        closeTop();
        if (typeof o.onSelect === 'function') o.onSelect(chosen);
      });

      shell.body.appendChild(grid);
    }

    if (!o.onlyGroup || o.onlyGroup === 'undergrad') {
      renderGroup('undergrad', '本科（大一 – 大四）');
    }
    if (!o.onlyGroup || o.onlyGroup === 'more') {
      renderGroup('more', '大五 / 研究生');
    }

    var footer = document.createElement('div');
    footer.className = 'modal-footer';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', closeTop);
    footer.appendChild(cancelBtn);
    shell.sheet.appendChild(footer);
    shell.mount();
  }

  // ==================== 6. 已存档多学期无缝切换抽屉 ====================
  function openTermSwitcher(opts) {
    var o = opts || {};
    var terms = Array.isArray(o.terms) ? o.terms : (TT.store ? TT.store.getTerms() : []);
    var activeTermId = o.activeTermId || (TT.store && TT.store.getActiveTerm() ? TT.store.getActiveTerm().id : '');
    var now = o.now || new Date();

    var shell = createSheetShell('🎓 切换学期课表', '共 ' + terms.length + ' 个学期');

    var hint = document.createElement('p');
    hint.className = 'campus-subtext';
    hint.textContent = '各学期课表、作息时间与打卡独立保存；新学期开学后会自动无缝衔接，金币、装饰与勋章跨学期永久保留。';
    shell.body.appendChild(hint);

    var list = document.createElement('div');
    list.className = 'term-switcher-list';

    var frag = document.createDocumentFragment();
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      var isAct = t.id === activeTermId;
      var semInfo = TT.store ? TT.store.getSemesterWeekMeta(now, t.semester) : { inRange: false, rawWeek: 1, weekNum: 1, totalWeeks: 20 };
      var statusText = '';
      var statusClass = 'is-ended';
      if (semInfo.inRange) {
        statusText = '进行中 · 第' + semInfo.weekNum + '周';
        statusClass = 'is-live';
      } else if (semInfo.rawWeek < 1) {
        statusText = '待开课 · ' + t.semester.startDate;
        statusClass = 'is-upcoming';
      } else {
        statusText = '已结课';
        statusClass = 'is-ended';
      }

      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'term-switch-card' + (isAct ? ' is-active' : '');
      card.dataset.termId = t.id;

      var left = document.createElement('div');
      left.className = 'term-switch-left';

      var titleRow = document.createElement('div');
      titleRow.className = 'term-switch-title-row';

      var nameEl = document.createElement('span');
      nameEl.className = 'term-switch-name';
      nameEl.textContent = t.label || '当前学期';

      var statusPill = document.createElement('span');
      statusPill.className = 'term-status-pill ' + statusClass;
      statusPill.textContent = statusText;

      titleRow.appendChild(nameEl);
      titleRow.appendChild(statusPill);

      var metaEl = document.createElement('div');
      metaEl.className = 'term-switch-meta';
      metaEl.textContent = t.courseCount + ' 门课 · ' + t.slotCount + ' 时段 · 共 ' + t.semester.totalWeeks + ' 周';

      left.appendChild(titleRow);
      left.appendChild(metaEl);

      var right = document.createElement('span');
      right.className = 'term-switch-badge';
      right.textContent = isAct ? '当前查看 ✓' : '切换 ›';

      card.appendChild(left);
      card.appendChild(right);
      frag.appendChild(card);
    }
    list.appendChild(frag);

    list.addEventListener('click', function (ev) {
      var card = ev.target && ev.target.closest ? ev.target.closest('.term-switch-card') : null;
      if (!card || !list.contains(card) || !card.dataset.termId) return;
      var chosenId = card.dataset.termId;
      hapticSelect();
      closeTop();
      if (typeof o.onSelectTerm === 'function') o.onSelectTerm(chosenId);
    });

    shell.body.appendChild(list);

    var footer = document.createElement('div');
    footer.className = 'modal-footer modal-footer-between';

    var importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'btn btn-primary';
    importBtn.textContent = '📥 导入新学期课表';
    importBtn.addEventListener('click', function () {
      hapticSelect();
      closeTop();
      if (typeof o.onOpenImport === 'function') o.onOpenImport();
    });

    var settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'btn btn-secondary';
    settingsBtn.textContent = '🗓️ 学期设置';
    settingsBtn.addEventListener('click', function () {
      hapticSelect();
      closeTop();
      if (typeof o.onOpenSettings === 'function') o.onOpenSettings();
    });

    footer.appendChild(importBtn);
    footer.appendChild(settingsBtn);
    shell.sheet.appendChild(footer);
    shell.mount();
  }

  TT.pickers = {
    isOpen: isOpen,
    closeTop: closeTop,
    openWeekPicker: openWeekPicker,
    openOptionPicker: openOptionPicker,
    openDatePicker: openDatePicker,
    openTimePicker: openTimePicker,
    openGradeTermPicker: openGradeTermPicker,
    openTermSwitcher: openTermSwitcher
  };
})(window.TT = window.TT || {});
