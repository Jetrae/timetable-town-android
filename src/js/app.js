(function (TT) {
  'use strict';

  var currentView = 'week';
  var toastTimer = null;
  var secondaryToastTimer = null;
  var resizeTimer = null;
  var statusIntervalId = null;
  var studyIntervalId = null;
  var confirmCallback = null;
  var confirmOpenedAt = 0;
  var lastBackPressAt = 0;

  var activeTownCanvas = null;
  var activeStatusBar = null;
  var activeStatusIcon = null;
  var activeStatusText = null;
  var activeStatusAction = null;
  var activeClockPill = null;
  var activeWeatherPill = null;
  var activeCoinPill = null;
  var activeStudyBanner = null;
  var activeStudyBannerText = null;
  var activePlacingBanner = null;
  var activePlacingBannerIcon = null;
  var activePlacingBannerText = null;
  var activeBuilding = null;
  var activeDeco = null;
  var hoveredTownKey = null;

  // 动画循环、升级粒子、自习与装饰放置状态
  var walkerCtrl = null;
  var currentStatus = null;
  var cachedGrowthMap = null;
  var cachedWeather = null;
  var levelUpFx = null;
  var isStudyActive = false;
  var placingMode = null;

  // 分享弹窗、导入弹窗、小结周期与勋章筛选状态
  var selectedPosterTheme = 'day';
  var editingNicknameInShare = false;
  var activeSummaryPeriod = 'yesterday';
  var activeBadgeFilter = 'all';
  var importParsedCourses = [];
  var importParsedSemester = null;
  var importParsedPeriods = null;
  var importParsedTermHint = null;
  var importSelectedTermKey = '';
  var importExistingTermKey = '';
  var importNewStartDate = '';
  var importCheckedFlags = [];
  var draftPeriods = [];
  var importRequestSeq = 0;
  var activeImportTab = 'file';
  var lastFocusedBeforeModal = null;
  var openModalStack = [];
  var lastTickDateKey = '';
  var reducedMotionQuery = null;
  var prefersReducedMotion = false;

  // 食堂转盘动画状态
  var wheelAngle = 0;
  var wheelSpinning = false;
  var wheelRafId = null;

  var rafId = null;
  var lastFrameTs = null;
  var lastDrawTs = 0;
  var animTime = 0;

  // 周视图当前浏览周次
  var viewingWeek = null;

  // 事项管理（作业 / 记要 / 备注）与编辑器状态
  var activeItemsTab = 'homework';
  var itemsSortState = {
    homework: { key: 'due', dir: 'asc' },
    note: { key: 'remind', dir: 'asc' },
    remark: { key: 'remind', dir: 'asc' }
  };
  var showCompletedHomeworks = false;
  var quickNoteCourse = null;
  var itemEditorState = {
    kind: 'homework',
    editingId: null,
    courseName: '',
    courseColor: '#e76f51',
    dueDate: '',
    dueTime: '23:59',
    remindEnabled: false,
    reminders: [],
    stars: 0,
    pinToToday: true
  };

  function getActiveViewingWeek(state, now) {
    var semInfo = TT.store.getSemesterWeek(now, state && state.semester);
    if (typeof viewingWeek !== 'number' || isNaN(viewingWeek)) {
      viewingWeek = semInfo.weekNum;
    }
    var maxW = semInfo.totalWeeks || 20;
    if (viewingWeek < 1) viewingWeek = 1;
    if (viewingWeek > maxW) viewingWeek = maxW;
    return viewingWeek;
  }

  var dom = {};

  function isVisiting() {
    return false;
  }

  // ==================== 无障碍焦点陷阱与减弱动画支持 ====================
  function rememberModalTrigger() {
    var active = document.activeElement;
    if (active && active !== document.body && !active.closest('.modal-backdrop')) {
      lastFocusedBeforeModal = active;
    }
  }

  function pushOpenModal(modalEl) {
    if (!modalEl) return;
    var idx = openModalStack.indexOf(modalEl);
    if (idx !== -1) openModalStack.splice(idx, 1);
    openModalStack.push(modalEl);
  }

  function popOpenModal(modalEl) {
    if (!modalEl) return;
    var idx = openModalStack.indexOf(modalEl);
    if (idx !== -1) openModalStack.splice(idx, 1);
  }

  function getTopOpenModal() {
    if (dom.confirmModal && !dom.confirmModal.hidden) return dom.confirmModal;
    for (var s = openModalStack.length - 1; s >= 0; s--) {
      if (openModalStack[s] && !openModalStack[s].hidden) {
        return openModalStack[s];
      }
    }
    var order = [
      dom.itemEditorModal,
      dom.quickNoteModal,
      dom.itemsModal,
      document.getElementById('course-modal'),
      dom.importModal,
      dom.semesterModal,
      dom.periodsModal,
      dom.shareModal,
      dom.libraryModal,
      dom.playgroundModal,
      dom.shopModal,
      dom.decoModal,
      dom.canteenModal,
      dom.summaryModal,
      dom.buildingModal,
      dom.badgeModal
    ];
    for (var i = 0; i < order.length; i++) {
      if (order[i] && !order[i].hidden) return order[i];
    }
    return null;
  }

  function closeModalByElement(modalEl) {
    if (!modalEl) return false;
    if (modalEl === dom.confirmModal) { closeConfirm(); return true; }
    if (modalEl === dom.itemEditorModal) { closeItemEditorModal(); return true; }
    if (modalEl === dom.quickNoteModal) { closeQuickNoteModal(); return true; }
    if (modalEl === dom.itemsModal) { closeItemsModal(); return true; }
    if (modalEl === document.getElementById('course-modal')) {
      if (TT.timetable && typeof TT.timetable.closeForm === 'function') TT.timetable.closeForm();
      popOpenModal(modalEl);
      restoreFocusIfNoModal();
      return true;
    }
    if (modalEl === dom.importModal) { closeImportModal(); return true; }
    if (modalEl === dom.semesterModal) { closeSemesterModal(); return true; }
    if (modalEl === dom.periodsModal) { closePeriodsModal(); return true; }
    if (modalEl === dom.shareModal) { closeShareModal(); return true; }
    if (modalEl === dom.libraryModal) { closeLibraryModal(); return true; }
    if (modalEl === dom.playgroundModal) { closePlaygroundModal(); return true; }
    if (modalEl === dom.shopModal) { closeShopModal(); return true; }
    if (modalEl === dom.decoModal) { closeDecoModal(); return true; }
    if (modalEl === dom.canteenModal) { closeCanteenModal(); return true; }
    if (modalEl === dom.summaryModal) { closeSummaryModal(); return true; }
    if (modalEl === dom.buildingModal) { closeBuildingModal(); return true; }
    if (modalEl === dom.badgeModal) { closeBadgeModal(); return true; }
    return false;
  }

  function restoreFocusIfNoModal() {
    if (!getTopOpenModal() && lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      if (document.body.contains(lastFocusedBeforeModal)) {
        lastFocusedBeforeModal.focus();
      }
      lastFocusedBeforeModal = null;
    }
  }

  function closeAllModals() {
    closeMoreMenu();
    if (TT.pickers && typeof TT.pickers.closeTop === 'function') TT.pickers.closeTop();
    if (dom.confirmModal && !dom.confirmModal.hidden) closeConfirm();
    if (dom.itemEditorModal && !dom.itemEditorModal.hidden) closeItemEditorModal();
    if (dom.quickNoteModal && !dom.quickNoteModal.hidden) closeQuickNoteModal();
    if (dom.itemsModal && !dom.itemsModal.hidden) closeItemsModal();
    if (TT.timetable && typeof TT.timetable.isFormOpen === 'function' && TT.timetable.isFormOpen()) {
      TT.timetable.closeForm();
    }
    if (dom.importModal && !dom.importModal.hidden) closeImportModal();
    if (dom.semesterModal && !dom.semesterModal.hidden) closeSemesterModal();
    if (dom.periodsModal && !dom.periodsModal.hidden) closePeriodsModal();
    if (dom.shareModal && !dom.shareModal.hidden) closeShareModal();
    if (dom.libraryModal && !dom.libraryModal.hidden) closeLibraryModal();
    if (dom.playgroundModal && !dom.playgroundModal.hidden) closePlaygroundModal();
    if (dom.shopModal && !dom.shopModal.hidden) closeShopModal();
    if (dom.decoModal && !dom.decoModal.hidden) closeDecoModal();
    if (dom.canteenModal && !dom.canteenModal.hidden) closeCanteenModal();
    if (dom.summaryModal && !dom.summaryModal.hidden) dom.summaryModal.hidden = true;
    if (dom.buildingModal && !dom.buildingModal.hidden) closeBuildingModal();
    if (dom.badgeModal && !dom.badgeModal.hidden) closeBadgeModal();
    openModalStack = [];
  }

  function trapFocusInModal(modalEl, ev) {
    var selector = 'button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])';
    var all = modalEl.querySelectorAll(selector);
    var focusable = [];
    for (var i = 0; i < all.length; i++) {
      if (all[i].offsetParent !== null) focusable.push(all[i]);
    }
    if (focusable.length === 0) return;

    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (ev.shiftKey) {
      if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
        ev.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
      ev.preventDefault();
      first.focus();
    }
  }

  function initReducedMotionWatcher() {
    if (typeof window.matchMedia !== 'function') return;
    reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    prefersReducedMotion = Boolean(reducedMotionQuery.matches);
    var onChange = function (ev) {
      prefersReducedMotion = Boolean(ev.matches);
      if (prefersReducedMotion) {
        stopTownLoop();
        if (currentView === 'town' && activeTownCanvas) drawTownFrame();
      } else if (currentView === 'town' && activeTownCanvas) {
        startTownLoop();
      }
    };
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', onChange);
    } else if (typeof reducedMotionQuery.addListener === 'function') {
      reducedMotionQuery.addListener(onChange);
    }
  }

  // 视图标签栏顺序：0=周视图，1=今日，2=小镇
  function syncViewTabsUI(view) {
    var idx = view === 'today' ? 1 : (view === 'town' ? 2 : 0);
    if (dom.viewTabBar) {
      dom.viewTabBar.setAttribute('data-active-index', String(idx));
    }
    for (var i = 0; i < dom.tabBtns.length; i++) {
      var active = dom.tabBtns[i].getAttribute('data-view') === view;
      dom.tabBtns[i].classList.toggle('is-active', active);
      dom.tabBtns[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  function showToast(message, isCelebration) {
    if (!dom.toast) return;
    dom.toast.textContent = message;
    dom.toast.classList.toggle('is-celebration', Boolean(isCelebration));
    dom.toast.hidden = false;
    dom.toast.classList.add('is-visible');
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('is-visible');
      dom.toast.classList.remove('is-celebration');
      dom.toast.hidden = true;
    }, isCelebration ? 3200 : 2400);
  }

  function getEffectiveNow() {
    return new Date();
  }

  function getDisplayedState() {
    return TT.store.getStateSnapshot();
  }

  function updateCoinDisplays() {
    var coins = TT.store.getCoins();
    var maxCoins = TT.store.getMaxCoins ? TT.store.getMaxCoins() : 99999;
    var text = coins >= maxCoins ? '💰 ' + coins + ' (上限)' : '💰 ' + coins + ' 金币';
    if (activeCoinPill) activeCoinPill.textContent = text;
    if (dom.libraryCoinsPill) dom.libraryCoinsPill.textContent = text;
    if (dom.shopCoinsPill) dom.shopCoinsPill.textContent = text;
  }

  function updateBadgeMenuLabel() {
    if (!dom.menuBadges || !TT.growth) return;
    var badges = TT.growth.getBadges(TT.store.getStateSnapshot(), getEffectiveNow());
    var unlockedCount = 0;
    for (var i = 0; i < badges.length; i++) {
      if (badges[i].unlocked) unlockedCount += 1;
    }
    dom.menuBadges.textContent = '🏅 勋章墙（' + unlockedCount + '/' + badges.length + '）';
  }

  function updateRemindersMenuLabel() {
    if (!dom.menuReminders) return;
    var enabled = TT.native && TT.native.isRemindersEnabled();
    dom.menuReminders.textContent = enabled ? '🔔 课前提醒（开）' : '🔔 课前提醒（关）';
  }

  function syncNativeRemindersQuietly() {
    var snap = TT.store.getStateSnapshot();
    if (TT.native && TT.native.isNative()) {
      if (TT.native.isRemindersEnabled()) {
        TT.native.syncClassReminders(snap, false);
      }
      if (typeof TT.native.syncItemReminders === 'function') {
        TT.native.syncItemReminders(snap, false);
      }
    }
  }

  function syncNativeItemReminders(forcePrompt) {
    if (!TT.native || !TT.native.isNative() || typeof TT.native.syncItemReminders !== 'function') {
      return Promise.resolve({ ok: false, reason: 'not_native' });
    }
    return TT.native.syncItemReminders(TT.store.getStateSnapshot(), Boolean(forcePrompt));
  }

  function updateHeaderItemsBadge() {
    if (!dom.headerItemsBadge || !TT.store || typeof TT.store.getHomeworks !== 'function') return;
    var hws = TT.store.getHomeworks();
    var pendingCount = 0;
    for (var i = 0; i < hws.length; i++) {
      if (hws[i] && !hws[i].completed) pendingCount += 1;
    }
    if (pendingCount > 0) {
      dom.headerItemsBadge.textContent = pendingCount > 99 ? '99+' : String(pendingCount);
      dom.headerItemsBadge.hidden = false;
    } else {
      dom.headerItemsBadge.hidden = true;
    }
  }

  function celebrateBadgeDiff(badgeDiff, delayMs) {
    if (!badgeDiff) return;
    var parts = [];
    if (badgeDiff.newlyUnlocked && badgeDiff.newlyUnlocked.length > 0) {
      var unlockNames = badgeDiff.newlyUnlocked.map(function (b) { return b.icon + ' ' + b.name; }).join('、');
      parts.push('解锁勋章：' + unlockNames);
    }
    if (badgeDiff.upgraded && badgeDiff.upgraded.length > 0) {
      var upNames = badgeDiff.upgraded.map(function (b) { return b.icon + ' ' + b.name + '→' + b.tierLabel; }).join('、');
      parts.push('勋章升级：' + upNames);
    }
    if (parts.length === 0) return;

    if (secondaryToastTimer) {
      window.clearTimeout(secondaryToastTimer);
      secondaryToastTimer = null;
    }
    var msg = '🏅 ' + parts.join('；');
    if (delayMs && delayMs > 0) {
      secondaryToastTimer = window.setTimeout(function () {
        if (TT.native) TT.native.haptic('success');
        showToast(msg, true);
      }, delayMs);
    } else {
      if (TT.native) TT.native.haptic('success');
      showToast(msg, true);
    }
  }

  function snapshotBadges() {
    if (!TT.growth) return [];
    return TT.growth.getBadges(TT.store.getStateSnapshot(), getEffectiveNow());
  }

  function checkAndCelebrateBadges(beforeBadges, delayMs) {
    if (!TT.growth || !beforeBadges) return;
    updateBadgeMenuLabel();
    var afterBadges = TT.growth.getBadges(TT.store.getStateSnapshot(), getEffectiveNow());
    var diff = TT.growth.diffBadgeUpgrades(beforeBadges, afterBadges);
    celebrateBadgeDiff(diff, delayMs);
  }

  function openConfirm(options) {
    rememberModalTrigger();
    var isDanger = options.danger !== false;
    dom.confirmTitle.textContent = options.title || '请确认';
    dom.confirmMessage.textContent = options.message || '';
    dom.confirmCancel.textContent = options.cancelText || '取消';
    dom.confirmOk.textContent = options.confirmText || '确认';
    dom.confirmOk.className = isDanger ? 'btn btn-danger' : 'btn btn-primary';
    confirmCallback = options.onConfirm || null;
    confirmOpenedAt = Date.now();
    dom.confirmModal.hidden = false;
    pushOpenModal(dom.confirmModal);
    // 危险操作默认聚焦安全按钮「取消」，彻底避免误触
    if (isDanger) {
      dom.confirmCancel.focus();
    } else {
      dom.confirmOk.focus();
    }
  }

  function closeConfirm() {
    dom.confirmModal.hidden = true;
    confirmCallback = null;
    popOpenModal(dom.confirmModal);
    restoreFocusIfNoModal();
  }

  // ==================== 分享海报、课表口令与日历导出弹窗 ====================
  function renderSharePoster() {
    if (!TT.share) return;
    var state = TT.store.getStateSnapshot();
    var now = getEffectiveNow();
    var nick = state.nickname || '';

    dom.shareCurrentNick.textContent = '小镇主人：' + (nick || '未命名');

    TT.share.renderPoster(dom.posterCanvas, state, {
      theme: selectedPosterTheme,
      nickname: nick,
      now: now
    });
  }

  function showShareStep(showNicknameStep) {
    editingNicknameInShare = Boolean(showNicknameStep);
    dom.shareNicknameStep.hidden = !showNicknameStep;
    dom.shareMainStep.hidden = showNicknameStep;
    dom.shareNickError.hidden = true;

    if (showNicknameStep) {
      dom.shareNickInput.value = TT.store.getNickname() || '';
      dom.shareNickInput.focus();
    } else {
      renderSharePoster();
    }
  }

  function openShareModal() {
    closeMoreMenu();
    rememberModalTrigger();
    var existingNick = TT.store.getNickname();
    dom.shareModal.hidden = false;
    pushOpenModal(dom.shareModal);
    showShareStep(!existingNick);
  }

  function closeShareModal() {
    if (dom.shareModal) dom.shareModal.hidden = true;
    popOpenModal(dom.shareModal);
    editingNicknameInShare = false;
    restoreFocusIfNoModal();
  }

  function copyTextToClipboard(text) {
    if (TT.native && typeof TT.native.copyText === 'function') {
      return TT.native.copyText(text);
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text);
    }
    return Promise.reject(new Error('copy_failed'));
  }

  // ==================== 课表导入（Word / Excel / PDF / 口令 / 文本）与日历导出 ====================
  function setImportAlert(msg, kind) {
    if (!dom.importStatusAlert) return;
    if (!msg) {
      dom.importStatusAlert.hidden = true;
      dom.importStatusAlert.textContent = '';
      return;
    }
    dom.importStatusAlert.className = 'form-alert ' + (kind === 'error' ? 'form-alert-error' : 'form-alert-warn');
    dom.importStatusAlert.textContent = msg;
    dom.importStatusAlert.hidden = false;
  }

  function resetImportPreview() {
    importParsedCourses = [];
    importParsedSemester = null;
    importParsedPeriods = null;
    importParsedTermHint = null;
    importSelectedTermKey = '';
    importExistingTermKey = '';
    importNewStartDate = '';
    importCheckedFlags = [];
    if (dom.importPreviewSection) dom.importPreviewSection.hidden = true;
    if (dom.importPreviewList) dom.importPreviewList.textContent = '';
    if (dom.importTermGrid) dom.importTermGrid.textContent = '';
    if (dom.importTermHintPill) dom.importTermHintPill.hidden = true;
    if (dom.importTermSelectedBadge) dom.importTermSelectedBadge.hidden = true;
    if (dom.importTermRelationBox) dom.importTermRelationBox.hidden = true;
    if (dom.importSyncSemWrap) dom.importSyncSemWrap.hidden = true;
    if (dom.importSyncPeriodsWrap) dom.importSyncPeriodsWrap.hidden = true;
    if (dom.btnConfirmImport) {
      dom.btnConfirmImport.disabled = true;
      dom.btnConfirmImport.textContent = '确认导入';
    }
  }

  function getSelectedImportTermItem() {
    return importSelectedTermKey && TT.store && typeof TT.store.getTermCatalogItem === 'function'
      ? TT.store.getTermCatalogItem(importSelectedTermKey)
      : null;
  }

  function updateImportConfirmButton() {
    var checkedCount = 0;
    for (var i = 0; i < importCheckedFlags.length; i++) {
      if (importCheckedFlags[i]) checkedCount += 1;
    }
    var termItem = getSelectedImportTermItem();
    if (!termItem) {
      dom.btnConfirmImport.disabled = true;
      dom.btnConfirmImport.textContent = '请先选择对应学期';
    } else if (checkedCount === 0) {
      dom.btnConfirmImport.disabled = true;
      dom.btnConfirmImport.textContent = '确认导入';
    } else {
      dom.btnConfirmImport.disabled = false;
      dom.btnConfirmImport.textContent = '导入到「' + termItem.label + '」(' + checkedCount + ')';
    }
    if (dom.importCheckAll) {
      dom.importCheckAll.checked = checkedCount > 0 && checkedCount === importCheckedFlags.length;
    }
  }

  function updateImportTermRelationUI() {
    if (!dom.importTermRelationBox || !TT.store) return;
    var termItem = getSelectedImportTermItem();
    var savedTerms = TT.store.getTerms();
    var activeTerm = TT.store.getActiveTerm();
    var now = getEffectiveNow();

    // 同步网格高亮与「大五/研究生」按钮状态
    if (dom.importTermGrid) {
      var btns = dom.importTermGrid.querySelectorAll('.import-term-chip');
      for (var i = 0; i < btns.length; i++) {
        var k = btns[i].getAttribute('data-term-key');
        btns[i].classList.toggle('is-selected', Boolean(termItem && k === termItem.key));
        btns[i].setAttribute('aria-checked', termItem && k === termItem.key ? 'true' : 'false');
      }
    }
    if (dom.importTermSelectedBadge) {
      if (termItem && termItem.group === 'more') {
        dom.importTermSelectedBadge.textContent = '已选：' + termItem.label;
        dom.importTermSelectedBadge.hidden = false;
      } else {
        dom.importTermSelectedBadge.hidden = true;
      }
    }

    if (!termItem) {
      dom.importTermRelationBox.hidden = true;
      if (dom.importModeBar) dom.importModeBar.hidden = true;
      updateImportConfirmButton();
      return;
    }

    var existingTarget = null;
    for (var s = 0; s < savedTerms.length; s++) {
      if (savedTerms[s].termKey === termItem.key) {
        existingTarget = savedTerms[s];
        break;
      }
    }
    var isEmptySinglePlaceholder = savedTerms.length === 1 && activeTerm && !activeTerm.termKey && activeTerm.courses.length === 0;
    var activeSemMeta = activeTerm ? TT.store.getSemesterWeekMeta(now, activeTerm.semester) : { inRange: false };

    dom.importTermRelationBox.hidden = false;

    if (isEmptySinglePlaceholder) {
      if (dom.importModeBar) dom.importModeBar.hidden = true;
      if (dom.importExistingLabelRow) dom.importExistingLabelRow.hidden = true;
      if (dom.importActivateRow) dom.importActivateRow.hidden = true;
      if (!importNewStartDate) {
        importNewStartDate = (importParsedSemester && importParsedSemester.startDate) ||
          TT.store.suggestTermStartDate(termItem.key, importParsedTermHint, now);
      }
      if (dom.importNewStartRow && dom.btnImportNewStart) {
        dom.btnImportNewStart.textContent = importNewStartDate + ' 📅';
        dom.importNewStartRow.hidden = false;
      }
      dom.importTermRelationText.textContent =
        '✨ 将建立「' + termItem.label + '」课表，后续导入下学期课表时会自动独立存档并按日期无缝衔接。';
    } else if (!existingTarget) {
      // 全新学期：绝不覆盖当前学期！
      if (dom.importModeBar) dom.importModeBar.hidden = true;
      if (!importNewStartDate) {
        importNewStartDate = (importParsedSemester && importParsedSemester.startDate) ||
          TT.store.suggestTermStartDate(termItem.key, importParsedTermHint, now);
      }
      if (dom.importNewStartRow && dom.btnImportNewStart) {
        dom.btnImportNewStart.textContent = importNewStartDate + ' 📅';
        dom.importNewStartRow.hidden = false;
      }

      var curLabel = activeTerm ? activeTerm.label : '当前学期';
      if (activeTerm && !activeTerm.termKey && activeTerm.courses.length > 0) {
        if (!importExistingTermKey || importExistingTermKey === termItem.key) {
          importExistingTermKey = TT.store.suggestCompanionTermKey(termItem.key);
        }
        var compItem = TT.store.getTermCatalogItem(importExistingTermKey);
        curLabel = compItem ? compItem.label : '原有学期';
        if (dom.importExistingLabelRow && dom.btnImportExistingTerm) {
          dom.btnImportExistingTerm.textContent = curLabel + ' ▾';
          dom.importExistingLabelRow.hidden = false;
        }
      } else if (dom.importExistingLabelRow) {
        dom.importExistingLabelRow.hidden = true;
      }

      dom.importTermRelationText.textContent =
        '✨ 将作为「' + termItem.label + '」独立存档，完整保留「' + curLabel + '」课表与打卡，开学后自动无缝衔接！';

      if (dom.importActivateRow && activeTerm && activeTerm.courses.length > 0) {
        var newSemMeta = TT.store.getSemesterWeekMeta(now, { startDate: importNewStartDate, totalWeeks: 20 });
        var defaultSwitch = Boolean(newSemMeta.inRange && !activeSemMeta.inRange);
        var keepRadio = document.querySelector('input[name="importActivate"][value="keep"]');
        var switchRadio = document.querySelector('input[name="importActivate"][value="switch"]');
        if (keepRadio && switchRadio) {
          keepRadio.checked = !defaultSwitch;
          switchRadio.checked = defaultSwitch;
        }
        if (dom.importActivateKeepLabel) dom.importActivateKeepLabel.textContent = '继续用「' + curLabel + '」';
        if (dom.importActivateSwitchLabel) dom.importActivateSwitchLabel.textContent = '立即切换预览「' + termItem.label + '」';
        dom.importActivateRow.hidden = false;
      } else if (dom.importActivateRow) {
        dom.importActivateRow.hidden = true;
      }
    } else {
      // 目标学期已存在：显示针对该学期的追加/覆盖选项，其他学期完全不受影响
      if (dom.importExistingLabelRow) dom.importExistingLabelRow.hidden = true;
      if (dom.importNewStartRow) dom.importNewStartRow.hidden = true;
      if (dom.importModeBar) dom.importModeBar.hidden = false;
      if (dom.importModeAppendLabel) dom.importModeAppendLabel.textContent = '追加到「' + termItem.label + '」';
      if (dom.importModeReplaceLabel) dom.importModeReplaceLabel.textContent = '覆盖替换「' + termItem.label + '」';

      var isSameAsActive = Boolean(activeTerm && existingTarget.id === activeTerm.id);
      if (isSameAsActive) {
        dom.importTermRelationText.textContent =
          '📌 将更新当前「' + termItem.label + '」（已有 ' + existingTarget.courseCount + ' 门课），其他学期课表不受影响。';
        if (dom.importActivateRow) dom.importActivateRow.hidden = true;
      } else {
        dom.importTermRelationText.textContent =
          '📌 将更新已存档的「' + termItem.label + '」（已有 ' + existingTarget.courseCount + ' 门课），当前「' + activeTerm.label + '」不受影响。';
        if (dom.importActivateRow) {
          if (dom.importActivateKeepLabel) dom.importActivateKeepLabel.textContent = '继续用「' + activeTerm.label + '」';
          if (dom.importActivateSwitchLabel) dom.importActivateSwitchLabel.textContent = '立即切换查看「' + termItem.label + '」';
          var keepR2 = document.querySelector('input[name="importActivate"][value="keep"]');
          if (keepR2) keepR2.checked = true;
          dom.importActivateRow.hidden = false;
        }
      }
    }

    updateImportConfirmButton();
  }

  function selectImportTermKey(termKey) {
    importSelectedTermKey = termKey || '';
    importNewStartDate = '';
    updateImportTermRelationUI();
  }

  function renderImportTermSelector() {
    if (!dom.importTermGrid || !TT.store) return;
    var catalog = TT.store.getTermCatalog();
    var savedTerms = TT.store.getTerms();
    var activeTerm = TT.store.getActiveTerm();
    var savedByKey = Object.create(null);
    for (var s = 0; s < savedTerms.length; s++) {
      if (savedTerms[s] && savedTerms[s].termKey) {
        savedByKey[savedTerms[s].termKey] = savedTerms[s];
      }
    }

    var hintHalf = importParsedTermHint && (importParsedTermHint.half === 1 || importParsedTermHint.half === 2)
      ? importParsedTermHint.half
      : 0;

    if (dom.importTermHintPill) {
      if (importParsedTermHint && importParsedTermHint.displayText) {
        dom.importTermHintPill.textContent = '识别：' + importParsedTermHint.displayText;
        dom.importTermHintPill.hidden = false;
      } else {
        dom.importTermHintPill.hidden = true;
      }
    }

    dom.importTermGrid.textContent = '';
    for (var i = 0; i < catalog.length; i++) {
      var item = catalog[i];
      if (item.group !== 'undergrad') continue;
      (function (catItem) {
        var existing = savedByKey[catItem.key];
        var isCur = Boolean(existing && activeTerm && existing.id === activeTerm.id);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'import-term-chip' +
          (existing ? ' has-saved' : '') +
          (hintHalf && catItem.half === hintHalf ? ' is-hint-half' : '');
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', 'false');
        btn.setAttribute('data-term-key', catItem.key);

        var nameSpan = document.createElement('span');
        nameSpan.className = 'import-term-chip-name';
        nameSpan.textContent = catItem.label;
        btn.appendChild(nameSpan);

        if (existing) {
          var subTag = document.createElement('span');
          subTag.className = 'import-term-chip-tag';
          subTag.textContent = isCur ? '当前' : '已有';
          btn.appendChild(subTag);
        }

        btn.addEventListener('click', function () {
          if (TT.native) TT.native.haptic('selection');
          selectImportTermKey(catItem.key);
        });
        dom.importTermGrid.appendChild(btn);
      })(item);
    }

    // 智能预选（仅在明确知道年级时预选：1. 文件/口令自带年级；2. 当前已标注年级且文件明确区分上下学期）
    var autoKey = '';
    if (importParsedTermHint && importParsedTermHint.detectedTermKey) {
      autoKey = importParsedTermHint.detectedTermKey;
    } else if (activeTerm && activeTerm.termKey && hintHalf) {
      var activeCat = TT.store.getTermCatalogItem(activeTerm.termKey);
      if (activeCat) {
        if (activeCat.half === hintHalf) {
          autoKey = activeCat.key;
        } else {
          var nextOrder = activeCat.order + 1;
          for (var c = 0; c < catalog.length; c++) {
            if (catalog[c].order === nextOrder) {
              autoKey = catalog[c].key;
              break;
            }
          }
        }
      }
    }

    selectImportTermKey(autoKey);
  }

  function formatChangedPeriodsHint(periodsInfo) {
    if (!periodsInfo || !Array.isArray(periodsInfo.periods) || !Array.isArray(periodsInfo.changedNums) || periodsInfo.changedNums.length === 0) {
      return '同时同步节次作息时间';
    }
    var nums = periodsInfo.changedNums;
    var firstNum = nums[0];
    var lastNum = nums[nums.length - 1];
    var rangeLabel = nums.length === 1
      ? '第 ' + firstNum + ' 节'
      : '第 ' + firstNum + '–' + lastNum + ' 节';
    var sampleP = periodsInfo.periods[firstNum - 1];
    var sampleText = sampleP ? '，如第 ' + sampleP.n + ' 节 ' + sampleP.start + '–' + sampleP.end : '';
    return '同时同步节次作息时间（' + rangeLabel + sampleText + '）';
  }

  function renderImportPreview(courses, sourceLabel, semesterInfo, periodsInfo, termHint) {
    importParsedCourses = courses || [];
    importParsedSemester = semesterInfo || null;
    importParsedPeriods = periodsInfo && Array.isArray(periodsInfo.periods) ? periodsInfo : null;
    importParsedTermHint = termHint || null;
    importCheckedFlags = importParsedCourses.map(function () { return true; });

    if (importParsedCourses.length === 0) {
      resetImportPreview();
      return;
    }

    var dayLabels = TT.timetable.DAY_LABELS;
    dom.importPreviewTitle.textContent = '从' + sourceLabel + '识别到 ' + importParsedCourses.length + ' 个课程时段';
    dom.importPreviewList.textContent = '';

    for (var i = 0; i < importParsedCourses.length; i++) {
      (function (idx, c) {
        var row = document.createElement('label');
        row.className = 'import-preview-row';

        var chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = true;
        chk.addEventListener('change', function () {
          importCheckedFlags[idx] = chk.checked;
          updateImportConfirmButton();
        });

        var dot = document.createElement('span');
        dot.className = 'import-preview-dot';
        dot.style.backgroundColor = c.color || '#e76f51';

        var body = document.createElement('div');
        body.className = 'import-preview-body';

        var titleLine = document.createElement('div');
        titleLine.className = 'import-preview-name';
        titleLine.textContent = c.name + (c.credits ? '（' + c.credits + ' 学分）' : '');

        var periodStr = c.startPeriod === c.endPeriod
          ? '第' + c.startPeriod + '节'
          : '第' + c.startPeriod + '–' + c.endPeriod + '节';
        var weekStr = TT.store.formatWeeksLabel(c);
        var metaParts = [dayLabels[c.day - 1] + ' ' + periodStr, weekStr];
        if (c.customStart && c.customEnd) metaParts.push(c.customStart + '–' + c.customEnd);
        if (c.location) metaParts.push('@' + c.location);
        if (c.teacher) metaParts.push(c.teacher);

        var metaLine = document.createElement('div');
        metaLine.className = 'import-preview-meta';
        metaLine.textContent = metaParts.join(' · ');

        body.appendChild(titleLine);
        body.appendChild(metaLine);
        row.appendChild(chk);
        row.appendChild(dot);
        row.appendChild(body);
        dom.importPreviewList.appendChild(row);
      })(i, importParsedCourses[i]);
    }

    if (importParsedSemester && dom.importSyncSemWrap) {
      dom.importSyncSemLabel.textContent =
        '同时同步对方的学期设置（开学周一 ' + importParsedSemester.startDate + '，共 ' + importParsedSemester.totalWeeks + ' 周）';
      dom.importSyncSemester.checked = true;
      dom.importSyncSemWrap.hidden = false;
    } else if (dom.importSyncSemWrap) {
      dom.importSyncSemWrap.hidden = true;
    }

    if (importParsedPeriods && dom.importSyncPeriodsWrap) {
      dom.importSyncPeriodsLabel.textContent = formatChangedPeriodsHint(importParsedPeriods);
      dom.importSyncPeriods.checked = true;
      dom.importSyncPeriodsWrap.hidden = false;
    } else if (dom.importSyncPeriodsWrap) {
      dom.importSyncPeriodsWrap.hidden = true;
    }

    renderImportTermSelector();
    dom.importPreviewSection.hidden = false;
    updateImportConfirmButton();
  }

  function switchImportTab(tabName) {
    importRequestSeq += 1;
    activeImportTab = tabName;
    var tabIdx = tabName === 'passcode' ? 1 : (tabName === 'text' ? 2 : 0);
    if (dom.importTabsWrap) {
      dom.importTabsWrap.setAttribute('data-active-index', String(tabIdx));
    }
    for (var i = 0; i < dom.importTabBtns.length; i++) {
      var btn = dom.importTabBtns[i];
      var active = btn.getAttribute('data-import-tab') === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    dom.importPaneFile.hidden = tabName !== 'file';
    dom.importPanePasscode.hidden = tabName !== 'passcode';
    dom.importPaneText.hidden = tabName !== 'text';
    setImportAlert('');
  }

  function handleImportFileSelected(file) {
    if (!file || !TT.io) return;
    var reqId = ++importRequestSeq;
    setImportAlert('正在离线解析「' + file.name + '」…', 'warn');
    resetImportPreview();
    if (dom.importFileInput) dom.importFileInput.value = '';
    TT.io.parseFile(file)
      .then(function (res) {
        if (reqId !== importRequestSeq) return;
        if (res.courses && res.courses.length > 0) {
          setImportAlert(res.warning || '', 'warn');
          renderImportPreview(res.courses, res.format || file.name, null, res.periodsInfo || null, res.termHint || null);
        } else {
          setImportAlert(
            res.warning || '未能从该文件识别到标准课表格式。可先下载 CSV 模板对照，或复制文字到「文本识别」页签导入。',
            'error'
          );
          if (res.rawText && dom.importTextInput) {
            dom.importTextInput.value = res.rawText.slice(0, 4000);
          }
        }
      })
      .catch(function (err) {
        if (reqId !== importRequestSeq) return;
        setImportAlert((err && err.message) || '文件解析失败，请确认文件未损坏', 'error');
      });
  }

  function openImportModal(defaultTab) {
    closeMoreMenu();
    if (isVisiting()) {
      showToast('串门模式下请先「回到我的小镇」再导入课表');
      return;
    }
    rememberModalTrigger();
    importRequestSeq += 1;
    resetImportPreview();
    setImportAlert('');
    if (dom.importFileInput) dom.importFileInput.value = '';
    if (dom.importPasscodeInput) dom.importPasscodeInput.value = '';
    switchImportTab(defaultTab || 'file');
    dom.importModal.hidden = false;
    pushOpenModal(dom.importModal);
    dom.importCloseBtn.focus();
  }

  function closeImportModal() {
    importRequestSeq += 1;
    if (dom.importModal) dom.importModal.hidden = true;
    popOpenModal(dom.importModal);
    restoreFocusIfNoModal();
  }

  function handleExportICS() {
    closeMoreMenu();
    if (!TT.io) return;
    var state = getDisplayedState();
    if (!state.courses || state.courses.length === 0) {
      showToast('当前课表为空，先添加或导入课程再导出日历吧');
      return;
    }
    var res = TT.io.downloadICS(state, { now: getEffectiveNow() });
    if (res && res.eventCount > 0) {
      showToast('📅 已导出日历文件（含 ' + res.eventCount + ' 个周期日程与课前 15 分钟提醒）', true);
    } else {
      showToast('没有可导出的有效课程时段');
    }
  }

  function handleCopyPasscode() {
    if (!TT.io) return;
    var state = TT.store.getStateSnapshot();
    if (!state.courses || state.courses.length === 0) {
      showToast('当前课表为空，先加课再生成分享口令吧');
      return;
    }
    var encoded = TT.io.encodePasscode(state, {
      nickname: state.nickname || '同学',
      hideLocation: dom.shareHideLoc && dom.shareHideLoc.checked
    });
    copyTextToClipboard(encoded.message)
      .then(function () {
        if (TT.native) TT.native.haptic('success');
        showToast('🔑 课表分享口令已复制（共 ' + encoded.count + ' 个时段），发给同学即可导入！', true);
      })
      .catch(function () {
        showToast('剪贴板复制失败，请点击「分享口令」直接发送');
      });
  }

  function handleSharePasscode() {
    if (!TT.io) return;
    var state = TT.store.getStateSnapshot();
    if (!state.courses || state.courses.length === 0) {
      showToast('当前课表为空，先加课再分享课表吧');
      return;
    }
    var encoded = TT.io.encodePasscode(state, {
      nickname: state.nickname || '同学',
      hideLocation: dom.shareHideLoc && dom.shareHideLoc.checked
    });
    if (TT.native && typeof TT.native.shareText === 'function') {
      TT.native.shareText('分享我的课表小镇课表', encoded.message, '分享课表口令')
        .then(function (res) {
          if (res && res.mode === 'clipboard') {
            showToast('🔑 课表分享口令已复制（共 ' + encoded.count + ' 个时段）', true);
          }
        })
        .catch(function () {});
    } else {
      handleCopyPasscode();
    }
  }

  // ==================== 多学期切换与学期周次设置弹窗 ====================
  function switchActiveTerm(termId, customToast) {
    if (!TT.store || typeof TT.store.switchTerm !== 'function') return;
    var switched = TT.store.switchTerm(termId);
    if (!switched) return;
    viewingWeek = null;
    updateBadgeMenuLabel();
    updateHeaderItemsBadge();
    syncNativeRemindersQuietly();
    renderApp({ snapWalker: true });
    if (dom.itemsModal && !dom.itemsModal.hidden) renderItemsModal();
    showToast(customToast || ('🎓 已切换至「' + switched.label + '」课表'), true);
  }

  function handleCrossTermChange(targetTermId, edge, animMeta) {
    if (!TT.store || typeof TT.store.switchTerm !== 'function') return;
    var switched = TT.store.switchTerm(targetTermId);
    if (!switched) return;
    var totalW = (switched.semester && switched.semester.totalWeeks) || 20;
    viewingWeek = edge === 'next' ? 1 : totalW;
    var dir = animMeta && animMeta.dir ? animMeta.dir : (edge === 'next' ? 1 : -1);
    var fromOffsetPx = animMeta && typeof animMeta.fromOffsetPx === 'number' ? animMeta.fromOffsetPx : 0;
    updateBadgeMenuLabel();
    updateHeaderItemsBadge();
    syncNativeRemindersQuietly();
    renderApp({ weekTransition: { dir: dir, fromOffsetPx: fromOffsetPx } });
    showToast('✨ 已无缝衔接至「' + switched.label + '」第 ' + viewingWeek + ' 周');
  }

  function openTermSwitcher() {
    closeMoreMenu();
    if (!TT.pickers || typeof TT.pickers.openTermSwitcher !== 'function') {
      openSemesterModal();
      return;
    }
    var terms = TT.store.getTerms();
    var activeTerm = TT.store.getActiveTerm();
    TT.pickers.openTermSwitcher({
      terms: terms,
      activeTermId: activeTerm ? activeTerm.id : '',
      now: getEffectiveNow(),
      onSelectTerm: function (termId) {
        if (activeTerm && termId === activeTerm.id) return;
        switchActiveTerm(termId);
      },
      onOpenImport: function () {
        openImportModal('file');
      },
      onOpenSettings: openSemesterModal
    });
  }

  function updateSemesterPreview() {
    if (!dom.semesterStartInput || !dom.semesterWeeksSelect || !dom.semesterPreviewPill) return;
    var gradeKey = dom.semesterGradeInput ? dom.semesterGradeInput.value : '';
    var gradeCat = gradeKey && TT.store.getTermCatalogItem ? TT.store.getTermCatalogItem(gradeKey) : null;
    if (dom.semesterGradeDisplay) {
      dom.semesterGradeDisplay.textContent = gradeCat ? gradeCat.label : '当前学期（点击设置年级）';
    }
    var startStr = dom.semesterStartInput.value;
    var totalWeeks = parseInt(dom.semesterWeeksSelect.value, 10) || 20;
    if (dom.semesterStartDisplay) {
      dom.semesterStartDisplay.textContent = startStr || '请选择日期';
    }
    if (dom.semesterWeeksDisplay) {
      dom.semesterWeeksDisplay.textContent = '共 ' + totalWeeks + ' 周';
    }
    var now = getEffectiveNow();
    var info = TT.store.getSemesterWeek(now, { startDate: startStr, totalWeeks: totalWeeks });
    var dateLabel = now.getFullYear() + '/' + ('0' + (now.getMonth() + 1)).slice(-2) + '/' + ('0' + now.getDate()).slice(-2);
    if (info.inRange) {
      dom.semesterPreviewPill.textContent = '按此设置，今天（' + dateLabel + '）为 第 ' + info.weekNum + ' 周（共 ' + info.totalWeeks + ' 周）';
    } else if (info.rawWeek < 1) {
      dom.semesterPreviewPill.textContent = '按此设置，今天（' + dateLabel + '）距离开学还有 ' + Math.abs(info.rawWeek - 1) + ' 周，周视图将默认展示第 1 周';
    } else {
      dom.semesterPreviewPill.textContent = '按此设置，今天（' + dateLabel + '）已超过第 ' + info.totalWeeks + ' 周，周视图将默认展示第 ' + info.totalWeeks + ' 周';
    }
  }

  function renderSemesterTermsList() {
    if (!dom.semesterTermsSection || !dom.semesterTermsList || !TT.store) return;
    var terms = TT.store.getTerms();
    var activeTerm = TT.store.getActiveTerm();
    if (terms.length <= 1) {
      dom.semesterTermsSection.hidden = true;
      dom.semesterTermsList.textContent = '';
      return;
    }

    dom.semesterTermsList.textContent = '';
    for (var i = 0; i < terms.length; i++) {
      (function (t) {
        var isAct = Boolean(activeTerm && t.id === activeTerm.id);
        var row = document.createElement('div');
        row.className = 'semester-term-row' + (isAct ? ' is-active' : '');

        var info = document.createElement('div');
        info.className = 'semester-term-info';

        var title = document.createElement('div');
        title.className = 'semester-term-title';
        title.textContent = t.label + (isAct ? '（当前）' : '');

        var sub = document.createElement('div');
        sub.className = 'semester-term-sub';
        sub.textContent = t.courseCount + ' 门课 · 开学 ' + t.semester.startDate + '（' + t.semester.totalWeeks + '周）';

        info.appendChild(title);
        info.appendChild(sub);

        var actions = document.createElement('div');
        actions.className = 'semester-term-actions';

        if (!isAct) {
          var swBtn = document.createElement('button');
          swBtn.type = 'button';
          swBtn.className = 'btn btn-secondary btn-tiny';
          swBtn.textContent = '切换';
          swBtn.addEventListener('click', function () {
            closeSemesterModal();
            switchActiveTerm(t.id);
          });
          actions.appendChild(swBtn);
        }

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-slot-action is-del';
        delBtn.textContent = '删除';
        delBtn.addEventListener('click', function () {
          openConfirm({
            title: '删除「' + t.label + '」课表',
            message: '将移除「' + t.label + '」的 ' + t.courseCount + ' 门课程与该学期打卡记录（不影响其他学期及金币/装饰/勋章），确定删除吗？',
            confirmText: '确认删除',
            danger: true,
            onConfirm: function () {
              var res = TT.store.deleteTerm(t.id);
              if (res && res.ok) {
                var cur = TT.store.getActiveTerm();
                if (dom.semesterGradeInput) dom.semesterGradeInput.value = (cur && cur.termKey) || '';
                dom.semesterStartInput.value = (cur && cur.semester.startDate) || TT.store.getSemester().startDate;
                dom.semesterWeeksSelect.value = String((cur && cur.semester.totalWeeks) || TT.store.getSemester().totalWeeks);
                updateSemesterPreview();
                renderSemesterTermsList();
                viewingWeek = null;
                updateHeaderItemsBadge();
                syncNativeRemindersQuietly();
                renderApp({ snapWalker: true });
                showToast('已删除「' + t.label + '」学期存档');
              }
            }
          });
        });
        actions.appendChild(delBtn);

        row.appendChild(info);
        row.appendChild(actions);
        dom.semesterTermsList.appendChild(row);
      })(terms[i]);
    }
    dom.semesterTermsSection.hidden = false;
  }

  function openSemesterModal() {
    closeMoreMenu();
    rememberModalTrigger();
    var activeTerm = TT.store.getActiveTerm();
    var sem = TT.store.getSemester();
    if (dom.semesterGradeInput) {
      dom.semesterGradeInput.value = (activeTerm && activeTerm.termKey) || '';
    }
    dom.semesterStartInput.value = sem.startDate;
    dom.semesterWeeksSelect.value = String(sem.totalWeeks);
    updateSemesterPreview();
    renderSemesterTermsList();
    dom.semesterModal.hidden = false;
    pushOpenModal(dom.semesterModal);
  }

  function closeSemesterModal() {
    if (dom.semesterModal) dom.semesterModal.hidden = true;
    popOpenModal(dom.semesterModal);
    restoreFocusIfNoModal();
  }

  // ==================== 节次作息时间设置弹窗 ====================
  function showPeriodsError(msg) {
    if (!dom.periodsFormError) return;
    if (!msg) {
      dom.periodsFormError.hidden = true;
      dom.periodsFormError.textContent = '';
      return;
    }
    dom.periodsFormError.textContent = msg;
    dom.periodsFormError.hidden = false;
  }

  function shiftTimeMinutes(hhmm, deltaMin) {
    var parts = String(hhmm || '08:00').split(':');
    var total = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10) + deltaMin;
    var clamped = Math.max(0, Math.min(23 * 60 + 59, total));
    var h = Math.floor(clamped / 60);
    var m = clamped % 60;
    return (h < 10 ? '0' + h : String(h)) + ':' + (m < 10 ? '0' + m : String(m));
  }

  function renderPeriodsEditor(highlightPeriodNum) {
    if (!dom.periodsEditorList) return;
    dom.periodsEditorList.textContent = '';
    showPeriodsError('');

    var groups = [
      { label: '上午', from: 1, to: 4 },
      { label: '下午', from: 5, to: 8 },
      { label: '晚上', from: 9, to: draftPeriods.length }
    ];

    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      if (grp.from > draftPeriods.length) continue;
      var heading = document.createElement('div');
      heading.className = 'periods-group-title';
      heading.textContent = grp.label + '（第 ' + grp.from + '–' + Math.min(grp.to, draftPeriods.length) + ' 节）';
      dom.periodsEditorList.appendChild(heading);

      for (var i = grp.from - 1; i < Math.min(grp.to, draftPeriods.length); i++) {
        (function (idx) {
          var p = draftPeriods[idx];
          var row = document.createElement('div');
          row.className = 'period-edit-row' + (highlightPeriodNum === p.n ? ' is-highlighted' : '');

          var label = document.createElement('span');
          label.className = 'period-edit-label';
          label.textContent = '第 ' + p.n + ' 节';

          var startBtn = document.createElement('button');
          startBtn.type = 'button';
          startBtn.className = 'picker-trigger-btn picker-trigger-sm period-time-btn';
          startBtn.setAttribute('aria-label', '第 ' + p.n + ' 节上课时间');
          var startTxt = document.createElement('span');
          startTxt.className = 'picker-trigger-text';
          startTxt.textContent = p.start;
          startBtn.appendChild(startTxt);

          var sep = document.createElement('span');
          sep.className = 'period-edit-sep';
          sep.textContent = '–';

          var endBtn = document.createElement('button');
          endBtn.type = 'button';
          endBtn.className = 'picker-trigger-btn picker-trigger-sm period-time-btn';
          endBtn.setAttribute('aria-label', '第 ' + p.n + ' 节下课时间');
          var endTxt = document.createElement('span');
          endTxt.className = 'picker-trigger-text';
          endTxt.textContent = p.end;
          endBtn.appendChild(endTxt);

          startBtn.addEventListener('click', function () {
            if (!TT.pickers) return;
            var oldStart = draftPeriods[idx].start;
            var oldEnd = draftPeriods[idx].end;
            TT.pickers.openTimePicker({
              title: '⏰ 第 ' + p.n + ' 节上课时间',
              value: oldStart,
              onSelect: function (val) {
                var oldParts = oldStart.split(':');
                var oldEndParts = oldEnd.split(':');
                var dur = Math.max(15, (parseInt(oldEndParts[0], 10) * 60 + parseInt(oldEndParts[1], 10)) - (parseInt(oldParts[0], 10) * 60 + parseInt(oldParts[1], 10)));
                draftPeriods[idx].start = val;
                startTxt.textContent = val;
                // 若修改上课时间导致下课时间早于或等于上课时间，自动保持原单节时长顺延下课时间
                if (draftPeriods[idx].end <= val) {
                  draftPeriods[idx].end = shiftTimeMinutes(val, dur);
                  endTxt.textContent = draftPeriods[idx].end;
                }
                showPeriodsError('');
              }
            });
          });

          endBtn.addEventListener('click', function () {
            if (!TT.pickers) return;
            TT.pickers.openTimePicker({
              title: '⏰ 第 ' + p.n + ' 节下课时间',
              value: draftPeriods[idx].end,
              onSelect: function (val) {
                draftPeriods[idx].end = val;
                endTxt.textContent = val;
                showPeriodsError('');
              }
            });
          });

          row.appendChild(label);
          row.appendChild(startBtn);
          row.appendChild(sep);
          row.appendChild(endBtn);
          dom.periodsEditorList.appendChild(row);
        })(i);
      }
    }
  }

  function openPeriodsModal(highlightPeriodNum) {
    closeMoreMenu();
    rememberModalTrigger();
    draftPeriods = TT.store.getPeriods();
    renderPeriodsEditor(typeof highlightPeriodNum === 'number' ? highlightPeriodNum : 0);
    dom.periodsModal.hidden = false;
    pushOpenModal(dom.periodsModal);
    if (typeof highlightPeriodNum === 'number' && highlightPeriodNum >= 5 && dom.periodsEditorList) {
      var hl = dom.periodsEditorList.querySelector('.period-edit-row.is-highlighted');
      if (hl && typeof hl.scrollIntoView === 'function') {
        hl.scrollIntoView({ block: 'center' });
      }
    }
  }

  function closePeriodsModal() {
    if (dom.periodsModal) dom.periodsModal.hidden = true;
    popOpenModal(dom.periodsModal);
    restoreFocusIfNoModal();
  }

  // ==================== 到课打卡与补卡 ====================
  function handleCheckin(course, isMakeup) {
    if (isVisiting() || !course || !TT.growth) return;
    var now = getEffectiveNow();
    var res = TT.growth.performCheckin(course.id, now, Boolean(isMakeup));
    if (!res.ok) {
      if (res.reason === 'duplicate') {
        showToast('今天这节「' + course.name + '」已经打过卡啦');
      } else if (res.reason === 'too_early') {
        showToast('还没到本节课的打卡时间（课前 10 分钟开放打卡）');
      } else if (res.reason === 'not_scheduled') {
        showToast('当前日期没有「' + course.name + '」的排课哦');
      }
      return;
    }

    updateBadgeMenuLabel();

    if (secondaryToastTimer) {
      window.clearTimeout(secondaryToastTimer);
      secondaryToastTimer = null;
    }

    if (res.leveledUp) {
      levelUpFx = {
        courseName: res.courseName,
        startTs: window.performance ? window.performance.now() : Date.now(),
        duration: 2400
      };
      if (TT.native) TT.native.haptic('success');
      showToast('🎉 ' + res.courseName + '升到 Lv' + res.newLevel + ' 了！', true);
    } else if (res.clearedWeeds) {
      if (TT.native) TT.native.haptic('success');
      showToast('🌱 杂草清除了！「' + res.courseName + '」+' + res.pointsAdded + ' 成长值', true);
    } else {
      if (TT.native) TT.native.haptic('medium');
      var prefix = res.isMakeup ? '已补卡' : '打卡成功';
      showToast(prefix + '！「' + res.courseName + '」+' + res.pointsAdded + ' 成长值');
    }

    celebrateBadgeDiff(
      { newlyUnlocked: res.newlyUnlockedBadges, upgraded: res.upgradedBadges },
      res.leveledUp ? 2500 : 1400
    );

    if (currentView === 'town') {
      refreshTimeStatus({ snap: false });
    } else {
      renderApp({ snapWalker: false });
    }
  }

  // ==================== 图书馆正数计时自习（专注中才可休息） ====================
  function refreshStudyUI() {
    if (isVisiting() || !TT.campus) return;
    var now = getEffectiveNow();
    var res = TT.campus.tickStudy(now);
    var prevStudying = isStudyActive;
    isStudyActive = Boolean(res.active && res.mode === 'focus');

    if (activeStudyBanner && activeStudyBannerText) {
      if (res.active) {
        if (res.mode === 'focus') {
          activeStudyBannerText.textContent = '📚 图书馆专注中 · 已专注 ' + res.focusText;
        } else {
          activeStudyBannerText.textContent = '☕ 专注休息中 · 已休息 ' + res.breakText + '（已专注 ' + res.focusText + '）';
        }
        activeStudyBanner.hidden = false;
      } else {
        activeStudyBanner.hidden = true;
      }
    }

    if (dom.libraryModal && !dom.libraryModal.hidden) {
      renderLibraryModalBody(res);
    }

    if (prevStudying !== isStudyActive) {
      refreshTimeStatus({ snap: false });
    }
  }

  function renderLibraryModalBody(studyRes) {
    var state = TT.store.getStateSnapshot();
    var stats = TT.campus.getStudyStats(state, getEffectiveNow());
    updateCoinDisplays();
    dom.libraryStatsText.textContent =
      '今日已专注 ' + stats.todayMinutes + ' 分钟 · 累计完成 ' + stats.sessionCount + ' 次自习（共 ' + stats.totalMinutes + ' 分钟）';

    var info = studyRes || TT.campus.tickStudy(getEffectiveNow());
    if (info.active) {
      dom.libraryIdlePane.hidden = true;
      dom.libraryActivePane.hidden = false;
      var isBreak = info.mode === 'break';
      dom.libraryActivePane.classList.toggle('is-breaking', isBreak);
      if (isBreak) {
        dom.studyModeLabel.textContent = '☕ 休息中（正计时 · 专注计时已暂停）';
        dom.studyCountdown.textContent = info.breakText;
        dom.studySubMetrics.textContent = info.atCoinCap
          ? '已累计专注 ' + info.focusText + ' · 金币已达上限 (99999)'
          : '已累计专注 ' + info.focusText + ' · 预计可得 ' + info.estimatedCoins + ' 金币';
        dom.btnToggleBreak.textContent = '📚 继续专注';
      } else {
        dom.studyModeLabel.textContent = '📚 专注进行中（正计时）';
        dom.studyCountdown.textContent = info.focusText;
        dom.studySubMetrics.textContent = info.atCoinCap
          ? '已休息 ' + info.breakText + ' · 金币已达上限 (99999)'
          : '已休息 ' + info.breakText + ' · 预计可得 ' + info.estimatedCoins + ' 金币';
        dom.btnToggleBreak.textContent = '☕ 休息一下';
      }
    } else {
      dom.libraryIdlePane.hidden = false;
      dom.libraryActivePane.hidden = true;
      dom.libraryActivePane.classList.remove('is-breaking');
    }
  }

  function openLibraryModal() {
    rememberModalTrigger();
    renderLibraryModalBody();
    dom.libraryModal.hidden = false;
    pushOpenModal(dom.libraryModal);
    if (!dom.libraryIdlePane.hidden) {
      dom.btnStartFocus.focus();
    } else {
      dom.btnToggleBreak.focus();
    }
  }

  function closeLibraryModal() {
    if (dom.libraryModal) dom.libraryModal.hidden = true;
    popOpenModal(dom.libraryModal);
    restoreFocusIfNoModal();
  }

  // ==================== 操场校园跑记录 ====================
  function renderPlaygroundModalBody() {
    if (!TT.campus) return;
    var state = TT.store.getStateSnapshot();
    var stats = TT.campus.getSemesterRunStats(state);
    dom.runSemesterRange.textContent = '本学期统计周期：' + stats.rangeLabel;
    dom.runSemesterCount.textContent = String(stats.count);
    dom.runSemesterKm.textContent = stats.totalKm.toFixed(2);
    dom.runFormError.hidden = true;
    dom.runFormError.textContent = '';

    dom.runHistoryList.textContent = '';
    if (stats.runs.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'run-history-empty';
      empty.textContent = '本学期还没有校园跑记录，今天跑完记得来打卡哦！';
      dom.runHistoryList.appendChild(empty);
      return;
    }

    var showLimit = Math.min(stats.runs.length, 20);
    for (var i = 0; i < showLimit; i++) {
      (function (rec) {
        var row = document.createElement('div');
        row.className = 'run-history-row';

        var left = document.createElement('div');
        left.className = 'run-history-meta';

        var kmEl = document.createElement('span');
        kmEl.className = 'run-history-km';
        kmEl.textContent = rec.km.toFixed(2) + ' km';

        var dateEl = document.createElement('span');
        dateEl.className = 'run-history-date';
        dateEl.textContent = rec.date;

        left.appendChild(kmEl);
        left.appendChild(dateEl);

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-slot-action is-del btn-run-del';
        delBtn.textContent = '删除';
        delBtn.setAttribute('aria-label', '删除 ' + rec.date + ' 的跑步记录');
        delBtn.addEventListener('click', function () {
          TT.store.removeCampusRun(rec.id);
          renderPlaygroundModalBody();
          showToast('已删除该条校园跑记录');
        });

        row.appendChild(left);
        row.appendChild(delBtn);
        dom.runHistoryList.appendChild(row);
      })(stats.runs[i]);
    }
  }

  function openPlaygroundModal() {
    rememberModalTrigger();
    dom.runKmInput.value = '';
    renderPlaygroundModalBody();
    dom.playgroundModal.hidden = false;
    pushOpenModal(dom.playgroundModal);
    dom.runKmInput.focus();
  }

  function closePlaygroundModal() {
    if (dom.playgroundModal) dom.playgroundModal.hidden = true;
    popOpenModal(dom.playgroundModal);
    restoreFocusIfNoModal();
  }

  // ==================== 装饰商店、放置、移动与回收 ====================
  function renderDecoIconInto(container, type, fallbackEmoji) {
    if (!container) return;
    container.textContent = '';
    if (TT.town && typeof TT.town.drawDecorationPreview === 'function') {
      var cvs = document.createElement('canvas');
      cvs.className = 'deco-preview-canvas';
      cvs.setAttribute('aria-hidden', 'true');
      TT.town.drawDecorationPreview(cvs, type);
      container.appendChild(cvs);
    } else {
      container.textContent = fallbackEmoji || '✨';
    }
  }

  function updatePlacingBanner() {
    if (!activePlacingBanner || !activePlacingBannerText) return;
    if (!placingMode || isVisiting()) {
      activePlacingBanner.hidden = true;
      return;
    }
    var item = TT.campus.getCatalogItem(placingMode.type);
    var nameText = item ? item.name : '装饰';
    renderDecoIconInto(activePlacingBannerIcon, placingMode.type, item ? item.icon : '✨');
    if (placingMode.kind === 'move') {
      activePlacingBannerText.textContent = '移动「' + nameText + '」：点击小镇草地空位完成移动';
    } else {
      activePlacingBannerText.textContent = '放置「' + nameText + '」（' + (item ? item.price : 0) + ' 金币）：点击小镇草地空位即可安放';
    }
    activePlacingBanner.hidden = false;
  }

  function cancelPlacingMode() {
    placingMode = null;
    updatePlacingBanner();
    if (activeTownCanvas) {
      activeTownCanvas.style.cursor = 'default';
      drawTownFrame();
    }
  }

  function startPlacingMode(modeObj) {
    placingMode = modeObj;
    if (currentView !== 'town') {
      setView('town');
    } else {
      updatePlacingBanner();
      drawTownFrame();
    }
  }

  function renderShopGrid() {
    var coins = TT.store.getCoins();
    var catalog = TT.campus.getCatalog();
    updateCoinDisplays();
    dom.shopGrid.textContent = '';

    for (var i = 0; i < catalog.length; i++) {
      (function (item) {
        var canAfford = coins >= item.price;
        var card = document.createElement('div');
        card.className = 'shop-card' + (canAfford ? '' : ' is-unaffordable');

        var top = document.createElement('div');
        top.className = 'shop-card-top';

        var icon = document.createElement('span');
        icon.className = 'shop-card-icon';
        icon.setAttribute('aria-hidden', 'true');
        renderDecoIconInto(icon, item.type, item.icon);

        var meta = document.createElement('div');
        meta.className = 'shop-card-meta';

        var nameEl = document.createElement('div');
        nameEl.className = 'shop-card-name';
        nameEl.textContent = item.name;

        var priceEl = document.createElement('div');
        priceEl.className = 'shop-card-price';
        priceEl.textContent = '💰 ' + item.price + ' 金币';

        meta.appendChild(nameEl);
        meta.appendChild(priceEl);
        top.appendChild(icon);
        top.appendChild(meta);

        var desc = document.createElement('p');
        desc.className = 'shop-card-desc';
        desc.textContent = item.desc;

        var buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = canAfford ? 'btn btn-primary btn-shop-buy' : 'btn btn-secondary btn-shop-buy';
        buyBtn.textContent = canAfford ? '购买并放置' : '金币不足';
        buyBtn.disabled = !canAfford;
        buyBtn.addEventListener('click', function () {
          closeShopModal();
          startPlacingMode({ kind: 'buy', type: item.type, preview: null });
          showToast('点击小镇空地放置「' + item.name + '」');
        });

        card.appendChild(top);
        card.appendChild(desc);
        card.appendChild(buyBtn);
        dom.shopGrid.appendChild(card);
      })(catalog[i]);
    }
  }

  function openShopModal() {
    closeMoreMenu();
    if (isVisiting()) {
      showToast('串门模式下为只读参观，回到自己的小镇即可装扮');
      return;
    }
    rememberModalTrigger();
    cancelPlacingMode();
    renderShopGrid();
    dom.shopModal.hidden = false;
    pushOpenModal(dom.shopModal);
    dom.shopCloseBtn.focus();
  }

  function closeShopModal() {
    if (dom.shopModal) dom.shopModal.hidden = true;
    popOpenModal(dom.shopModal);
    restoreFocusIfNoModal();
  }

  function openDecoModal(deco) {
    if (!deco || !TT.campus) return;
    rememberModalTrigger();
    activeDeco = deco;
    var item = TT.campus.getCatalogItem(deco.type);
    renderDecoIconInto(dom.decoDetailIcon, deco.type, item ? item.icon : '✨');
    dom.decoDetailName.textContent = item ? item.name : deco.type;
    dom.decoDetailPrice.textContent = item
      ? '原价 ' + item.price + ' 金币 · 回收将全额退还 ' + item.price + ' 金币'
      : '可移动位置或回收';
    dom.btnRecycleDeco.textContent = item ? '回收 (+' + item.price + '💰)' : '回收';
    dom.decoModal.hidden = false;
    pushOpenModal(dom.decoModal);
    dom.btnMoveDeco.focus();
  }

  function closeDecoModal() {
    if (dom.decoModal) dom.decoModal.hidden = true;
    popOpenModal(dom.decoModal);
    activeDeco = null;
    restoreFocusIfNoModal();
  }

  // ==================== 食堂「今天吃什么」转盘 ====================
  function renderCanteenChips() {
    var list = TT.store.getCanteenOptions();
    dom.canteenChipList.textContent = '';

    for (var i = 0; i < list.length; i++) {
      (function (foodName) {
        var chip = document.createElement('span');
        chip.className = 'canteen-chip';

        var label = document.createElement('span');
        label.textContent = foodName;

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'canteen-chip-del';
        delBtn.setAttribute('aria-label', '删除' + foodName);
        delBtn.textContent = '×';
        delBtn.addEventListener('click', function () {
          if (wheelSpinning) {
            showToast('转盘正在旋转中，请稍候再编辑菜单');
            return;
          }
          var current = TT.store.getCanteenOptions();
          if (current.length <= 2) {
            showToast('转盘至少需要保留 2 个菜品哦');
            return;
          }
          var next = current.filter(function (x) { return x !== foodName; });
          TT.store.setCanteenOptions(next);
          renderCanteenChips();
          TT.campus.drawCanteenWheel(dom.canteenWheelCanvas, next, wheelAngle);
        });

        chip.appendChild(label);
        chip.appendChild(delBtn);
        dom.canteenChipList.appendChild(chip);
      })(list[i]);
    }
  }

  function openCanteenModal() {
    rememberModalTrigger();
    var options = TT.store.getCanteenOptions();
    renderCanteenChips();
    dom.canteenResult.textContent = '转动转盘，解决今日选择困难症！';
    dom.canteenModal.hidden = false;
    pushOpenModal(dom.canteenModal);
    TT.campus.drawCanteenWheel(dom.canteenWheelCanvas, options, wheelAngle);
    dom.btnSpinWheel.focus();
  }

  function closeCanteenModal() {
    if (wheelRafId !== null) {
      window.cancelAnimationFrame(wheelRafId);
      wheelRafId = null;
    }
    wheelSpinning = false;
    if (dom.btnSpinWheel) dom.btnSpinWheel.disabled = false;
    if (dom.canteenModal) dom.canteenModal.hidden = true;
    popOpenModal(dom.canteenModal);
    restoreFocusIfNoModal();
  }

  function spinCanteenWheel() {
    if (wheelSpinning) return;
    var options = TT.store.getCanteenOptions();
    if (options.length < 2) return;

    // 减弱动态效果模式下直接随机停到结果，不做旋转动画
    if (prefersReducedMotion) {
      var prevBadgesQuick = snapshotBadges();
      wheelAngle = Math.random() * Math.PI * 2;
      TT.campus.drawCanteenWheel(dom.canteenWheelCanvas, options, wheelAngle);
      var quickIdx = TT.campus.pickWheelIndex(options, wheelAngle);
      var quickWinner = options[quickIdx] || options[0];
      if (TT.store && typeof TT.store.recordCanteenSpin === 'function') TT.store.recordCanteenSpin();
      dom.canteenResult.textContent = '🍽️ 今天就吃：' + quickWinner + '！';
      checkAndCelebrateBadges(prevBadgesQuick, 600);
      return;
    }

    wheelSpinning = true;
    dom.btnSpinWheel.disabled = true;
    dom.canteenResult.textContent = '正在挑选今日美味…';
    if (TT.native) TT.native.haptic('light');

    var startAngle = wheelAngle;
    var extraTurns = (5 + Math.random() * 3) * Math.PI * 2;
    var targetAngle = startAngle + extraTurns;
    var duration = 2200;
    var startTs = window.performance ? window.performance.now() : Date.now();

    function stepWheel(ts) {
      var elapsed = ts - startTs;
      var t = Math.min(1, elapsed / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      wheelAngle = startAngle + (targetAngle - startAngle) * eased;
      TT.campus.drawCanteenWheel(dom.canteenWheelCanvas, options, wheelAngle);

      if (t < 1) {
        wheelRafId = window.requestAnimationFrame(stepWheel);
      } else {
        wheelRafId = null;
        wheelSpinning = false;
        dom.btnSpinWheel.disabled = false;
        var prevBadges = snapshotBadges();
        if (TT.store && typeof TT.store.recordCanteenSpin === 'function') TT.store.recordCanteenSpin();
        var idx = TT.campus.pickWheelIndex(options, wheelAngle);
        var winner = options[idx] || options[0];
        if (TT.native) TT.native.haptic('success');
        dom.canteenResult.textContent = '🍽️ 今天就吃：' + winner + '！';
        checkAndCelebrateBadges(prevBadges, 700);
      }
    }

    wheelRafId = window.requestAnimationFrame(stepWheel);
  }

  // ==================== 多周期小镇小结（昨日 / 本周 / 本月 / 本学期）与徽章墙 ====================
  function renderSummaryPeriod(periodType) {
    if (!TT.campus) return;
    activeSummaryPeriod = periodType || 'yesterday';
    var idx = activeSummaryPeriod === 'week' ? 1 : (activeSummaryPeriod === 'month' ? 2 : (activeSummaryPeriod === 'semester' ? 3 : 0));
    if (dom.summaryPeriodTabs) {
      dom.summaryPeriodTabs.setAttribute('data-active-index', String(idx));
    }
    for (var i = 0; i < dom.summaryPeriodBtns.length; i++) {
      var btn = dom.summaryPeriodBtns[i];
      var active = btn.getAttribute('data-summary-period') === activeSummaryPeriod;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    var state = TT.store.getStateSnapshot();
    var now = getEffectiveNow();
    var sum = TT.campus.getPeriodSummary(state, activeSummaryPeriod, now);
    dom.summaryDateNote.textContent = sum.title + '（' + sum.dateLabel + '）课表小镇数据：';
    dom.summaryAttendNum.textContent = String(sum.attendedCount);
    dom.summaryStudyNum.textContent = String(sum.studyMinutes);
    dom.summaryCoinsNum.textContent = String(sum.coinsEarned);
    dom.summaryCoinCapNote.hidden = !sum.coinsCapped;

    var runNote = sum.runCount > 0 ? '，校园跑 ' + sum.runCount + ' 次（共 ' + sum.runKm.toFixed(2) + ' km）' : '';
    if (sum.attendedCount > 0 || sum.studyMinutes > 0 || sum.runCount > 0) {
      dom.summaryEncourage.textContent = sum.title + '很充实呢' + runNote + '，继续慢慢点亮属于你的小镇吧！';
    } else {
      dom.summaryEncourage.textContent = sum.title + '暂无打卡或自习记录，去上节课、图书馆专注或操场跑两圈试试？';
    }
  }

  function openSummaryModal(defaultPeriod) {
    closeMoreMenu();
    if (isVisiting()) {
      showToast('串门模式下请先「回到我的小镇」再查看自己的小镇小结');
      return;
    }
    if (!TT.campus) return;
    rememberModalTrigger();
    renderSummaryPeriod(defaultPeriod || 'yesterday');
    dom.summaryModal.hidden = false;
    pushOpenModal(dom.summaryModal);
    dom.summaryCloseBtn.focus();
  }

  function closeSummaryModal() {
    if (TT.campus) {
      TT.campus.markDailySummarySeen(getEffectiveNow());
    }
    if (dom.summaryModal) dom.summaryModal.hidden = true;
    popOpenModal(dom.summaryModal);
    restoreFocusIfNoModal();
  }

  function renderBadgeWall() {
    if (!TT.growth || !dom.badgeGrid) return;
    var badges = TT.growth.getBadges(TT.store.getStateSnapshot(), getEffectiveNow());
    var unlockedCount = 0;
    var totalStars = 0;
    var maxStars = badges.length * 4;
    for (var k = 0; k < badges.length; k++) {
      if (badges[k].unlocked) unlockedCount += 1;
      totalStars += badges[k].level || 0;
    }
    dom.badgeSummaryPill.textContent = unlockedCount + ' / ' + badges.length;
    if (dom.badgeStarsPill) {
      dom.badgeStarsPill.textContent = '★ ' + totalStars + ' / ' + maxStars;
    }

    if (dom.badgeFilterBtns) {
      for (var f = 0; f < dom.badgeFilterBtns.length; f++) {
        var fBtn = dom.badgeFilterBtns[f];
        var fType = fBtn.getAttribute('data-badge-filter');
        fBtn.classList.toggle('is-active', fType === activeBadgeFilter);
        if (fType === 'all') fBtn.textContent = '全部 (' + badges.length + ')';
        else if (fType === 'unlocked') fBtn.textContent = '已解锁 (' + unlockedCount + ')';
        else if (fType === 'locked') fBtn.textContent = '未解锁 (' + (badges.length - unlockedCount) + ')';
      }
    }

    var filtered = badges.filter(function (b) {
      if (activeBadgeFilter === 'unlocked') return b.unlocked;
      if (activeBadgeFilter === 'locked') return !b.unlocked;
      return true;
    });

    // 已解锁按等级从高到低排在前面，未解锁按进度从高到低排
    filtered.sort(function (a, b) {
      if (a.level !== b.level) return b.level - a.level;
      return b.progressPct - a.progressPct;
    });

    dom.badgeGrid.textContent = '';

    if (filtered.length === 0) {
      var emptyNote = document.createElement('div');
      emptyNote.className = 'badge-empty-note';
      emptyNote.textContent = activeBadgeFilter === 'unlocked'
        ? '还没有已解锁的勋章，完成第一次打卡、自习或校园跑即可点亮！'
        : '太厉害了，全部 15 枚勋章都已解锁！继续冲击璀璨 MAX 吧 ✨';
      dom.badgeGrid.appendChild(emptyNote);
      return;
    }

    for (var i = 0; i < filtered.length; i++) {
      var b = filtered[i];
      var card = document.createElement('div');
      card.className = 'badge-card tier-' + b.tierKey + (b.unlocked ? ' is-unlocked' : ' is-locked');

      var iconWrap = document.createElement('div');
      iconWrap.className = 'badge-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.textContent = b.icon;

      var info = document.createElement('div');
      info.className = 'badge-info';

      var head = document.createElement('div');
      head.className = 'badge-head';

      var nameEl = document.createElement('span');
      nameEl.className = 'badge-name';
      nameEl.textContent = b.name;

      var statePill = document.createElement('span');
      statePill.className = 'badge-state-pill tier-' + b.tierKey;
      statePill.textContent = b.tierLabel;

      head.appendChild(nameEl);
      head.appendChild(statePill);

      // 4 阶星级条（★☆☆☆）
      var starsRow = document.createElement('div');
      starsRow.className = 'badge-stars-row';
      var starsStr = '';
      for (var st = 1; st <= b.maxLevel; st++) {
        starsStr += st <= b.level ? '★' : '☆';
      }
      var starSpan = document.createElement('span');
      starSpan.className = 'badge-stars-glyph';
      starSpan.textContent = starsStr;

      var catSpan = document.createElement('span');
      catSpan.className = 'badge-cat-tag';
      catSpan.textContent = b.category;

      starsRow.appendChild(starSpan);
      starsRow.appendChild(catSpan);

      var descEl = document.createElement('div');
      descEl.className = 'badge-desc';
      descEl.textContent = b.desc;

      // 升级进度条
      var progTrack = document.createElement('div');
      progTrack.className = 'badge-prog-track';
      var progFill = document.createElement('div');
      progFill.className = 'badge-prog-fill tier-' + b.tierKey;
      progFill.style.width = b.progressPct + '%';
      progTrack.appendChild(progFill);

      var progEl = document.createElement('div');
      progEl.className = 'badge-progress';
      progEl.textContent = b.progressText;

      var guideEl = document.createElement('div');
      guideEl.className = 'badge-tier-guide';
      guideEl.textContent = '四阶目标：' + b.tierGuide;

      info.appendChild(head);
      info.appendChild(starsRow);
      info.appendChild(descEl);
      info.appendChild(progTrack);
      info.appendChild(progEl);
      info.appendChild(guideEl);

      card.appendChild(iconWrap);
      card.appendChild(info);
      dom.badgeGrid.appendChild(card);
    }
  }

  function openBadgeModal() {
    closeMoreMenu();
    if (!TT.growth) return;
    rememberModalTrigger();
    activeBadgeFilter = 'all';
    renderBadgeWall();
    dom.badgeModal.hidden = false;
    pushOpenModal(dom.badgeModal);
  }

  function closeBadgeModal() {
    if (dom.badgeModal) dom.badgeModal.hidden = true;
    popOpenModal(dom.badgeModal);
    restoreFocusIfNoModal();
  }

  // ==================== 建筑信息卡（只读展示课程详情与成长进度） ====================
  function openBuildingModal(building) {
    if (!building) return;
    rememberModalTrigger();
    activeBuilding = building;

    var state = getDisplayedState();
    var now = getEffectiveNow();
    var growthInfo;
    if (TT.growth) {
      growthInfo = TT.growth.getBuildingGrowth(building.name, state, now);
    } else {
      growthInfo = {
        points: 0,
        attendCount: 0,
        makeupCount: 0,
        levelInfo: { level: 1, label: 'Lv1', points: 0, nextPoints: 30, progressPct: 0, isMax: false },
        hasWeeds: false,
        gentleNote: ''
      };
    }
    var lvInfo = growthInfo.levelInfo;

    dom.buildingTitle.textContent = building.name;
    dom.buildingColorDot.style.backgroundColor = building.color;
    dom.buildingLevelBadge.textContent = lvInfo.label;
    dom.buildingSizeBadge.textContent = building.sizeLabel;
    dom.buildingPeriodsBadge.textContent = '每周共 ' + building.totalPeriods + ' 节';

    var creditsVal = '';
    var teachers = [];
    for (var m = 0; m < building.courses.length; m++) {
      var slotMeta = building.courses[m];
      if (!creditsVal && slotMeta.credits) creditsVal = slotMeta.credits;
      if (slotMeta.teacher && teachers.indexOf(slotMeta.teacher) === -1) {
        teachers.push(slotMeta.teacher);
      }
    }
    if (dom.buildingCreditsBadge) {
      if (creditsVal) {
        dom.buildingCreditsBadge.textContent = creditsVal + ' 学分';
        dom.buildingCreditsBadge.hidden = false;
      } else {
        dom.buildingCreditsBadge.hidden = true;
      }
    }
    if (dom.buildingTeacherBlock && dom.buildingTeacher) {
      if (teachers.length > 0) {
        dom.buildingTeacher.textContent = teachers.join(' / ');
        dom.buildingTeacherBlock.hidden = false;
      } else {
        dom.buildingTeacherBlock.hidden = true;
      }
    }

    if (lvInfo.isMax) {
      dom.buildingGrowthText.textContent = '成长值 ' + lvInfo.points + ' · 已满级 ✨';
    } else {
      dom.buildingGrowthText.textContent = '成长值 ' + lvInfo.points + ' / ' + lvInfo.nextPoints;
    }
    dom.buildingAttendText.textContent = growthInfo.makeupCount > 0
      ? '累计到课 ' + growthInfo.attendCount + ' 次（含补卡 ' + growthInfo.makeupCount + ' 次）'
      : '累计到课 ' + growthInfo.attendCount + ' 次';
    dom.buildingGrowthFill.style.width = lvInfo.progressPct + '%';

    if (growthInfo.hasWeeds && !visiting) {
      dom.buildingWeedNote.textContent = '🌱 门前长了些小杂草，下次打卡就能一键清除';
      dom.buildingWeedNote.hidden = false;
    } else {
      dom.buildingWeedNote.hidden = true;
      dom.buildingWeedNote.textContent = '';
    }

    dom.buildingLocation.textContent = building.locations.length > 0
      ? building.locations.join(' / ')
      : (visiting ? '主人隐藏了具体教室地点' : '未填写地点');

    var periods = state.periods;
    var dayLabels = TT.timetable.DAY_LABELS;
    dom.buildingScheduleList.textContent = '';

    for (var i = 0; i < building.courses.length; i++) {
      (function (slot) {
        var row = document.createElement('div');
        row.className = 'building-slot-row';

        var info = document.createElement('div');
        info.className = 'building-slot-info';

        var dayText = dayLabels[slot.day - 1] || ('周' + slot.day);
        var periodText = slot.startPeriod === slot.endPeriod
          ? '第 ' + slot.startPeriod + ' 节'
          : '第 ' + slot.startPeriod + '–' + slot.endPeriod + ' 节';
        var startP = periods[slot.startPeriod - 1];
        var endP = periods[slot.endPeriod - 1];
        var clockText = slot.customStart && slot.customEnd
          ? slot.customStart + '–' + slot.customEnd
          : (startP && endP ? startP.start + '–' + endP.end : '');
        var weekLabel = TT.store.formatWeeksLabel(slot);

        var mainLine = document.createElement('div');
        mainLine.className = 'building-slot-main';
        mainLine.textContent = dayText + ' ' + periodText + (clockText ? '（' + clockText + '）' : '');
        info.appendChild(mainLine);

        var subParts = [weekLabel];
        if (slot.location) subParts.push(slot.location);
        if (slot.teacher) subParts.push(slot.teacher);
        var locLine = document.createElement('div');
        locLine.className = 'building-slot-loc';
        locLine.textContent = subParts.join(' · ');
        info.appendChild(locLine);

        if (slot.notes) {
          var noteLine = document.createElement('div');
          noteLine.className = 'building-slot-note';
          noteLine.textContent = '备注：' + slot.notes;
          info.appendChild(noteLine);
        }

        row.appendChild(info);
        dom.buildingScheduleList.appendChild(row);
      })(building.courses[i]);
    }

    dom.buildingModal.hidden = false;
    pushOpenModal(dom.buildingModal);
    dom.buildingCloseBtn.focus();
  }

  function closeBuildingModal() {
    if (dom.buildingModal) dom.buildingModal.hidden = true;
    popOpenModal(dom.buildingModal);
    activeBuilding = null;
    restoreFocusIfNoModal();
  }

  function closeMoreMenu() {
    if (!dom.moreMenu) return;
    dom.moreMenu.hidden = true;
    dom.btnMoreMenu.setAttribute('aria-expanded', 'false');
  }

  function toggleMoreMenu() {
    var willOpen = dom.moreMenu.hidden;
    dom.moreMenu.hidden = !willOpen;
    dom.btnMoreMenu.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }

  function setView(view) {
    if (view === 'week' || view === 'today' || view === 'town') {
      currentView = view;
    } else {
      currentView = 'week';
    }
    if (currentView !== 'town') {
      placingMode = null;
    }
    if (TT.native) TT.native.haptic('selection');
    syncViewTabsUI(currentView);
    renderApp();
  }

  function openCourseModal(options) {
    if (TT.timetable && typeof TT.timetable.openForm === 'function') {
      rememberModalTrigger();
      TT.timetable.openForm(options || {});
      pushOpenModal(document.getElementById('course-modal'));
    }
  }

  function handleClearAll() {
    closeMoreMenu();
    var snap = TT.store.getStateSnapshot();
    var checkinDays = Object.keys(snap.checkins || {}).length;
    var hwCount = (snap.homeworks || []).length;
    var noteCount = (snap.courseNotes || []).length;
    var remarkCount = (snap.remarks || []).length;
    var hasAnyData =
      snap.courses.length > 0 ||
      checkinDays > 0 ||
      Object.keys(snap.makeupCheckins || {}).length > 0 ||
      hwCount > 0 ||
      noteCount > 0 ||
      remarkCount > 0 ||
      snap.decorations.length > 0 ||
      snap.coins > 0 ||
      snap.studySessions.length > 0 ||
      Boolean(snap.activeStudy) ||
      (snap.campusRuns && snap.campusRuns.length > 0) ||
      (snap.canteenSpins || 0) > 0;
    if (!hasAnyData) {
      showToast('当前小镇数据已经是空的');
      return;
    }

    var summaryParts = [];
    if (snap.courses.length > 0) summaryParts.push(snap.courses.length + ' 个课程时段');
    if (checkinDays > 0) summaryParts.push(checkinDays + ' 天打卡');
    if (hwCount > 0) summaryParts.push(hwCount + ' 条作业');
    if (noteCount > 0) summaryParts.push(noteCount + ' 条记要');
    if (remarkCount > 0) summaryParts.push(remarkCount + ' 条备注');
    if (snap.studySessions.length > 0) summaryParts.push(snap.studySessions.length + ' 次自习');
    if (snap.campusRuns && snap.campusRuns.length > 0) summaryParts.push(snap.campusRuns.length + ' 次校园跑');
    if (snap.coins > 0) summaryParts.push(snap.coins + ' 金币');
    if (snap.decorations.length > 0) summaryParts.push(snap.decorations.length + ' 件装饰');
    var detailLine = summaryParts.length > 0 ? '当前包含：' + summaryParts.join('、') + '。' : '';

    if (TT.native) TT.native.haptic('warning');
    openConfirm({
      title: '⚠️ 确定要清空数据吗？',
      message: detailLine + '清空将移除全部课程、打卡、作业、记要、备注、自习、校园跑、金币、装饰与勋章进度（仅保留昵称、学期与食堂菜单设置）。',
      cancelText: '再想想',
      confirmText: '继续清空',
      danger: true,
      onConfirm: function () {
        openConfirm({
          title: '🚨 最后确认：真的要清除？',
          message: '此操作不可撤销，所有课表、事项与成长记录将被永久清空。确认真的要清除吗？',
          cancelText: '取消',
          confirmText: '确认永久清空',
          danger: true,
          onConfirm: function () {
            TT.store.clearAll();
            cancelPlacingMode();
            viewingWeek = null;
            refreshStudyUI();
            updateBadgeMenuLabel();
            updateHeaderItemsBadge();
            updateCoinDisplays();
            if (TT.native && typeof TT.native.cancelItemReminders === 'function') {
              TT.native.cancelItemReminders();
            }
            syncNativeRemindersQuietly();
            renderApp({ snapWalker: true });
            if (TT.native) TT.native.haptic('warning');
            showToast('课表小镇数据已清空');
          }
        });
      }
    });
  }

  // ==================== 事项管理（作业 / 记要 / 备注）、记一笔与编辑器 ====================
  function pad2Num(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatYmdLocal(d) {
    return d.getFullYear() + '-' + pad2Num(d.getMonth() + 1) + '-' + pad2Num(d.getDate());
  }

  function formatHmLocal(d) {
    return pad2Num(d.getHours()) + ':' + pad2Num(d.getMinutes());
  }

  function formatFullDateTime(ms) {
    var d = new Date(ms);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + formatHmLocal(d);
  }

  function combineLocalDateTimeMs(dateStr, timeStr) {
    if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return 0;
    var dm = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    var tm = timeStr.trim().match(/^(\d{1,2}):(\d{1,2})$/);
    if (!dm || !tm) return 0;
    var dt = new Date(
      parseInt(dm[1], 10),
      parseInt(dm[2], 10) - 1,
      parseInt(dm[3], 10),
      parseInt(tm[1], 10),
      parseInt(tm[2], 10),
      0,
      0
    );
    return isNaN(dt.getTime()) ? 0 : dt.getTime();
  }

  function getItemSortOptions(tabName) {
    if (tabName === 'homework') {
      return [
        { key: 'due', label: '截止时间', defaultDir: 'asc' },
        { key: 'course', label: '按课程', defaultDir: 'asc' },
        { key: 'stars', label: '重要星数', defaultDir: 'desc' },
        { key: 'created', label: '创建时间', defaultDir: 'desc' }
      ];
    }
    if (tabName === 'note') {
      return [
        { key: 'remind', label: '提醒时间', defaultDir: 'asc' },
        { key: 'course', label: '按课程', defaultDir: 'asc' },
        { key: 'stars', label: '重要星数', defaultDir: 'desc' },
        { key: 'created', label: '创建时间', defaultDir: 'desc' }
      ];
    }
    return [
      { key: 'remind', label: '提醒时间', defaultDir: 'asc' },
      { key: 'created', label: '创建时间', defaultDir: 'desc' },
      { key: 'stars', label: '重要星数', defaultDir: 'desc' }
    ];
  }

  function createItemsStarStrip(stars) {
    if (TT.timetable && typeof TT.timetable.createStarStripEl === 'function') {
      return TT.timetable.createStarStripEl(stars);
    }
    var span = document.createElement('span');
    span.className = 'task-stars-strip';
    span.textContent = (stars || 0) + '★';
    return span;
  }

  function handleToggleHomeworkDone(hw) {
    if (!hw || !hw.id || !TT.store) return;
    var updated = TT.store.toggleHomeworkCompleted(hw.id);
    if (!updated) return;
    if (TT.native) TT.native.haptic(updated.completed ? 'success' : 'selection');
    updateHeaderItemsBadge();
    syncNativeItemReminders(false);
    renderApp({ snapWalker: false });
    if (dom.itemsModal && !dom.itemsModal.hidden) {
      renderItemsModal();
    }
    showToast(
      updated.completed
        ? '☑️ 作业已完成并自动隐藏（可在「事项 → 作业」底部查看）'
        : '↩️ 已恢复为未完成作业，重新常驻「今日」'
    );
  }

  function handleQuickTogglePin(kind, item) {
    if (!item || !item.id || !TT.store) return;
    var nextPin = !item.pinToToday;
    var updated = kind === 'note'
      ? TT.store.updateCourseNote(item.id, { pinToToday: nextPin })
      : TT.store.updateRemark(item.id, { pinToToday: nextPin });
    if (!updated) return;
    if (TT.native) TT.native.haptic('selection');
    renderApp({ snapWalker: false });
    if (dom.itemsModal && !dom.itemsModal.hidden) {
      renderItemsModal();
    }
    showToast(nextPin ? '📌 已放于「今日」页面展示' : '已从「今日」移出（仍保留在「事项」中）');
  }

  function buildCourseGroupHeader(courseName, courseColor, count) {
    var hdr = document.createElement('div');
    hdr.className = 'items-course-group-head';
    var left = document.createElement('span');
    left.className = 'items-course-group-name';
    var dot = document.createElement('span');
    dot.className = 'task-course-dot';
    dot.style.backgroundColor = courseName ? (courseColor || '#e76f51') : '#9d8a7e';
    left.appendChild(dot);
    var txt = document.createElement('span');
    txt.textContent = courseName || '未关联课程';
    left.appendChild(txt);
    var cnt = document.createElement('span');
    cnt.className = 'count-badge count-badge-inline';
    cnt.textContent = count + ' 项';
    hdr.appendChild(left);
    hdr.appendChild(cnt);
    return hdr;
  }

  function buildHomeworkItemCard(hw, nowMs) {
    var dueMeta = TT.timetable && typeof TT.timetable.formatHomeworkDueMeta === 'function'
      ? TT.timetable.formatHomeworkDueMeta(hw.dueAt, nowMs)
      : { status: 'normal', badgeText: '', dueText: '截止 ' + formatFullDateTime(hw.dueAt) };

    var card = document.createElement('div');
    card.className = 'today-task-card is-homework' +
      (hw.completed ? ' is-completed' : (dueMeta.status === 'overdue' ? ' is-overdue' : (dueMeta.status === 'urgent' ? ' is-urgent' : '')));

    var checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'hw-check-btn' + (hw.completed ? ' is-checked' : '');
    checkBtn.setAttribute('role', 'checkbox');
    checkBtn.setAttribute('aria-checked', hw.completed ? 'true' : 'false');
    checkBtn.setAttribute('aria-label', (hw.completed ? '恢复未完成：' : '标记完成：') + hw.content);

    var checkBox = document.createElement('span');
    checkBox.className = 'hw-check-box';
    checkBox.setAttribute('aria-hidden', 'true');
    if (hw.completed) checkBox.textContent = '✓';
    checkBtn.appendChild(checkBox);

    checkBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      handleToggleHomeworkDone(hw);
    });

    var body = document.createElement('div');
    body.className = 'today-task-body';

    var metaRow = document.createElement('div');
    metaRow.className = 'today-task-meta';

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

    metaRow.appendChild(createItemsStarStrip(hw.stars));

    var contentEl = document.createElement('div');
    contentEl.className = 'today-task-content';
    contentEl.textContent = hw.content;

    var footRow = document.createElement('div');
    footRow.className = 'today-task-foot';

    var dueTxt = document.createElement('span');
    dueTxt.className = 'task-time-text';
    dueTxt.textContent = dueMeta.dueText;
    footRow.appendChild(dueTxt);

    if (hw.completed) {
      var donePill = document.createElement('span');
      donePill.className = 'task-status-pill is-done';
      donePill.textContent = hw.completedAt ? ('已完成 · ' + formatFullDateTime(hw.completedAt)) : '已完成';
      footRow.appendChild(donePill);
    } else {
      var statusPill = document.createElement('span');
      statusPill.className = 'task-status-pill is-' + dueMeta.status;
      statusPill.textContent = dueMeta.badgeText;
      footRow.appendChild(statusPill);
    }

    body.appendChild(metaRow);
    body.appendChild(contentEl);
    body.appendChild(footRow);

    card.appendChild(checkBtn);
    card.appendChild(body);
    card.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      openItemEditorModal({ kind: 'homework', item: hw });
    });
    return card;
  }

  function buildNoteOrRemarkCard(kind, item, nowMs) {
    var isNote = kind === 'note';
    var card = document.createElement('div');
    card.className = 'today-task-card ' + (isNote ? 'is-note' : 'is-remark');

    var bar = document.createElement('span');
    bar.className = 'today-task-accent' + (isNote ? '' : ' is-remark-accent');
    if (isNote) bar.style.backgroundColor = item.courseColor || '#5fa8d3';

    var body = document.createElement('div');
    body.className = 'today-task-body';

    var metaRow = document.createElement('div');
    metaRow.className = 'today-task-meta';

    if (isNote && item.courseName) {
      var cPill = document.createElement('span');
      cPill.className = 'task-course-pill';
      var dot = document.createElement('span');
      dot.className = 'task-course-dot';
      dot.style.backgroundColor = item.courseColor || '#5fa8d3';
      cPill.appendChild(dot);
      var cTxt = document.createElement('span');
      cTxt.textContent = item.courseName;
      cPill.appendChild(cTxt);
      metaRow.appendChild(cPill);
    }

    metaRow.appendChild(createItemsStarStrip(item.stars));

    var pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'task-pin-toggle' + (item.pinToToday ? ' is-pinned' : '');
    pinBtn.textContent = item.pinToToday ? '📌 今日' : '仅事项';
    pinBtn.setAttribute('aria-label', item.pinToToday ? '取消放于今日' : '放于今日展示');
    pinBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      handleQuickTogglePin(kind, item);
    });
    metaRow.appendChild(pinBtn);

    var contentEl = document.createElement('div');
    contentEl.className = 'today-task-content';
    contentEl.textContent = item.content;

    var footRow = document.createElement('div');
    footRow.className = 'today-task-foot';

    if (item.remindEnabled && Array.isArray(item.reminders) && item.reminders.length > 0) {
      var primaryTs = TT.store.getPrimaryReminderTime(item, nowMs);
      var remPill = document.createElement('span');
      remPill.className = 'task-remind-pill' + (primaryTs <= nowMs ? ' is-past' : '');
      remPill.textContent = '🔔 ' + formatFullDateTime(primaryTs) + (item.reminders.length > 1 ? ' (共' + item.reminders.length + '次)' : '');
      footRow.appendChild(remPill);
    } else {
      var noRem = document.createElement('span');
      noRem.className = 'task-time-text';
      noRem.textContent = '无提醒 · 建于 ' + formatFullDateTime(item.createdAt);
      footRow.appendChild(noRem);
    }

    body.appendChild(metaRow);
    body.appendChild(contentEl);
    body.appendChild(footRow);

    card.appendChild(bar);
    card.appendChild(body);
    card.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      openItemEditorModal({ kind: kind, item: item });
    });
    return card;
  }

  function renderItemsModal() {
    if (!dom.itemsModal || !TT.store) return;
    var nowMs = getEffectiveNow().getTime();
    var activeTerm = TT.store.getActiveTerm ? TT.store.getActiveTerm() : null;
    var allHomeworks = TT.store.getHomeworks();
    var allNotes = TT.store.getCourseNotes();
    var allRemarks = TT.store.getRemarks();

    var activeHomeworks = [];
    var completedHomeworks = [];
    for (var i = 0; i < allHomeworks.length; i++) {
      if (allHomeworks[i].completed) completedHomeworks.push(allHomeworks[i]);
      else activeHomeworks.push(allHomeworks[i]);
    }

    var tabIndex = activeItemsTab === 'note' ? 1 : (activeItemsTab === 'remark' ? 2 : 0);
    if (dom.itemsTabs) {
      dom.itemsTabs.setAttribute('data-active-index', String(tabIndex));
    }
    if (dom.itemsTabBtns) {
      for (var t = 0; t < dom.itemsTabBtns.length; t++) {
        var btn = dom.itemsTabBtns[t];
        var key = btn.getAttribute('data-items-tab');
        var isAct = key === activeItemsTab;
        btn.classList.toggle('is-active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
        if (key === 'homework') btn.textContent = '作业 (' + activeHomeworks.length + ')';
        else if (key === 'note') btn.textContent = '记要 (' + allNotes.length + ')';
        else if (key === 'remark') btn.textContent = '备注 (' + allRemarks.length + ')';
      }
    }

    if (dom.itemsTermPill) {
      dom.itemsTermPill.textContent = activeItemsTab === 'remark'
        ? '跨学期全局'
        : ((activeTerm && activeTerm.label) || '当前学期');
    }

    if (dom.itemsScopeNote) {
      if (activeItemsTab === 'homework') {
        dom.itemsScopeNote.textContent = '当前学期作业 · 未完成项常驻「今日」，截止前 24h 及超时自动提醒';
      } else if (activeItemsTab === 'note') {
        dom.itemsScopeNote.textContent = '当前学期课程记要 · 支持多提醒时间，点击「📌 今日 / 仅事项」快速切换';
      } else {
        dom.itemsScopeNote.textContent = '与课程无关的重要通知 · 跨学期全局保存，无提醒项排在末尾按星数与时间排序';
      }
    }

    if (dom.btnItemsCreate) {
      dom.btnItemsCreate.textContent = activeItemsTab === 'homework'
        ? '+ 新建作业'
        : (activeItemsTab === 'note' ? '+ 新建记要' : '+ 新建备注');
    }

    // 渲染排序栏
    var curSort = itemsSortState[activeItemsTab] || { key: 'due', dir: 'asc' };
    var sortOpts = getItemSortOptions(activeItemsTab);
    if (dom.itemsSortBar) {
      dom.itemsSortBar.textContent = '';
      for (var s = 0; s < sortOpts.length; s++) {
        (function (opt) {
          var isSel = curSort.key === opt.key;
          var sBtn = document.createElement('button');
          sBtn.type = 'button';
          sBtn.className = 'items-sort-btn' + (isSel ? ' is-active' : '');
          var arrow = isSel ? (curSort.dir === 'asc' ? ' ↑' : ' ↓') : '';
          sBtn.textContent = opt.label + arrow;
          sBtn.addEventListener('click', function () {
            if (TT.native) TT.native.haptic('selection');
            if (curSort.key === opt.key) {
              curSort.dir = curSort.dir === 'asc' ? 'desc' : 'asc';
            } else {
              curSort.key = opt.key;
              curSort.dir = opt.defaultDir;
            }
            itemsSortState[activeItemsTab] = curSort;
            renderItemsModal();
          });
          dom.itemsSortBar.appendChild(sBtn);
        })(sortOpts[s]);
      }
    }

    // 渲染列表内容
    if (dom.itemsListWrap) {
      dom.itemsListWrap.textContent = '';
      var items = [];
      if (activeItemsTab === 'homework') {
        items = TT.store.sortHomeworks(activeHomeworks, curSort.key, curSort.dir);
      } else if (activeItemsTab === 'note') {
        items = TT.store.sortCourseNotes(allNotes, curSort.key, curSort.dir, nowMs);
      } else {
        items = TT.store.sortRemarks(allRemarks, curSort.key, curSort.dir, nowMs);
      }

      if (items.length === 0) {
        var emptyEl = document.createElement('div');
        emptyEl.className = 'items-empty-state';
        if (activeItemsTab === 'homework') {
          emptyEl.textContent = completedHomeworks.length > 0
            ? '🎉 当前学期的作业已全部完成！可在下方「已完成作业」中查看。'
            : '暂无待完成作业，可在「今日」课程旁点「记一笔」或点击左下角新建作业。';
        } else if (activeItemsTab === 'note') {
          emptyEl.textContent = '暂无课程记要，可在「今日」课程旁点「记一笔」或点击左下角新建记要。';
        } else {
          emptyEl.textContent = '暂无重要备注，可在「今日」顶部点「备注」或点击左下角新建备注。';
        }
        dom.itemsListWrap.appendChild(emptyEl);
      } else if (curSort.key === 'course' && (activeItemsTab === 'homework' || activeItemsTab === 'note')) {
        // 按课程分类渲染分组标题
        var groups = [];
        var groupMap = Object.create(null);
        for (var g = 0; g < items.length; g++) {
          var it = items[g];
          var gKey = (it.courseName || '').trim();
          if (!groupMap[gKey]) {
            groupMap[gKey] = { name: gKey, color: it.courseColor, list: [] };
            groups.push(groupMap[gKey]);
          }
          groupMap[gKey].list.push(it);
        }
        for (var gi = 0; gi < groups.length; gi++) {
          var grp = groups[gi];
          dom.itemsListWrap.appendChild(buildCourseGroupHeader(grp.name, grp.color, grp.list.length));
          for (var gj = 0; gj < grp.list.length; gj++) {
            dom.itemsListWrap.appendChild(
              activeItemsTab === 'homework'
                ? buildHomeworkItemCard(grp.list[gj], nowMs)
                : buildNoteOrRemarkCard('note', grp.list[gj], nowMs)
            );
          }
        }
      } else {
        for (var m = 0; m < items.length; m++) {
          if (activeItemsTab === 'homework') {
            dom.itemsListWrap.appendChild(buildHomeworkItemCard(items[m], nowMs));
          } else {
            dom.itemsListWrap.appendChild(buildNoteOrRemarkCard(activeItemsTab, items[m], nowMs));
          }
        }
      }
    }

    // 作业底部可折叠「已完成」区
    if (dom.itemsCompletedSection) {
      if (activeItemsTab === 'homework' && completedHomeworks.length > 0) {
        completedHomeworks.sort(function (a, b) { return (b.completedAt || 0) - (a.completedAt || 0); });
        dom.itemsCompletedSection.hidden = false;
        dom.itemsCompletedLabel.textContent = '已完成作业 (' + completedHomeworks.length + ')';
        dom.itemsCompletedArrow.textContent = showCompletedHomeworks ? '▾' : '▸';
        dom.itemsCompletedToggle.setAttribute('aria-expanded', showCompletedHomeworks ? 'true' : 'false');
        dom.itemsCompletedList.hidden = !showCompletedHomeworks;
        dom.itemsCompletedList.textContent = '';
        if (showCompletedHomeworks) {
          for (var c = 0; c < completedHomeworks.length; c++) {
            dom.itemsCompletedList.appendChild(buildHomeworkItemCard(completedHomeworks[c], nowMs));
          }
        }
      } else {
        dom.itemsCompletedSection.hidden = true;
      }
    }
  }

  function openItemsModal(initialTab) {
    closeMoreMenu();
    rememberModalTrigger();
    if (initialTab === 'homework' || initialTab === 'note' || initialTab === 'remark') {
      activeItemsTab = initialTab;
    }
    renderItemsModal();
    dom.itemsModal.hidden = false;
    pushOpenModal(dom.itemsModal);
  }

  function closeItemsModal() {
    if (dom.itemsModal) dom.itemsModal.hidden = true;
    popOpenModal(dom.itemsModal);
    restoreFocusIfNoModal();
  }

  function openQuickNoteModal(course) {
    closeMoreMenu();
    rememberModalTrigger();
    quickNoteCourse = course
      ? { name: (course.name || '').trim(), color: course.color || '#e76f51' }
      : null;
    if (dom.quickNoteCoursePill) {
      dom.quickNoteCoursePill.textContent = quickNoteCourse && quickNoteCourse.name ? quickNoteCourse.name : '当前课程';
    }
    dom.quickNoteModal.hidden = false;
    pushOpenModal(dom.quickNoteModal);
  }

  function closeQuickNoteModal() {
    if (dom.quickNoteModal) dom.quickNoteModal.hidden = true;
    popOpenModal(dom.quickNoteModal);
    restoreFocusIfNoModal();
  }

  function showItemEditorError(msg) {
    if (!dom.itemEditorError) return;
    if (!msg) {
      dom.itemEditorError.hidden = true;
      dom.itemEditorError.textContent = '';
      return;
    }
    dom.itemEditorError.textContent = msg;
    dom.itemEditorError.hidden = false;
  }

  function renderEditorStars() {
    if (!dom.itemStarsPicker) return;
    dom.itemStarsPicker.textContent = '';
    var ns = 'http://www.w3.org/2000/svg';
    var cur = itemEditorState.stars || 0;
    for (var s = 1; s <= 6; s++) {
      (function (starVal) {
        var filled = starVal <= cur;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'star-pick-btn' + (filled ? ' is-filled' : '');
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', cur === starVal ? 'true' : 'false');
        btn.setAttribute('aria-label', starVal + ' 颗星重要级');

        var svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '26');
        svg.setAttribute('height', '26');
        svg.setAttribute('class', 'star-pick-svg');
        svg.setAttribute('aria-hidden', 'true');
        var path = document.createElementNS(ns, 'path');
        path.setAttribute('d', 'M12 2.2l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.1l-5.84 3.08 1.12-6.5L2.55 9.07l6.53-.95L12 2.2z');
        svg.appendChild(path);
        btn.appendChild(svg);

        btn.addEventListener('click', function () {
          if (TT.native) TT.native.haptic('selection');
          itemEditorState.stars = itemEditorState.stars === starVal ? 0 : starVal;
          renderEditorStars();
        });
        dom.itemStarsPicker.appendChild(btn);
      })(s);
    }
    if (dom.itemStarsLabel) {
      dom.itemStarsLabel.textContent = cur === 0 ? '0 颗星（默认）' : (cur + ' 颗星');
    }
  }

  function updateEditorDueUI() {
    if (dom.itemDueDateDisplay) dom.itemDueDateDisplay.textContent = itemEditorState.dueDate || '请选择日期';
    if (dom.itemDueTimeDisplay) dom.itemDueTimeDisplay.textContent = itemEditorState.dueTime || '23:59';
    if (!dom.itemDueHint) return;
    var dueMs = combineLocalDateTimeMs(itemEditorState.dueDate, itemEditorState.dueTime);
    if (!dueMs) {
      dom.itemDueHint.textContent = '请选择作业截止日期与时间';
      dom.itemDueHint.className = 'item-due-hint';
      return;
    }
    var nowMs = getEffectiveNow().getTime();
    var diff = dueMs - nowMs;
    var DAY_MS = 24 * 60 * 60 * 1000;
    if (diff <= 0) {
      dom.itemDueHint.textContent = '⏰ 该时间已过，保存后将标记并提醒「已超时」';
      dom.itemDueHint.className = 'item-due-hint is-overdue';
    } else if (diff <= DAY_MS) {
      var meta24 = TT.timetable.formatHomeworkDueMeta(dueMs, nowMs);
      dom.itemDueHint.textContent = '🔥 已进入 24 小时内（' + meta24.badgeText + '），保存后将发送通知提醒';
      dom.itemDueHint.className = 'item-due-hint is-urgent';
    } else {
      var metaNorm = TT.timetable.formatHomeworkDueMeta(dueMs, nowMs);
      dom.itemDueHint.textContent = '🔔 ' + metaNorm.badgeText + ' · 将在截止前 24 小时与超时各提醒一次';
      dom.itemDueHint.className = 'item-due-hint is-normal';
    }
  }

  function renderEditorReminders() {
    if (!dom.itemRemindBody || !dom.itemRemindersList) return;
    dom.itemRemindBody.hidden = !itemEditorState.remindEnabled;
    dom.itemRemindersList.textContent = '';

    var list = itemEditorState.reminders || [];
    if (list.length === 0) {
      var hint = document.createElement('div');
      hint.className = 'item-reminders-empty';
      hint.textContent = '暂未添加提醒时间，点击下方按钮或快捷胶囊添加（可添加多个）';
      dom.itemRemindersList.appendChild(hint);
      return;
    }

    var nowMs = getEffectiveNow().getTime();
    for (var i = 0; i < list.length; i++) {
      (function (idx, ts) {
        var chip = document.createElement('span');
        chip.className = 'item-reminder-chip' + (ts <= nowMs ? ' is-past' : '');

        var txt = document.createElement('span');
        txt.textContent = '🔔 ' + formatFullDateTime(ts) + (ts <= nowMs ? ' (已过)' : '');

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'item-reminder-del';
        del.setAttribute('aria-label', '删除该提醒时间');
        del.textContent = '×';
        del.addEventListener('click', function () {
          if (TT.native) TT.native.haptic('selection');
          itemEditorState.reminders.splice(idx, 1);
          renderEditorReminders();
        });

        chip.appendChild(txt);
        chip.appendChild(del);
        dom.itemRemindersList.appendChild(chip);
      })(i, list[i]);
    }
  }

  function addReminderTimestampToEditor(ts) {
    if (!ts || !isFinite(ts)) return;
    var minKey = Math.floor(ts / 60000);
    for (var i = 0; i < itemEditorState.reminders.length; i++) {
      if (Math.floor(itemEditorState.reminders[i] / 60000) === minKey) {
        showToast('已存在相同时间的提醒');
        return;
      }
    }
    if (itemEditorState.reminders.length >= 30) {
      showToast('单条最多添加 30 个提醒时间');
      return;
    }
    itemEditorState.reminders.push(Math.floor(ts));
    itemEditorState.reminders.sort(function (a, b) { return a - b; });
    showItemEditorError('');
    renderEditorReminders();
  }

  function updateEditorCourseUI() {
    if (!dom.itemCourseDisplay || !dom.itemCourseDot) return;
    if (itemEditorState.courseName) {
      dom.itemCourseDisplay.textContent = itemEditorState.courseName;
      dom.itemCourseDot.style.backgroundColor = itemEditorState.courseColor || '#e76f51';
      dom.itemCourseDot.hidden = false;
    } else {
      dom.itemCourseDisplay.textContent = '不关联课程（可点击选择）';
      dom.itemCourseDot.hidden = true;
    }
  }

  function openItemEditorModal(opts) {
    var o = opts || {};
    var kind = o.kind === 'note' || o.kind === 'remark' ? o.kind : 'homework';
    var item = o.item || null;
    var isEdit = Boolean(item && item.id);
    var now = getEffectiveNow();

    closeMoreMenu();
    rememberModalTrigger();

    var defaultDue = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 23, 59, 0, 0);
    var dueDateObj = item && item.dueAt ? new Date(item.dueAt) : defaultDue;

    var defaultCourseName = '';
    var defaultCourseColor = '#e76f51';
    if (kind !== 'remark') {
      if (item) {
        defaultCourseName = item.courseName || '';
        defaultCourseColor = item.courseColor || '#e76f51';
      } else if (o.course) {
        defaultCourseName = (o.course.name || '').trim();
        defaultCourseColor = o.course.color || '#e76f51';
      } else if (TT.store && typeof TT.store.getUniqueCourses === 'function') {
        var uniqueCourses = TT.store.getUniqueCourses();
        if (uniqueCourses.length > 0) {
          defaultCourseName = uniqueCourses[0].name;
          defaultCourseColor = uniqueCourses[0].color;
        }
      }
    }

    itemEditorState = {
      kind: kind,
      editingId: isEdit ? item.id : null,
      courseName: defaultCourseName,
      courseColor: defaultCourseColor,
      dueDate: formatYmdLocal(dueDateObj),
      dueTime: formatHmLocal(dueDateObj),
      remindEnabled: isEdit ? Boolean(item.remindEnabled) : false,
      reminders: isEdit && Array.isArray(item.reminders) ? item.reminders.slice() : [],
      stars: isEdit ? (item.stars || 0) : 0,
      pinToToday: isEdit ? Boolean(item.pinToToday) : (o.defaultPinToToday !== undefined ? Boolean(o.defaultPinToToday) : true)
    };

    var kindLabel = kind === 'homework' ? '作业' : (kind === 'note' ? '记要' : '备注');
    dom.itemEditorTitle.textContent = (isEdit ? '编辑' : '新建') + kindLabel;
    dom.itemContentLabel.textContent = kindLabel + '内容';
    dom.itemContentInput.value = isEdit ? (item.content || '') : '';
    if (kind === 'homework') {
      dom.itemContentInput.placeholder = '例如：完成高数第三章课后习题 1-10，周四上课前提交';
    } else if (kind === 'note') {
      dom.itemContentInput.placeholder = '例如：老师强调期中考试范围第 1–4 章，实验需带电脑';
    } else {
      dom.itemContentInput.placeholder = '例如：周五下午 3 点交医保回执单、周六四六级准考证打印';
    }

    dom.itemCourseField.hidden = kind === 'remark';
    dom.itemDueSection.hidden = kind !== 'homework';
    dom.itemRemindSection.hidden = kind === 'homework';
    dom.itemPinSection.hidden = kind === 'homework';
    dom.itemHwPinNote.hidden = kind !== 'homework';
    dom.btnItemDelete.hidden = !isEdit;

    dom.itemRemindToggle.checked = itemEditorState.remindEnabled;
    dom.itemPinToday.checked = itemEditorState.pinToToday;

    updateEditorCourseUI();
    updateEditorDueUI();
    renderEditorReminders();
    renderEditorStars();
    showItemEditorError('');

    dom.itemEditorModal.hidden = false;
    pushOpenModal(dom.itemEditorModal);

    // 提前获取通知权限：新建作业时立即请求，确保截止 24h / 超时提醒就绪
    if (kind === 'homework' && !isEdit && TT.native && TT.native.isNative() && typeof TT.native.ensureNotificationPermission === 'function') {
      TT.native.ensureNotificationPermission(true);
    }

    // 桌面端自动聚焦输入框；手机端保留完整表单视野（截止时间 / 提醒 / 6 颗星一目了然），由用户点击再弹软键盘
    if (!(TT.native && TT.native.isNative())) {
      dom.itemContentInput.focus();
    }
  }

  function closeItemEditorModal() {
    if (dom.itemEditorModal) dom.itemEditorModal.hidden = true;
    popOpenModal(dom.itemEditorModal);
    restoreFocusIfNoModal();
  }

  function handleSaveItemEditor(ev) {
    ev.preventDefault();
    var kind = itemEditorState.kind;
    var content = dom.itemContentInput.value.trim();
    if (!content) {
      showItemEditorError('请填写具体内容');
      // 桌面端自动聚焦输入框；手机端保留完整表单视野（截止时间 / 提醒 / 6 颗星一目了然），由用户点击再弹软键盘
    if (!(TT.native && TT.native.isNative())) {
      dom.itemContentInput.focus();
    }
      return;
    }

    var saved = null;
    var shouldPromptNotify = false;

    if (kind === 'homework') {
      var dueMs = combineLocalDateTimeMs(itemEditorState.dueDate, itemEditorState.dueTime);
      if (!dueMs) {
        showItemEditorError('请选择有效的截止日期与时间');
        return;
      }
      var hwPayload = {
        courseName: itemEditorState.courseName,
        courseColor: itemEditorState.courseColor,
        content: content,
        dueAt: dueMs,
        stars: itemEditorState.stars
      };
      saved = itemEditorState.editingId
        ? TT.store.updateHomework(itemEditorState.editingId, hwPayload)
        : TT.store.addHomework(hwPayload);
      shouldPromptNotify = true;
    } else {
      var remindOn = Boolean(dom.itemRemindToggle.checked);
      if (remindOn && itemEditorState.reminders.length === 0) {
        showItemEditorError('已开启提醒，请至少添加一个提醒时间，或关闭提醒开关');
        return;
      }
      var commonPayload = {
        content: content,
        remindEnabled: remindOn,
        reminders: remindOn ? itemEditorState.reminders.slice() : [],
        stars: itemEditorState.stars,
        pinToToday: Boolean(dom.itemPinToday.checked)
      };
      if (kind === 'note') {
        commonPayload.courseName = itemEditorState.courseName;
        commonPayload.courseColor = itemEditorState.courseColor;
        saved = itemEditorState.editingId
          ? TT.store.updateCourseNote(itemEditorState.editingId, commonPayload)
          : TT.store.addCourseNote(commonPayload);
      } else {
        saved = itemEditorState.editingId
          ? TT.store.updateRemark(itemEditorState.editingId, commonPayload)
          : TT.store.addRemark(commonPayload);
      }
      shouldPromptNotify = remindOn;
    }

    if (!saved) {
      showItemEditorError('保存失败，请检查填写内容后重试');
      return;
    }

    var wasEdit = Boolean(itemEditorState.editingId);
    var kindName = kind === 'homework' ? '作业' : (kind === 'note' ? '记要' : '备注');
    closeItemEditorModal();
    updateHeaderItemsBadge();
    renderApp({ snapWalker: false });
    if (dom.itemsModal && !dom.itemsModal.hidden) {
      renderItemsModal();
    }
    if (TT.native) TT.native.haptic('success');

    if (shouldPromptNotify && TT.native && TT.native.isNative()) {
      syncNativeItemReminders(true).then(function (res) {
        if (res && res.reason === 'denied') {
          showToast('已保存' + kindName + '，但未获得通知权限，请在系统设置开启通知');
        } else if (kind === 'homework') {
          var nowMs2 = getEffectiveNow().getTime();
          if (saved.dueAt <= nowMs2) {
            showToast('⏰ 作业已保存，该作业已超时！', true);
          } else if (saved.dueAt - nowMs2 <= 24 * 60 * 60 * 1000) {
            showToast('🔥 作业已保存并常驻今日（距截止不足 24 小时，已通知提醒）', true);
          } else {
            showToast(wasEdit ? '📝 作业已更新，已重新排程提醒' : '📝 作业已保存并常驻「今日」', true);
          }
        } else {
          showToast((wasEdit ? '已更新' : '已保存') + kindName + '并排程 ' + saved.reminders.length + ' 条提醒 🔔', true);
        }
      });
    } else {
      syncNativeItemReminders(false);
      if (kind === 'homework') {
        var nowMs3 = getEffectiveNow().getTime();
        if (saved.dueAt <= nowMs3) showToast('⏰ 作业已保存（已超时）');
        else if (saved.dueAt - nowMs3 <= 24 * 60 * 60 * 1000) showToast('🔥 作业已保存（距离截止不足 24 小时）');
        else showToast(wasEdit ? '📝 作业已更新' : '📝 作业已保存并常驻「今日」');
      } else {
        showToast((wasEdit ? '已更新' : '已保存') + kindName + (saved.pinToToday ? '（已放于「今日」）' : ''));
      }
    }
  }

  function handleDeleteItemEditor() {
    var id = itemEditorState.editingId;
    var kind = itemEditorState.kind;
    if (!id) return;
    var kindName = kind === 'homework' ? '作业' : (kind === 'note' ? '记要' : '备注');
    openConfirm({
      title: '删除这条' + kindName + '？',
      message: '删除后无法恢复，对应未触发的系统提醒也会一并取消。',
      confirmText: '删除',
      danger: true,
      onConfirm: function () {
        if (kind === 'homework') TT.store.removeHomework(id);
        else if (kind === 'note') TT.store.removeCourseNote(id);
        else TT.store.removeRemark(id);
        closeItemEditorModal();
        updateHeaderItemsBadge();
        syncNativeItemReminders(false);
        renderApp({ snapWalker: false });
        if (dom.itemsModal && !dom.itemsModal.hidden) {
          renderItemsModal();
        }
        if (TT.native) TT.native.haptic('warning');
        showToast('已删除' + kindName);
      }
    });
  }

  // ==================== 昼夜状态栏、天气条与 60fps 小人动画循环 ====================
  function updateStatusBarDOM(status, state, now) {
    if (!activeStatusBar) return;
    var phase = TT.walker.getDayPhase(now);
    activeStatusBar.setAttribute('data-phase', phase.phase);

    activeStatusIcon.textContent = isStudyActive ? '📚' : phase.icon;
    activeStatusText.textContent = isStudyActive
      ? '正在图书馆专注自习中，保持节奏哦！'
      : TT.walker.formatStatusText(status);
    activeClockPill.textContent = TT.walker.formatClock(now) + ' · ' + phase.label;
    activeClockPill.classList.remove('is-simulated');

    if (activeStatusAction) {
      activeStatusAction.textContent = '';
      var target = TT.growth ? TT.growth.getActiveCheckinTarget(now, state) : null;
      if (target) {
        if (target.checked) {
          var checkedPill = document.createElement('span');
          checkedPill.className = 'status-checked-pill';
          checkedPill.textContent = target.isMakeup ? '本节已补卡 ✓' : '本节已打卡 ✓';
          activeStatusAction.appendChild(checkedPill);
        } else {
          var checkinBtn = document.createElement('button');
          checkinBtn.type = 'button';
          checkinBtn.id = 'btn-checkin-now';
          checkinBtn.className = 'btn btn-checkin';
          checkinBtn.textContent = '我到教室了 ✓';
          checkinBtn.addEventListener('click', function () {
            handleCheckin(target.course, false);
          });
          activeStatusAction.appendChild(checkinBtn);
        }
      }
    }

    if (activeWeatherPill) {
      var weather = cachedWeather || (TT.growth ? TT.growth.getWeeklyWeather(now, state) : { type: 'sunny', label: '晴天', icon: '☀️', rate: null });
      if (weather.rate === null) {
        activeWeatherPill.textContent = weather.icon + ' 本周' + weather.label;
      } else {
        activeWeatherPill.textContent =
          weather.icon + ' 本周' + weather.label + ' · 到课率 ' + Math.round(weather.rate * 100) + '%';
      }
      activeWeatherPill.setAttribute('data-weather', weather.type);
    }

    updateCoinDisplays();
  }

  function getActiveLevelUpFx() {
    if (!levelUpFx) return null;
    var nowTs = window.performance ? window.performance.now() : Date.now();
    var elapsed = nowTs - levelUpFx.startTs;
    if (elapsed >= levelUpFx.duration) {
      levelUpFx = null;
      return null;
    }
    return {
      courseName: levelUpFx.courseName,
      progress: Math.max(0, Math.min(1, elapsed / levelUpFx.duration))
    };
  }

  function drawTownFrame() {
    if (!activeTownCanvas) return;
    var state = getDisplayedState();
    var now = getEffectiveNow();
    var activeCourseKey = !isStudyActive && currentStatus && currentStatus.course
      ? currentStatus.course.name.trim()
      : null;

    var placingPreview = null;
    if (placingMode && placingMode.preview) {
      placingPreview = {
        type: placingMode.type,
        x: placingMode.preview.x,
        y: placingMode.preview.y,
        valid: placingMode.preview.valid
      };
    }

    TT.town.render(activeTownCanvas, state, {
      hoveredKey: hoveredTownKey,
      now: now,
      animTime: animTime,
      activeCourseKey: activeCourseKey,
      walker: walkerCtrl ? walkerCtrl.getSnapshot() : null,
      levelUpFx: getActiveLevelUpFx(),
      placingPreview: placingPreview,
      growthMap: cachedGrowthMap,
      weather: cachedWeather,
      readOnly: false
    });
  }

  function refreshTimeStatus(options) {
    var opts = options || {};
    var state = getDisplayedState();
    var now = getEffectiveNow();
    var buildings = TT.town.computeLayout(state.courses);
    currentStatus = TT.walker.getStatus(now, state);

    if (TT.growth) {
      cachedGrowthMap = TT.growth.getAllBuildingGrowth(state, now);
      cachedWeather = TT.growth.getWeeklyWeather(now, state);
    } else {
      cachedGrowthMap = null;
      cachedWeather = null;
    }

    if (walkerCtrl) {
      walkerCtrl.sync(currentStatus, buildings, {
        snap: Boolean(opts.snap),
        isStudying: isStudyActive
      });
    }
    updateStatusBarDOM(currentStatus, state, now);
    updateBadgeMenuLabel();

    if (currentView === 'town' && activeTownCanvas) {
      drawTownFrame();
    }
  }

  function stopTownLoop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTs = null;
  }

  function townFrameLoop(ts) {
    if (document.hidden || prefersReducedMotion || currentView !== 'town' || !activeTownCanvas) {
      rafId = null;
      lastFrameTs = null;
      return;
    }

    var dt = lastFrameTs === null ? 0 : Math.min((ts - lastFrameTs) / 1000, 0.08);
    lastFrameTs = ts;
    animTime += dt;

    var snap = walkerCtrl ? walkerCtrl.step(dt) : null;

    // 流畅帧率策略：小人行走/下雨/升级特效满帧 60fps（~15ms），静止时 30fps（~33ms）保持丝滑不卡顿
    var isRaining = Boolean(cachedWeather && cachedWeather.type === 'rainy');
    var isActiveAnim = Boolean((snap && snap.moving) || isRaining || levelUpFx);
    var frameInterval = isActiveAnim ? 15 : 33;

    if (lastDrawTs === 0 || ts - lastDrawTs >= frameInterval) {
      lastDrawTs = ts;
      drawTownFrame();
    }

    rafId = window.requestAnimationFrame(townFrameLoop);
  }

  function startTownLoop() {
    stopTownLoop();
    if (document.hidden || prefersReducedMotion || currentView !== 'town' || !activeTownCanvas) return;
    lastDrawTs = 0;
    rafId = window.requestAnimationFrame(townFrameLoop);
  }

  // ==================== 小镇视图渲染与交互 ====================
  function renderTownView(container, state, options) {
    var opts = options || {};
    var visiting = isVisiting();
    container.textContent = '';
    hoveredTownKey = null;

    var buildings = TT.town.computeLayout(state.courses);
    var isEmpty = buildings.length === 0;

    var card = document.createElement('section');
    card.className = 'town-card';

    // 小镇上方状态栏
    var statusBar = document.createElement('div');
    statusBar.className = 'town-status-bar';
    statusBar.id = 'town-status-bar';

    var statusLeft = document.createElement('div');
    statusLeft.className = 'status-main';

    var statusIcon = document.createElement('span');
    statusIcon.className = 'status-icon';
    statusIcon.setAttribute('aria-hidden', 'true');

    var statusText = document.createElement('span');
    statusText.id = 'status-text';
    statusText.className = 'status-text';

    statusLeft.appendChild(statusIcon);
    statusLeft.appendChild(statusText);

    var statusRight = document.createElement('div');
    statusRight.className = 'status-right';

    var statusAction = document.createElement('div');
    statusAction.id = 'status-action';
    statusAction.className = 'status-action';

    var clockPill = document.createElement('span');
    clockPill.id = 'status-clock';
    clockPill.className = 'status-clock-pill';

    statusRight.appendChild(statusAction);
    statusRight.appendChild(clockPill);

    statusBar.appendChild(statusLeft);
    statusBar.appendChild(statusRight);
    card.appendChild(statusBar);

    activeStatusBar = statusBar;
    activeStatusIcon = statusIcon;
    activeStatusText = statusText;
    activeStatusAction = statusAction;
    activeClockPill = clockPill;

    // 专注倒计时横幅（本人模式）
    var studyBanner = document.createElement('div');
    studyBanner.id = 'study-live-banner';
    studyBanner.className = 'study-live-banner';
    studyBanner.hidden = true;

    var studyBannerText = document.createElement('span');
    studyBannerText.id = 'study-banner-text';
    studyBannerText.className = 'study-banner-text';

    var studyViewBtn = document.createElement('button');
    studyViewBtn.type = 'button';
    studyViewBtn.className = 'btn btn-ghost btn-tiny';
    studyViewBtn.textContent = '查看自习室';
    studyViewBtn.addEventListener('click', openLibraryModal);

    studyBanner.appendChild(studyBannerText);
    studyBanner.appendChild(studyViewBtn);
    card.appendChild(studyBanner);
    activeStudyBanner = studyBanner;
    activeStudyBannerText = studyBannerText;

    // 装饰放置/移动横幅
    var placingBanner = document.createElement('div');
    placingBanner.id = 'placing-banner';
    placingBanner.className = 'placing-banner';
    placingBanner.hidden = true;

    var placingLead = document.createElement('div');
    placingLead.className = 'placing-banner-lead';

    var placingIcon = document.createElement('span');
    placingIcon.className = 'placing-banner-icon';
    placingIcon.setAttribute('aria-hidden', 'true');

    var placingText = document.createElement('span');
    placingText.className = 'placing-banner-text';

    placingLead.appendChild(placingIcon);
    placingLead.appendChild(placingText);

    var placingCancelBtn = document.createElement('button');
    placingCancelBtn.type = 'button';
    placingCancelBtn.className = 'btn btn-secondary btn-tiny';
    placingCancelBtn.textContent = '取消';
    placingCancelBtn.addEventListener('click', cancelPlacingMode);

    placingBanner.appendChild(placingLead);
    placingBanner.appendChild(placingCancelBtn);
    card.appendChild(placingBanner);
    activePlacingBanner = placingBanner;
    activePlacingBannerIcon = placingIcon;
    activePlacingBannerText = placingText;

    // 次级工具条：天气 + 建筑统计 + 金币 / 商店（分享统一收纳在右上角「更多」菜单）
    var toolbar = document.createElement('div');
    toolbar.className = 'town-toolbar';

    var toolbarLeft = document.createElement('div');
    toolbarLeft.className = 'town-toolbar-group';

    var weatherPill = document.createElement('span');
    weatherPill.id = 'weather-pill';
    weatherPill.className = 'weather-pill';
    activeWeatherPill = weatherPill;

    var badge = document.createElement('span');
    badge.className = 'count-badge';
    badge.textContent = isEmpty
      ? '空地待建设'
      : buildings.length + ' 栋建筑 · ' + state.courses.length + ' 个时段';

    toolbarLeft.appendChild(weatherPill);
    toolbarLeft.appendChild(badge);

    var toolbarRight = document.createElement('div');
    toolbarRight.className = 'town-toolbar-group';

    var coinPill = document.createElement('span');
    coinPill.id = 'town-coin-pill';
    coinPill.className = 'coin-pill';
    activeCoinPill = coinPill;

    var shopBtn = document.createElement('button');
    shopBtn.type = 'button';
    shopBtn.id = 'btn-open-shop';
    shopBtn.className = 'btn btn-secondary btn-shop-entry';
    shopBtn.textContent = '🛍️ 商店';
    shopBtn.addEventListener('click', openShopModal);

    toolbarRight.appendChild(coinPill);
    toolbarRight.appendChild(shopBtn);

    toolbar.appendChild(toolbarLeft);
    toolbar.appendChild(toolbarRight);
    card.appendChild(toolbar);

    // 像素画布区（支持手机双指缩放、单指平移与双击复位）
    var canvasWrap = document.createElement('div');
    canvasWrap.className = 'town-canvas-wrap';

    var canvas = document.createElement('canvas');
    canvas.id = 'town-canvas';
    canvas.className = 'town-canvas';
    canvas.setAttribute('aria-label', isEmpty ? '空课表小镇，点击牌子添加课程' : '课表小镇建筑地图');

    var zoomResetBtn = document.createElement('button');
    zoomResetBtn.type = 'button';
    zoomResetBtn.className = 'town-zoom-reset';
    zoomResetBtn.textContent = '复位视角';
    zoomResetBtn.hidden = true;

    canvasWrap.appendChild(canvas);
    canvasWrap.appendChild(zoomResetBtn);
    card.appendChild(canvasWrap);

    // 底部辅助栏
    var footer = document.createElement('div');
    footer.className = 'town-footer';

    if (isEmpty) {
      var emptyBar = document.createElement('div');
      emptyBar.className = 'town-empty-actions';

      var btnAdd = document.createElement('button');
      btnAdd.type = 'button';
      btnAdd.className = 'btn btn-primary';
      btnAdd.textContent = '+ 添加第一门课';
      btnAdd.addEventListener('click', function () {
        openCourseModal({ mode: 'add' });
      });

      var btnImport = document.createElement('button');
      btnImport.type = 'button';
      btnImport.className = 'btn btn-secondary';
      btnImport.textContent = '📥 导入课表';
      btnImport.addEventListener('click', function () {
        openImportModal('file');
      });

      emptyBar.appendChild(btnAdd);
      emptyBar.appendChild(btnImport);
      footer.appendChild(emptyBar);
    } else {
      var legend = document.createElement('div');
      legend.className = 'town-legend';

      var items = [
        '📚 图书馆自习赚金币',
        '🍜 食堂转吃什么',
        '🏃 操场记校园跑',
        '🔍 支持双指缩放'
      ];
      for (var i = 0; i < items.length; i++) {
        var tag = document.createElement('span');
        tag.className = 'legend-pill';
        tag.textContent = items[i];
        legend.appendChild(tag);
      }
      footer.appendChild(legend);
    }

    card.appendChild(footer);
    container.appendChild(card);

    activeTownCanvas = canvas;
    updatePlacingBanner();
    refreshStudyUI();
    refreshTimeStatus({ snap: Boolean(opts.snapWalker) });
    startTownLoop();

    // 画布双指缩放 & 放大后拖拽平移（双击或点击复位按钮还原 1×）
    var zoomState = { scale: 1, tx: 0, ty: 0 };
    var pinchStartDist = 0;
    var pinchStartScale = 1;
    var panStartX = 0;
    var panStartY = 0;
    var panOriginTx = 0;
    var panOriginTy = 0;
    var gestureConsumedTap = false;
    var lastTapTs = 0;

    function applyTownTransform() {
      var wrapW = canvasWrap.clientWidth || 320;
      var wrapH = canvasWrap.clientHeight || 240;
      var maxTx = Math.max(0, (wrapW * (zoomState.scale - 1)) / 2);
      var maxTy = Math.max(0, (wrapH * (zoomState.scale - 1)) / 2);
      zoomState.tx = Math.max(-maxTx, Math.min(maxTx, zoomState.tx));
      zoomState.ty = Math.max(-maxTy, Math.min(maxTy, zoomState.ty));
      canvas.style.transform = zoomState.scale > 1.01
        ? 'translate3d(' + zoomState.tx.toFixed(1) + 'px,' + zoomState.ty.toFixed(1) + 'px,0) scale(' + zoomState.scale.toFixed(3) + ')'
        : '';
      zoomResetBtn.hidden = zoomState.scale <= 1.04;
      canvasWrap.style.touchAction = zoomState.scale > 1.04 ? 'none' : 'pan-y';
    }

    zoomResetBtn.addEventListener('click', function () {
      zoomState.scale = 1;
      zoomState.tx = 0;
      zoomState.ty = 0;
      applyTownTransform();
    });

    canvasWrap.addEventListener('touchstart', function (ev) {
      if (ev.touches.length === 2) {
        var dx = ev.touches[0].clientX - ev.touches[1].clientX;
        var dy = ev.touches[0].clientY - ev.touches[1].clientY;
        pinchStartDist = Math.hypot(dx, dy);
        pinchStartScale = zoomState.scale;
        gestureConsumedTap = true;
      } else if (ev.touches.length === 1 && zoomState.scale > 1.04) {
        panStartX = ev.touches[0].clientX;
        panStartY = ev.touches[0].clientY;
        panOriginTx = zoomState.tx;
        panOriginTy = zoomState.ty;
        gestureConsumedTap = false;
      } else {
        gestureConsumedTap = false;
      }
    }, { passive: true });

    canvasWrap.addEventListener('touchmove', function (ev) {
      if (ev.touches.length === 2 && pinchStartDist > 0) {
        ev.preventDefault();
        var dx = ev.touches[0].clientX - ev.touches[1].clientX;
        var dy = ev.touches[0].clientY - ev.touches[1].clientY;
        var dist = Math.hypot(dx, dy);
        zoomState.scale = Math.max(1, Math.min(2.5, pinchStartScale * (dist / pinchStartDist)));
        gestureConsumedTap = true;
        applyTownTransform();
      } else if (ev.touches.length === 1 && zoomState.scale > 1.04) {
        var mdx = ev.touches[0].clientX - panStartX;
        var mdy = ev.touches[0].clientY - panStartY;
        if (Math.hypot(mdx, mdy) > 6) {
          ev.preventDefault();
          gestureConsumedTap = true;
          zoomState.tx = panOriginTx + mdx;
          zoomState.ty = panOriginTy + mdy;
          applyTownTransform();
        }
      }
    }, { passive: false });

    canvasWrap.addEventListener('touchend', function (ev) {
      if (ev.touches.length < 2) pinchStartDist = 0;
      if (ev.touches.length === 0 && !gestureConsumedTap && zoomState.scale > 1.04) {
        var nowMs = Date.now();
        if (nowMs - lastTapTs < 280) {
          zoomState.scale = 1;
          zoomState.tx = 0;
          zoomState.ty = 0;
          applyTownTransform();
          gestureConsumedTap = true;
        }
        lastTapTs = nowMs;
      }
    }, { passive: true });

    // 画布点击
    canvas.addEventListener('click', function (ev) {
      if (gestureConsumedTap) {
        gestureConsumedTap = false;
        return;
      }
      var latestState = getDisplayedState();

      if (placingMode) {
        var pt = TT.town.clientToLogical(canvas, ev.clientX, ev.clientY);
        if (!pt) return;
        if (placingMode.kind === 'buy') {
          var prevBadgesDeco = snapshotBadges();
          var buyRes = TT.campus.buyAndPlaceDecoration(placingMode.type, pt.x, pt.y);
          if (!buyRes.ok) {
            showToast(buyRes.reason || '此处无法放置');
            return;
          }
          cancelPlacingMode();
          updateCoinDisplays();
          drawTownFrame();
          if (TT.native) TT.native.haptic('success');
          showToast('已放置「' + buyRes.item.name + '」，花费 ' + buyRes.item.price + ' 金币');
          checkAndCelebrateBadges(prevBadgesDeco, 1200);
        } else if (placingMode.kind === 'move') {
          var moveRes = TT.campus.movePlacedDecoration(placingMode.decoId, pt.x, pt.y);
          if (!moveRes.ok) {
            showToast(moveRes.reason || '此处无法移动');
            return;
          }
          cancelPlacingMode();
          drawTownFrame();
          if (TT.native) TT.native.haptic('selection');
          showToast('装饰位置已更新');
        }
        return;
      }

      var hit = TT.town.hitTest(canvas, ev.clientX, ev.clientY, latestState);
      if (!hit) return;

      if (TT.native) TT.native.haptic('light');
      if (hit.type === 'decoration') {
        openDecoModal(hit.decoration);
      } else if (hit.type === 'empty-sign') {
        openCourseModal({ mode: 'add' });
      } else if (hit.type === 'building') {
        openBuildingModal(hit.building);
      } else if (hit.type === 'library') {
        openLibraryModal();
      } else if (hit.type === 'canteen') {
        openCanteenModal();
      } else if (hit.type === 'playground') {
        openPlaygroundModal();
      } else if (hit.type === 'dorm') {
        showToast('🏠 宿舍 · 22:00–06:30 小人会回到这里熄灯休息');
      }
    });

    canvas.addEventListener('pointermove', function (ev) {
      if (ev.pointerType !== 'mouse') return;
      var latestState = getDisplayedState();

      if (!visiting && placingMode) {
        var pt = TT.town.clientToLogical(canvas, ev.clientX, ev.clientY);
        if (pt) {
          var check = TT.campus.canPlaceAt(
            pt.x,
            pt.y,
            latestState,
            placingMode.kind === 'move' ? placingMode.decoId : null
          );
          placingMode.preview = { x: pt.x, y: pt.y, valid: check.ok };
          canvas.style.cursor = check.ok ? 'crosshair' : 'not-allowed';
          drawTownFrame();
        }
        return;
      }

      var hit = TT.town.hitTest(canvas, ev.clientX, ev.clientY, latestState);
      var nextKey = null;
      if (hit) {
        if (hit.type === 'decoration') nextKey = 'deco:' + hit.decoration.id;
        else if (hit.type === 'empty-sign') nextKey = '__empty_sign__';
        else if (hit.type === 'dorm') nextKey = '__dorm__';
        else if (hit.type === 'library') nextKey = '__library__';
        else if (hit.type === 'canteen') nextKey = '__canteen__';
        else if (hit.type === 'playground') nextKey = '__playground__';
        else nextKey = hit.building.key;
      }
      canvas.style.cursor = nextKey ? 'pointer' : 'default';
      if (nextKey !== hoveredTownKey) {
        hoveredTownKey = nextKey;
        drawTownFrame();
      }
    });

    canvas.addEventListener('pointerleave', function () {
      if (placingMode && placingMode.preview) {
        placingMode.preview = null;
        drawTownFrame();
      }
      if (hoveredTownKey !== null) {
        hoveredTownKey = null;
        canvas.style.cursor = 'default';
        drawTownFrame();
      }
    });
  }

  function renderApp(options) {
    stopTownLoop();
    activeTownCanvas = null;
    activeStatusBar = null;
    activeStatusAction = null;
    activeWeatherPill = null;
    activeCoinPill = null;
    activeStudyBanner = null;
    activePlacingBanner = null;
    activePlacingBannerIcon = null;
    activePlacingBannerText = null;

    var state = getDisplayedState();
    if (currentView === 'town') {
      renderTownView(dom.mainContent, state, options);
      return;
    }

    var opts = options || {};
    var now = getEffectiveNow();
    var activeTermMeta = TT.store.getActiveTerm ? TT.store.getActiveTerm() : null;
    var adjacentTerms = TT.store.getAdjacentTerms ? TT.store.getAdjacentTerms() : { prev: null, next: null, total: 1 };
    var naturalRes = TT.store.findNaturalTermForDate ? TT.store.findNaturalTermForDate(now) : null;
    TT.timetable.render(dom.mainContent, currentView, state, {
      now: now,
      readOnly: false,
      viewingWeek: getActiveViewingWeek(state, now),
      weekTransition: opts.weekTransition || null,
      activeTerm: activeTermMeta,
      adjacentTerms: adjacentTerms,
      termsCount: adjacentTerms.total || 1,
      naturalTerm: naturalRes && naturalRes.reason === 'in_range' ? naturalRes.term : null,
      onOpenTermSwitcher: openTermSwitcher,
      onSwitchTerm: function (termId) {
        switchActiveTerm(termId);
      },
      onCrossTermChange: handleCrossTermChange,
      onWeekChange: function (nextW, animMeta) {
        var prevW = getActiveViewingWeek(state, now);
        if (nextW === prevW) return;
        var dir = animMeta && animMeta.dir ? animMeta.dir : (nextW > prevW ? 1 : -1);
        var fromOffsetPx = animMeta && typeof animMeta.fromOffsetPx === 'number' ? animMeta.fromOffsetPx : 0;
        viewingWeek = nextW;
        renderApp({ weekTransition: { dir: dir, fromOffsetPx: fromOffsetPx } });
      },
      onOpenSemesterSettings: openSemesterModal,
      onOpenPeriodsSettings: openPeriodsModal,
      onOpenImport: function () {
        openImportModal('file');
      },
      onExportICS: handleExportICS,
      onAddClick: function () {
        openCourseModal({ mode: 'add' });
      },
      onSlotClick: function (day, period) {
        openCourseModal({ mode: 'add', day: day, startPeriod: period, endPeriod: period });
      },
      onCourseClick: function (course) {
        openCourseModal({ mode: 'edit', course: course });
      },
      onCheckin: function (course, isMakeup) {
        handleCheckin(course, isMakeup);
      },
      onQuickNote: function (course) {
        openQuickNoteModal(course);
      },
      onAddRemark: function () {
        openItemEditorModal({ kind: 'remark', defaultPinToToday: true });
      },
      onToggleHomework: function (hw) {
        handleToggleHomeworkDone(hw);
      },
      onEditHomework: function (hw) {
        openItemEditorModal({ kind: 'homework', item: hw });
      },
      onEditCourseNote: function (cn) {
        openItemEditorModal({ kind: 'note', item: cn });
      },
      onEditRemark: function (rm) {
        openItemEditorModal({ kind: 'remark', item: rm });
      },
      onOpenItems: function (tab) {
        openItemsModal(tab || 'homework');
      }
    });
  }

  function bindGlobalEvents() {
    if (dom.btnOpenItems) {
      dom.btnOpenItems.addEventListener('click', function () {
        if (TT.native) TT.native.haptic('selection');
        openItemsModal(activeItemsTab);
      });
    }

    // 事项管理弹窗事件（作业 / 记要 / 备注）
    if (dom.itemsTabBtns) {
      for (var ib = 0; ib < dom.itemsTabBtns.length; ib++) {
        dom.itemsTabBtns[ib].addEventListener('click', function () {
          var nextTab = this.getAttribute('data-items-tab') || 'homework';
          if (nextTab === activeItemsTab) return;
          activeItemsTab = nextTab;
          if (TT.native) TT.native.haptic('selection');
          renderItemsModal();
        });
      }
    }
    if (dom.itemsCompletedToggle) {
      dom.itemsCompletedToggle.addEventListener('click', function () {
        if (TT.native) TT.native.haptic('selection');
        showCompletedHomeworks = !showCompletedHomeworks;
        renderItemsModal();
      });
    }
    if (dom.btnItemsCreate) {
      dom.btnItemsCreate.addEventListener('click', function () {
        if (TT.native) TT.native.haptic('selection');
        openItemEditorModal({
          kind: activeItemsTab,
          defaultPinToToday: activeItemsTab === 'homework'
        });
      });
    }
    if (dom.itemsCloseIcon) dom.itemsCloseIcon.addEventListener('click', closeItemsModal);
    if (dom.itemsCloseBtn) dom.itemsCloseBtn.addEventListener('click', closeItemsModal);
    if (dom.itemsModal) {
      dom.itemsModal.addEventListener('click', function (ev) {
        if (ev.target === dom.itemsModal) closeItemsModal();
      });
    }

    // 今日「记一笔」类型选择弹窗事件
    if (dom.btnPickHomework) {
      dom.btnPickHomework.addEventListener('click', function () {
        var courseRef = quickNoteCourse;
        closeQuickNoteModal();
        openItemEditorModal({ kind: 'homework', course: courseRef });
      });
    }
    if (dom.btnPickNote) {
      dom.btnPickNote.addEventListener('click', function () {
        var courseRef = quickNoteCourse;
        closeQuickNoteModal();
        openItemEditorModal({ kind: 'note', course: courseRef, defaultPinToToday: true });
      });
    }
    if (dom.quickNoteClose) dom.quickNoteClose.addEventListener('click', closeQuickNoteModal);
    if (dom.quickNoteCancel) dom.quickNoteCancel.addEventListener('click', closeQuickNoteModal);
    if (dom.quickNoteModal) {
      dom.quickNoteModal.addEventListener('click', function (ev) {
        if (ev.target === dom.quickNoteModal) closeQuickNoteModal();
      });
    }

    // 作业 / 记要 / 备注 编辑器弹窗事件
    if (dom.btnItemCoursePicker) {
      dom.btnItemCoursePicker.addEventListener('click', function () {
        if (!TT.pickers || typeof TT.pickers.openOptionPicker !== 'function') return;
        var uniqueCourses = TT.store.getUniqueCourses();
        var options = [{ value: '', label: '不关联课程', color: '#9d8a7e' }];
        for (var uc = 0; uc < uniqueCourses.length; uc++) {
          options.push({
            value: uniqueCourses[uc].name,
            label: uniqueCourses[uc].name,
            color: uniqueCourses[uc].color
          });
        }
        TT.pickers.openOptionPicker({
          title: '📚 选择关联课程',
          options: options,
          selectedValue: itemEditorState.courseName || '',
          columns: options.length <= 4 ? 2 : 2,
          onSelect: function (val, picked) {
            itemEditorState.courseName = String(val || '');
            itemEditorState.courseColor = (picked && picked.color) || '#e76f51';
            updateEditorCourseUI();
          }
        });
      });
    }

    if (dom.itemDueChips) {
      for (var dc = 0; dc < dom.itemDueChips.length; dc++) {
        dom.itemDueChips[dc].addEventListener('click', function () {
          if (TT.native) TT.native.haptic('selection');
          var preset = this.getAttribute('data-due-preset');
          var base = getEffectiveNow();
          var target;
          if (preset === 'tonight') {
            target = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 22, 0, 0, 0);
          } else if (preset === 'tomorrow') {
            target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 23, 59, 0, 0);
          } else if (preset === 'day2') {
            target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 2, 23, 59, 0, 0);
          } else {
            target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 3, 23, 59, 0, 0);
          }
          itemEditorState.dueDate = formatYmdLocal(target);
          itemEditorState.dueTime = formatHmLocal(target);
          updateEditorDueUI();
        });
      }
    }

    if (dom.btnItemDueDate) {
      dom.btnItemDueDate.addEventListener('click', function () {
        if (!TT.pickers) return;
        TT.pickers.openDatePicker({
          title: '📅 选择截止日期',
          value: itemEditorState.dueDate,
          onSelect: function (dateStr) {
            itemEditorState.dueDate = dateStr;
            updateEditorDueUI();
          }
        });
      });
    }

    if (dom.btnItemDueTime) {
      dom.btnItemDueTime.addEventListener('click', function () {
        if (!TT.pickers) return;
        TT.pickers.openTimePicker({
          title: '⏰ 选择截止时刻',
          value: itemEditorState.dueTime,
          fullDay: true,
          presets: ['08:00', '12:00', '18:00', '21:00', '22:00', '23:59'],
          onSelect: function (timeStr) {
            itemEditorState.dueTime = timeStr;
            updateEditorDueUI();
          }
        });
      });
    }

    if (dom.itemRemindToggle) {
      dom.itemRemindToggle.addEventListener('change', function () {
        itemEditorState.remindEnabled = Boolean(dom.itemRemindToggle.checked);
        showItemEditorError('');
        renderEditorReminders();
        if (itemEditorState.remindEnabled && TT.native && TT.native.isNative() && typeof TT.native.ensureNotificationPermission === 'function') {
          TT.native.ensureNotificationPermission(true).then(function (ok) {
            if (!ok) {
              showToast('未获得通知权限，请在系统设置中允许「课表小镇」发送通知');
            }
          });
        }
      });
    }

    if (dom.itemRemChips) {
      for (var rmc = 0; rmc < dom.itemRemChips.length; rmc++) {
        dom.itemRemChips[rmc].addEventListener('click', function () {
          if (TT.native) TT.native.haptic('selection');
          var preset = this.getAttribute('data-rem-preset');
          var base = getEffectiveNow();
          var target;
          if (preset === '1h') {
            target = new Date(base.getTime() + 60 * 60 * 1000);
            target.setSeconds(0, 0);
          } else if (preset === 'tonight') {
            target = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 20, 0, 0, 0);
            if (target.getTime() <= base.getTime() + 60000) {
              target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 20, 0, 0, 0);
            }
          } else {
            target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 8, 30, 0, 0);
          }
          addReminderTimestampToEditor(target.getTime());
        });
      }
    }

    if (dom.btnAddReminderTime) {
      dom.btnAddReminderTime.addEventListener('click', function () {
        if (!TT.pickers) return;
        var base = getEffectiveNow();
        var defaultDate = formatYmdLocal(base);
        var defaultTime = formatHmLocal(new Date(base.getTime() + 60 * 60 * 1000));
        TT.pickers.openDatePicker({
          title: '📅 选择提醒日期 (1/2)',
          value: defaultDate,
          confirmText: '下一步：选时间',
          onSelect: function (dateStr) {
            TT.pickers.openTimePicker({
              title: '⏰ 选择提醒时间 (2/2)',
              value: defaultTime,
              fullDay: true,
              presets: ['08:00', '09:00', '12:00', '14:00', '18:00', '20:00', '22:00'],
              confirmText: '添加提醒',
              onSelect: function (timeStr) {
                var ts = combineLocalDateTimeMs(dateStr, timeStr);
                if (ts) addReminderTimestampToEditor(ts);
              }
            });
          }
        });
      });
    }

    if (dom.itemEditorForm) {
      dom.itemEditorForm.addEventListener('submit', handleSaveItemEditor);
    }
    if (dom.itemContentInput) {
      dom.itemContentInput.addEventListener('input', function () {
        if (dom.itemContentInput.value.trim()) showItemEditorError('');
      });
    }
    if (dom.btnItemDelete) {
      dom.btnItemDelete.addEventListener('click', handleDeleteItemEditor);
    }
    if (dom.itemEditorClose) dom.itemEditorClose.addEventListener('click', closeItemEditorModal);
    if (dom.itemEditorCancel) dom.itemEditorCancel.addEventListener('click', closeItemEditorModal);
    if (dom.itemEditorModal) {
      dom.itemEditorModal.addEventListener('click', function (ev) {
        if (ev.target === dom.itemEditorModal) closeItemEditorModal();
      });
    }

    dom.btnMoreMenu.addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleMoreMenu();
    });

    dom.menuImport.addEventListener('click', function () {
      openImportModal('file');
    });
    dom.menuShare.addEventListener('click', openShareModal);
    dom.menuExportIcs.addEventListener('click', handleExportICS);
    if (dom.menuReminders) {
      dom.menuReminders.addEventListener('click', function () {
        closeMoreMenu();
        if (!TT.native || !TT.native.isNative()) {
          showToast('课前 15 分钟本地通知提醒请在 Android App 中使用');
          return;
        }
        var nextEnabled = !TT.native.isRemindersEnabled();
        TT.native.setRemindersEnabled(nextEnabled);
        updateRemindersMenuLabel();
        if (!nextEnabled) {
          TT.native.cancelClassReminders();
          showToast('🔔 已关闭课前 15 分钟提醒');
          return;
        }
        TT.native.syncClassReminders(TT.store.getStateSnapshot(), true).then(function (res) {
          if (res && res.ok) {
            if (TT.native) TT.native.haptic('success');
            showToast(
              res.count > 0
                ? '🔔 已开启课前 15 分钟提醒，已排程未来 7 天共 ' + res.count + ' 节课程！'
                : '🔔 已开启课前提醒（未来 7 天暂无待提醒课程，加课后将自动排程）',
              true
            );
          } else {
            TT.native.setRemindersEnabled(false);
            updateRemindersMenuLabel();
            showToast('未获得通知权限，请在系统设置中允许「课表小镇」发送通知');
          }
        });
      });
    }
    dom.menuSemester.addEventListener('click', openSemesterModal);
    if (dom.menuPeriods) {
      dom.menuPeriods.addEventListener('click', function () {
        openPeriodsModal();
      });
    }
    dom.menuShop.addEventListener('click', openShopModal);
    dom.menuBadges.addEventListener('click', openBadgeModal);
    dom.menuSummary.addEventListener('click', function () {
      openSummaryModal('yesterday');
    });
    dom.menuClearAll.addEventListener('click', handleClearAll);

    // 分享弹窗事件
    dom.btnSaveNick.addEventListener('click', function () {
      var val = dom.shareNickInput.value.trim();
      if (!val) {
        dom.shareNickError.textContent = '请先输入 1–8 个字的昵称';
        dom.shareNickError.hidden = false;
        dom.shareNickInput.focus();
        return;
      }
      TT.store.setNickname(val);
      showShareStep(false);
      showToast('昵称已保存');
    });
    dom.shareNickInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        dom.btnSaveNick.click();
      }
    });
    dom.btnEditNick.addEventListener('click', function () {
      showShareStep(true);
    });

    for (var th = 0; th < dom.posterThemeBtns.length; th++) {
      dom.posterThemeBtns[th].addEventListener('click', function () {
        selectedPosterTheme = this.getAttribute('data-theme') || 'day';
        for (var k = 0; k < dom.posterThemeBtns.length; k++) {
          dom.posterThemeBtns[k].classList.toggle('is-selected', dom.posterThemeBtns[k] === this);
        }
        renderSharePoster();
      });
    }

    dom.btnDownloadPoster.addEventListener('click', function () {
      if (TT.native && typeof TT.native.savePosterToGallery === 'function') {
        TT.native.savePosterToGallery(dom.posterCanvas, TT.store.getNickname())
          .then(function (res) {
            if (res && res.mode === 'gallery') {
              showToast('💾 海报已保存到手机相册（Pictures/课表小镇）', true);
            } else {
              showToast('海报 PNG 已开始下载');
            }
          })
          .catch(function () {
            showToast('保存海报失败，请稍后重试');
          });
      } else {
        TT.share.downloadPoster(dom.posterCanvas, TT.store.getNickname());
        showToast('海报 PNG 已开始下载');
      }
    });

    if (dom.btnSharePoster) {
      dom.btnSharePoster.addEventListener('click', function () {
        if (TT.native && typeof TT.native.sharePosterImage === 'function') {
          TT.native.sharePosterImage(dom.posterCanvas, TT.store.getNickname())
            .then(function (res) {
              if (res && res.mode === 'clipboard') {
                showToast('海报已复制到剪贴板，快去粘贴分享吧！', true);
              }
            })
            .catch(function () {});
        }
      });
    }

    if (dom.btnCopyPasscode) {
      dom.btnCopyPasscode.addEventListener('click', handleCopyPasscode);
    }
    if (dom.btnSharePasscode) {
      dom.btnSharePasscode.addEventListener('click', handleSharePasscode);
    }
    if (dom.btnShareExportIcs) {
      dom.btnShareExportIcs.addEventListener('click', handleExportICS);
    }

    // 导入课表弹窗事件
    for (var it = 0; it < dom.importTabBtns.length; it++) {
      dom.importTabBtns[it].addEventListener('click', function () {
        switchImportTab(this.getAttribute('data-import-tab') || 'file');
      });
    }
    dom.importFileInput.addEventListener('change', function () {
      if (dom.importFileInput.files && dom.importFileInput.files[0]) {
        handleImportFileSelected(dom.importFileInput.files[0]);
      }
    });
    dom.importDropzone.addEventListener('dragover', function (ev) {
      ev.preventDefault();
      dom.importDropzone.classList.add('is-dragover');
    });
    dom.importDropzone.addEventListener('dragleave', function () {
      dom.importDropzone.classList.remove('is-dragover');
    });
    dom.importDropzone.addEventListener('drop', function (ev) {
      ev.preventDefault();
      dom.importDropzone.classList.remove('is-dragover');
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]) {
        handleImportFileSelected(ev.dataTransfer.files[0]);
      }
    });
    dom.btnDownloadTemplate.addEventListener('click', function () {
      if (TT.io) TT.io.downloadCsvTemplate();
      showToast('已下载标准导入模板 (.csv)，可用 Excel 或 WPS 编辑后直接导入');
    });
    dom.btnParsePasscode.addEventListener('click', function () {
      if (!TT.io) return;
      importRequestSeq += 1;
      var res = TT.io.decodePasscode(dom.importPasscodeInput.value);
      if (!res.ok) {
        resetImportPreview();
        setImportAlert(res.error || '无法解析口令', 'error');
        return;
      }
      setImportAlert('', 'warn');
      renderImportPreview(res.courses, '「' + res.nickname + '」的分享口令', res.semester, res.periodsInfo || null, res.termHint || null);
    });
    dom.btnParseText.addEventListener('click', function () {
      if (!TT.io) return;
      importRequestSeq += 1;
      var raw = dom.importTextInput.value.trim();
      if (!raw) {
        resetImportPreview();
        setImportAlert('请先粘贴包含星期和节次的课表文字', 'error');
        return;
      }
      var list = TT.io.parseTextToCourses(raw);
      if (list.length === 0) {
        resetImportPreview();
        setImportAlert('未识别到课程行，请参考输入框内的示例格式（如：高等数学 周一 1-2节 1-18周 @教三201）', 'error');
        return;
      }
      var txtPeriodsInfo = typeof TT.io.resolveImportedPeriods === 'function'
        ? TT.io.resolveImportedPeriods(null, list)
        : null;
      var txtTermHint = typeof TT.io.detectAcademicTermHint === 'function'
        ? TT.io.detectAcademicTermHint(raw, '')
        : null;
      setImportAlert('', 'warn');
      renderImportPreview(list, '文本内容', null, txtPeriodsInfo, txtTermHint);
    });
    if (dom.btnImportTermMore) {
      dom.btnImportTermMore.addEventListener('click', function () {
        if (!TT.pickers || typeof TT.pickers.openGradeTermPicker !== 'function') return;
        TT.pickers.openGradeTermPicker({
          title: '🎓 选择大五或研究生学期',
          onlyGroup: 'more',
          selectedKey: importSelectedTermKey,
          highlightHalf: importParsedTermHint ? importParsedTermHint.half : 0,
          onSelect: function (item) {
            selectImportTermKey(item.key);
          }
        });
      });
    }
    if (dom.btnImportExistingTerm) {
      dom.btnImportExistingTerm.addEventListener('click', function () {
        if (!TT.pickers || typeof TT.pickers.openGradeTermPicker !== 'function') return;
        TT.pickers.openGradeTermPicker({
          title: '🎓 为原有课表选择对应年级',
          subtitle: '原有课表将完整保留并按日期与新课表无缝衔接。',
          selectedKey: importExistingTermKey,
          excludeKey: importSelectedTermKey,
          showSavedTags: false,
          onSelect: function (item) {
            importExistingTermKey = item.key;
            updateImportTermRelationUI();
          }
        });
      });
    }
    if (dom.btnImportNewStart) {
      dom.btnImportNewStart.addEventListener('click', function () {
        if (!TT.pickers) return;
        TT.pickers.openDatePicker({
          title: '📅 选择该学期开学第一周日期',
          value: importNewStartDate,
          alignToMondayHint: true,
          onSelect: function (dateStr) {
            importNewStartDate = TT.store.sanitizeSemester({ startDate: dateStr, totalWeeks: 20 }).startDate;
            updateImportTermRelationUI();
          }
        });
      });
    }
    dom.importCheckAll.addEventListener('change', function () {
      var checked = dom.importCheckAll.checked;
      var boxes = dom.importPreviewList.querySelectorAll('input[type="checkbox"]');
      for (var b = 0; b < boxes.length; b++) {
        boxes[b].checked = checked;
        importCheckedFlags[b] = checked;
      }
      updateImportConfirmButton();
    });
    dom.btnConfirmImport.addEventListener('click', function () {
      var selected = [];
      for (var s = 0; s < importParsedCourses.length; s++) {
        if (importCheckedFlags[s]) selected.push(importParsedCourses[s]);
      }
      if (selected.length === 0) return;
      var termItem = getSelectedImportTermItem();
      if (!termItem) {
        showToast('请先选择这份课表对应的年级学期（如大一上、大二下…）');
        return;
      }

      var savedTerms = TT.store.getTerms();
      var existingTarget = null;
      for (var ti = 0; ti < savedTerms.length; ti++) {
        if (savedTerms[ti].termKey === termItem.key) {
          existingTarget = savedTerms[ti];
          break;
        }
      }

      var modeRadio = document.querySelector('input[name="importMode"]:checked');
      var mode = existingTarget && modeRadio ? modeRadio.value : 'replace';
      var activateRadio = document.querySelector('input[name="importActivate"]:checked');
      var shouldActivate = Boolean(
        !dom.importActivateRow ||
        dom.importActivateRow.hidden ||
        (activateRadio && activateRadio.value === 'switch')
      );
      var shouldSyncSem = Boolean(importParsedSemester && dom.importSyncSemester && dom.importSyncSemester.checked);
      var shouldSyncPeriods = Boolean(importParsedPeriods && dom.importSyncPeriods && dom.importSyncPeriods.checked);
      var targetSemObj = null;
      if (shouldSyncSem && importParsedSemester) {
        targetSemObj = importParsedSemester;
      } else if (!existingTarget && importNewStartDate) {
        targetSemObj = {
          startDate: importNewStartDate,
          totalWeeks: (TT.store.getSemester() && TT.store.getSemester().totalWeeks) || 20
        };
      }

      function doImport() {
        var prevBadgesImp = snapshotBadges();
        var res = TT.store.importCoursesToTerm(selected, {
          targetTermKey: termItem.key,
          targetLabel: termItem.label,
          existingTermKey: importExistingTermKey || '',
          mode: mode,
          semester: targetSemObj,
          syncSemester: shouldSyncSem,
          academicHint: importParsedTermHint,
          periods: shouldSyncPeriods ? importParsedPeriods.periods : null,
          activateTarget: shouldActivate
        });
        closeImportModal();
        if (res.switchedToTarget) {
          viewingWeek = null;
        }
        updateBadgeMenuLabel();
        updateHeaderItemsBadge();
        syncNativeRemindersQuietly();
        renderApp({ snapWalker: true });

        var periodSuffix = res.periodsSynced ? '，并同步节次作息' : '';
        if (res.isNewTerm && !res.switchedToTarget) {
          showToast(
            '🎉 已独立存档「' + termItem.label + '」（' + res.addedCount + ' 个时段' + periodSuffix + '），原「' + res.activeTerm.label + '」不受影响，点顶部学期随时切换！',
            true
          );
        } else if (res.addedCount === 0 && res.skippedCount > 0) {
          showToast(
            res.periodsSynced
              ? '⏰ 「' + termItem.label + '」已同步节次作息时间（所选 ' + res.skippedCount + ' 个时段已存在）'
              : '「' + termItem.label + '」所选 ' + res.skippedCount + ' 个时段已存在，未重复导入',
            res.periodsSynced
          );
        } else if (res.skippedCount > 0) {
          showToast('🎉 已导入「' + termItem.label + '」' + res.addedCount + ' 个时段（跳过 ' + res.skippedCount + ' 个重复项' + periodSuffix + '）', true);
        } else {
          showToast('🎉 成功导入「' + termItem.label + '」' + res.addedCount + ' 个课程时段' + periodSuffix + '！', true);
        }
        checkAndCelebrateBadges(prevBadgesImp, 1600);
      }

      if (existingTarget && mode === 'replace' && existingTarget.slotCount > 0) {
        openConfirm({
          title: '覆盖「' + termItem.label + '」课表',
          message: '覆盖导入将替换「' + termItem.label + '」当前的 ' + existingTarget.slotCount + ' 个时段并重置该学期打卡记录（其他学期不受影响），确定继续吗？',
          confirmText: '确认覆盖导入',
          danger: true,
          onConfirm: doImport
        });
      } else {
        doImport();
      }
    });
    dom.importCloseIcon.addEventListener('click', closeImportModal);
    dom.importCloseBtn.addEventListener('click', closeImportModal);
    dom.importModal.addEventListener('click', function (ev) {
      if (ev.target === dom.importModal) closeImportModal();
    });

    // 学期周次设置弹窗事件（点击弹出与软件风格统一的年级、日历与总周数宫格）
    if (dom.btnSemesterGradePicker) {
      dom.btnSemesterGradePicker.addEventListener('click', function () {
        if (!TT.pickers || typeof TT.pickers.openGradeTermPicker !== 'function') return;
        TT.pickers.openGradeTermPicker({
          title: '🎓 选择当前学期对应年级',
          selectedKey: dom.semesterGradeInput ? dom.semesterGradeInput.value : '',
          onSelect: function (item) {
            if (dom.semesterGradeInput) dom.semesterGradeInput.value = item.key;
            updateSemesterPreview();
          }
        });
      });
    }
    if (dom.btnSemesterStartPicker) {
      dom.btnSemesterStartPicker.addEventListener('click', function () {
        if (!TT.pickers) return;
        TT.pickers.openDatePicker({
          title: '📅 选择开学第一周日期',
          value: dom.semesterStartInput.value,
          alignToMondayHint: true,
          onSelect: function (dateStr) {
            dom.semesterStartInput.value = dateStr;
            updateSemesterPreview();
          }
        });
      });
    }
    if (dom.btnSemesterWeeksPicker) {
      dom.btnSemesterWeeksPicker.addEventListener('click', function () {
        if (!TT.pickers) return;
        var opts = [];
        for (var w = 1; w <= 30; w++) {
          opts.push({ value: w, label: w + '周' });
        }
        TT.pickers.openOptionPicker({
          title: '🗓️ 选择本学期总周数',
          options: opts,
          selectedValue: parseInt(dom.semesterWeeksSelect.value, 10) || 20,
          columns: 5,
          onSelect: function (val) {
            dom.semesterWeeksSelect.value = String(val);
            updateSemesterPreview();
          }
        });
      });
    }
    dom.semesterForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var startVal = dom.semesterStartInput.value;
      var totalW = parseInt(dom.semesterWeeksSelect.value, 10) || 20;
      var gradeKey = dom.semesterGradeInput ? dom.semesterGradeInput.value : '';
      if (!startVal) {
        showToast('请选择开学第一周的日期');
        return;
      }
      var res = TT.store.setActiveTermMeta({
        termKey: gradeKey,
        startDate: startVal,
        totalWeeks: totalW
      });
      if (!res || !res.ok) {
        showToast((res && res.error) || '保存学期设置失败');
        return;
      }
      var saved = res.term.semester;
      viewingWeek = TT.store.getSemesterWeek(getEffectiveNow(), saved).weekNum;
      closeSemesterModal();
      syncNativeRemindersQuietly();
      renderApp();
      showToast('已更新「' + res.term.label + '」设置：开学周一 ' + saved.startDate + '，当前第 ' + viewingWeek + ' 周');
    });
    dom.semesterCloseIcon.addEventListener('click', closeSemesterModal);
    dom.semesterCancelBtn.addEventListener('click', closeSemesterModal);
    dom.semesterModal.addEventListener('click', function (ev) {
      if (ev.target === dom.semesterModal) closeSemesterModal();
    });

    // 节次作息时间弹窗事件
    if (dom.periodsForm) {
      dom.periodsForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var res = TT.store.setPeriods(draftPeriods);
        if (!res.ok) {
          showPeriodsError(res.error || '请检查每节次上下课时间是否按顺序递增');
          if (TT.native) TT.native.haptic('warning');
          return;
        }
        closePeriodsModal();
        syncNativeRemindersQuietly();
        renderApp({ snapWalker: false });
        if (TT.native) TT.native.haptic('success');
        showToast('⏰ 节次作息时间已更新', true);
      });
    }
    if (dom.periodsResetBtn) {
      dom.periodsResetBtn.addEventListener('click', function () {
        if (TT.native) TT.native.haptic('selection');
        draftPeriods = TT.store.getDefaultPeriods();
        renderPeriodsEditor(0);
        showToast('已恢复默认作息，点击「保存作息」生效');
      });
    }
    if (dom.periodsCloseIcon) dom.periodsCloseIcon.addEventListener('click', closePeriodsModal);
    if (dom.periodsCancelBtn) dom.periodsCancelBtn.addEventListener('click', closePeriodsModal);
    if (dom.periodsModal) {
      dom.periodsModal.addEventListener('click', function (ev) {
        if (ev.target === dom.periodsModal) closePeriodsModal();
      });
    }

    dom.shareCloseIcon.addEventListener('click', closeShareModal);
    dom.shareCloseBtn.addEventListener('click', closeShareModal);
    dom.shareModal.addEventListener('click', function (ev) {
      if (ev.target === dom.shareModal) closeShareModal();
    });

    for (var i = 0; i < dom.tabBtns.length; i++) {
      dom.tabBtns[i].addEventListener('click', function () {
        setView(this.getAttribute('data-view'));
      });
    }

    document.addEventListener('click', function (ev) {
      if (!dom.moreMenu.hidden && !dom.moreMenuWrap.contains(ev.target)) {
        closeMoreMenu();
      }
    });

    // 图书馆正计时自习事件
    dom.btnStartFocus.addEventListener('click', function () {
      TT.campus.startStudy();
      refreshStudyUI();
      showToast('📚 开始正向计时专注，小人已在图书馆就座');
    });

    dom.btnToggleBreak.addEventListener('click', function () {
      var next = TT.campus.toggleBreak();
      refreshStudyUI();
      if (next && next.state === 'break') {
        showToast('☕ 已暂停专注并开始休息计时，随时可继续专注');
      } else {
        showToast('📚 已恢复专注，继续累计本次专注时长');
      }
    });

    dom.btnFinishStudy.addEventListener('click', function () {
      var prevBadgesStudy = snapshotBadges();
      var res = TT.campus.finishStudy(getEffectiveNow());
      refreshStudyUI();
      updateCoinDisplays();
      if (dom.shopModal && !dom.shopModal.hidden) renderShopGrid();
      if (!res.recorded) {
        showToast('专注时长不足 1 分钟，本次未计入自习记录');
      } else if (res.capped && res.coinsEarned === 0) {
        showToast('📚 已记录 ' + res.minutes + ' 分钟自习！当前金币已达上限 (99999)', true);
      } else if (res.capped) {
        showToast('🎉 完成 ' + res.minutes + ' 分钟专注！获得 ' + res.coinsEarned + ' 枚金币（已达上限）', true);
      } else if (res.coinsEarned > 0) {
        showToast('🎉 完成 ' + res.minutes + ' 分钟图书馆专注！获得 ' + res.coinsEarned + ' 枚金币 💰', true);
      } else {
        showToast('📚 已记录 ' + res.minutes + ' 分钟图书馆专注（满 5 分钟可得 1 金币）');
      }
      if (res.recorded) checkAndCelebrateBadges(prevBadgesStudy, 1500);
    });

    dom.btnCancelStudy.addEventListener('click', function () {
      TT.campus.cancelStudy();
      refreshStudyUI();
      showToast('已放弃本次专注记录');
    });

    dom.libraryCloseIcon.addEventListener('click', closeLibraryModal);
    dom.libraryCloseBtn.addEventListener('click', closeLibraryModal);
    dom.libraryModal.addEventListener('click', function (ev) {
      if (ev.target === dom.libraryModal) closeLibraryModal();
    });

    // 操场校园跑弹窗事件
    for (var rc = 0; rc < dom.runChipBtns.length; rc++) {
      dom.runChipBtns[rc].addEventListener('click', function () {
        dom.runKmInput.value = this.getAttribute('data-km') || '';
        dom.runFormError.hidden = true;
        dom.runKmInput.focus();
      });
    }
    dom.runForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var prevBadgesRun = snapshotBadges();
      var res = TT.campus.logTodayRun(dom.runKmInput.value, getEffectiveNow());
      if (!res.ok) {
        dom.runFormError.textContent = res.reason;
        dom.runFormError.hidden = false;
        dom.runKmInput.focus();
        return;
      }
      dom.runKmInput.value = '';
      renderPlaygroundModalBody();
      if (TT.native) TT.native.haptic('success');
      showToast('🏃 已记录今日校园跑 ' + res.record.km.toFixed(2) + ' 公里！本学期累计第 ' + res.stats.count + ' 次', true);
      checkAndCelebrateBadges(prevBadgesRun, 1500);
    });
    dom.playgroundCloseIcon.addEventListener('click', closePlaygroundModal);
    dom.playgroundCloseBtn.addEventListener('click', closePlaygroundModal);
    dom.playgroundModal.addEventListener('click', function (ev) {
      if (ev.target === dom.playgroundModal) closePlaygroundModal();
    });

    // 商店与已放置装饰事件
    dom.shopCloseIcon.addEventListener('click', closeShopModal);
    dom.shopCloseBtn.addEventListener('click', closeShopModal);
    dom.shopModal.addEventListener('click', function (ev) {
      if (ev.target === dom.shopModal) closeShopModal();
    });

    dom.decoCloseIcon.addEventListener('click', closeDecoModal);
    dom.decoModal.addEventListener('click', function (ev) {
      if (ev.target === dom.decoModal) closeDecoModal();
    });
    dom.btnMoveDeco.addEventListener('click', function () {
      if (!activeDeco) return;
      var target = activeDeco;
      closeDecoModal();
      startPlacingMode({ kind: 'move', type: target.type, decoId: target.id, preview: null });
      showToast('点击新空地移动装饰');
    });
    dom.btnRecycleDeco.addEventListener('click', function () {
      if (!activeDeco) return;
      var res = TT.campus.recycleDecoration(activeDeco.id);
      closeDecoModal();
      if (res.ok) {
        updateCoinDisplays();
        drawTownFrame();
        var itemName = res.item ? res.item.name : '装饰';
        if (res.capped && res.refunded === 0) {
          showToast('已回收「' + itemName + '」（金币已达 99999 上限，未再增加）');
        } else if (res.capped) {
          showToast('已回收「' + itemName + '」，返还 ' + res.refunded + ' 金币（已达 99999 上限）');
        } else {
          showToast('已回收「' + itemName + '」，返还 ' + res.refunded + ' 金币 💰');
        }
      }
    });

    // 食堂转盘事件
    dom.btnSpinWheel.addEventListener('click', spinCanteenWheel);
    dom.btnAddCanteen.addEventListener('click', function () {
      if (wheelSpinning) {
        showToast('转盘正在旋转中，请稍候再编辑菜单');
        return;
      }
      var val = dom.canteenNewInput.value.trim();
      if (!val) {
        showToast('请输入菜品名称');
        return;
      }
      var list = TT.store.getCanteenOptions();
      if (list.indexOf(val) !== -1) {
        showToast('菜单里已经有「' + val + '」啦');
        return;
      }
      list.push(val);
      var updated = TT.store.setCanteenOptions(list);
      dom.canteenNewInput.value = '';
      renderCanteenChips();
      TT.campus.drawCanteenWheel(dom.canteenWheelCanvas, updated, wheelAngle);
      showToast('已添加「' + val + '」到食堂菜单');
    });
    dom.canteenNewInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        dom.btnAddCanteen.click();
      }
    });
    dom.btnResetCanteen.addEventListener('click', function () {
      if (wheelSpinning) {
        showToast('转盘正在旋转中，请稍候再编辑菜单');
        return;
      }
      var defaults = TT.store.getDefaultCanteenOptions();
      TT.store.setCanteenOptions(defaults);
      renderCanteenChips();
      TT.campus.drawCanteenWheel(dom.canteenWheelCanvas, defaults, wheelAngle);
      showToast('已恢复默认 8 道食堂菜品');
    });
    dom.canteenCloseIcon.addEventListener('click', closeCanteenModal);
    dom.canteenCloseBtn.addEventListener('click', closeCanteenModal);
    dom.canteenModal.addEventListener('click', function (ev) {
      if (ev.target === dom.canteenModal) closeCanteenModal();
    });

    // 多周期小结、徽章、建筑与确认弹窗事件
    for (var sp = 0; sp < dom.summaryPeriodBtns.length; sp++) {
      dom.summaryPeriodBtns[sp].addEventListener('click', function () {
        renderSummaryPeriod(this.getAttribute('data-summary-period') || 'yesterday');
      });
    }
    dom.summaryCloseIcon.addEventListener('click', closeSummaryModal);
    dom.summaryCloseBtn.addEventListener('click', closeSummaryModal);
    dom.summaryModal.addEventListener('click', function (ev) {
      if (ev.target === dom.summaryModal) closeSummaryModal();
    });

    if (dom.badgeFilterBtns) {
      for (var bf = 0; bf < dom.badgeFilterBtns.length; bf++) {
        dom.badgeFilterBtns[bf].addEventListener('click', function () {
          activeBadgeFilter = this.getAttribute('data-badge-filter') || 'all';
          if (TT.native) TT.native.haptic('selection');
          renderBadgeWall();
        });
      }
    }
    dom.badgeCloseIcon.addEventListener('click', closeBadgeModal);
    dom.badgeCloseBtn.addEventListener('click', closeBadgeModal);
    dom.badgeModal.addEventListener('click', function (ev) {
      if (ev.target === dom.badgeModal) closeBadgeModal();
    });

    dom.buildingCloseIcon.addEventListener('click', closeBuildingModal);
    dom.buildingCloseBtn.addEventListener('click', closeBuildingModal);
    dom.buildingModal.addEventListener('click', function (ev) {
      if (ev.target === dom.buildingModal) closeBuildingModal();
    });

    dom.confirmCancel.addEventListener('click', closeConfirm);
    dom.confirmClose.addEventListener('click', closeConfirm);
    dom.confirmOk.addEventListener('click', function () {
      // 防误触：弹窗刚弹出的 350ms 内屏蔽误穿透点击
      if (Date.now() - confirmOpenedAt < 350) return;
      var fn = confirmCallback;
      closeConfirm();
      if (fn) fn();
    });
    dom.confirmModal.addEventListener('click', function (ev) {
      if (ev.target === dom.confirmModal) closeConfirm();
    });

    // 多标签页存储同步：另一标签页改动课表/打卡/金币后自动刷新内存态
    window.addEventListener('storage', function (ev) {
      if (ev.key && ev.key !== TT.store.STORAGE_KEY) return;
      TT.store.load();
      updateBadgeMenuLabel();
      updateHeaderItemsBadge();
      updateCoinDisplays();
      refreshStudyUI();
      renderApp({ snapWalker: true });
      if (dom.itemsModal && !dom.itemsModal.hidden) renderItemsModal();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopTownLoop();
      } else {
        refreshStudyUI();
        updateHeaderItemsBadge();
        syncNativeItemReminders(false);
        if (currentView === 'town' && activeTownCanvas) {
          refreshTimeStatus({ snap: false });
          startTownLoop();
        } else if ((currentView === 'today' || currentView === 'week') && !getTopOpenModal()) {
          renderApp({ snapWalker: false });
        } else if (dom.itemsModal && !dom.itemsModal.hidden && (!dom.itemEditorModal || dom.itemEditorModal.hidden)) {
          renderItemsModal();
        }
      }
    });

    window.addEventListener('resize', function () {
      if (currentView !== 'town' || !activeTownCanvas) return;
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        if (currentView === 'town' && activeTownCanvas) {
          drawTownFrame();
        }
      }, 80);
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Tab') {
        var topModal = getTopOpenModal();
        if (topModal) {
          trapFocusInModal(topModal, ev);
        }
        return;
      }
      if (ev.key !== 'Escape') return;
      if (TT.pickers && TT.pickers.isOpen()) {
        TT.pickers.closeTop();
        return;
      }
      var top = getTopOpenModal();
      if (top) {
        closeModalByElement(top);
      } else if (placingMode) {
        cancelPlacingMode();
      } else if (!dom.moreMenu.hidden) {
        closeMoreMenu();
      }
    });

    // Android 原生返回键 / 侧滑返回拦截
    if (TT.native && typeof TT.native.registerBackButton === 'function') {
      TT.native.registerBackButton(function () {
        if (TT.pickers && TT.pickers.isOpen()) {
          TT.pickers.closeTop();
          return true;
        }
        var top = getTopOpenModal();
        if (top) {
          closeModalByElement(top);
          return true;
        }
        if (placingMode) {
          cancelPlacingMode();
          return true;
        }
        if (dom.moreMenu && !dom.moreMenu.hidden) {
          closeMoreMenu();
          return true;
        }
        if (currentView !== 'week') {
          setView('week');
          return true;
        }
        var nowMs = Date.now();
        if (nowMs - lastBackPressAt < 2000) {
          return false; // 允许退出应用
        }
        lastBackPressAt = nowMs;
        showToast('再按一次返回键退出课表小镇');
        return true;
      });
    }
  }

  function init() {
    dom.mainContent = document.getElementById('main-content');
    dom.btnOpenItems = document.getElementById('btn-open-items');
    dom.headerItemsBadge = document.getElementById('header-items-badge');
    dom.btnMoreMenu = document.getElementById('btn-more-menu');
    dom.moreMenu = document.getElementById('more-menu');
    dom.moreMenuWrap = dom.btnMoreMenu.parentNode;
    dom.menuImport = document.getElementById('menu-import');
    dom.menuShare = document.getElementById('menu-share');
    dom.menuExportIcs = document.getElementById('menu-export-ics');
    dom.menuReminders = document.getElementById('menu-reminders');
    dom.menuSemester = document.getElementById('menu-semester');
    dom.menuPeriods = document.getElementById('menu-periods');
    dom.menuShop = document.getElementById('menu-shop');
    dom.menuBadges = document.getElementById('menu-badges');
    dom.menuSummary = document.getElementById('menu-summary');
    dom.menuClearAll = document.getElementById('menu-clear-all');
    dom.viewTabBar = document.getElementById('view-tab-bar');
    dom.tabBtns = document.querySelectorAll('.tab-btn');

    dom.shareModal = document.getElementById('share-modal');
    dom.shareNicknameStep = document.getElementById('share-nickname-step');
    dom.shareMainStep = document.getElementById('share-main-step');
    dom.shareNickInput = document.getElementById('share-nick-input');
    dom.btnSaveNick = document.getElementById('btn-save-nick');
    dom.shareNickError = document.getElementById('share-nick-error');
    dom.shareCurrentNick = document.getElementById('share-current-nick');
    dom.btnEditNick = document.getElementById('btn-edit-nick');
    dom.posterThemeBtns = document.querySelectorAll('.theme-btn');
    dom.posterCanvas = document.getElementById('poster-canvas');
    dom.btnDownloadPoster = document.getElementById('btn-download-poster');
    dom.btnSharePoster = document.getElementById('btn-share-poster');
    dom.shareHideLoc = document.getElementById('share-hide-loc');
    dom.btnCopyPasscode = document.getElementById('btn-copy-passcode');
    dom.btnSharePasscode = document.getElementById('btn-share-passcode');
    dom.btnShareExportIcs = document.getElementById('btn-share-export-ics');
    dom.shareCloseIcon = document.getElementById('share-modal-close');
    dom.shareCloseBtn = document.getElementById('share-btn-close');

    dom.importModal = document.getElementById('import-modal');
    dom.importTabsWrap = document.getElementById('import-tabs');
    dom.importTabBtns = document.querySelectorAll('.import-tab-btn');
    dom.importPaneFile = document.getElementById('import-pane-file');
    dom.importPanePasscode = document.getElementById('import-pane-passcode');
    dom.importPaneText = document.getElementById('import-pane-text');
    dom.importDropzone = document.getElementById('import-dropzone');
    dom.importFileInput = document.getElementById('import-file-input');
    dom.btnDownloadTemplate = document.getElementById('btn-download-template');
    dom.importPasscodeInput = document.getElementById('import-passcode-input');
    dom.btnParsePasscode = document.getElementById('btn-parse-passcode');
    dom.importTextInput = document.getElementById('import-text-input');
    dom.btnParseText = document.getElementById('btn-parse-text');
    dom.importStatusAlert = document.getElementById('import-status-alert');
    dom.importPreviewSection = document.getElementById('import-preview-section');
    dom.importTermCard = document.getElementById('import-term-card');
    dom.importTermHintPill = document.getElementById('import-term-hint-pill');
    dom.importTermGrid = document.getElementById('import-term-grid');
    dom.btnImportTermMore = document.getElementById('btn-import-term-more');
    dom.importTermSelectedBadge = document.getElementById('import-term-selected-badge');
    dom.importTermRelationBox = document.getElementById('import-term-relation-box');
    dom.importTermRelationText = document.getElementById('import-term-relation-text');
    dom.importExistingLabelRow = document.getElementById('import-existing-label-row');
    dom.btnImportExistingTerm = document.getElementById('btn-import-existing-term');
    dom.importNewStartRow = document.getElementById('import-new-start-row');
    dom.btnImportNewStart = document.getElementById('btn-import-new-start');
    dom.importActivateRow = document.getElementById('import-activate-row');
    dom.importActivateKeepLabel = document.getElementById('import-activate-keep-label');
    dom.importActivateSwitchLabel = document.getElementById('import-activate-switch-label');
    dom.importModeBar = document.getElementById('import-mode-bar');
    dom.importModeAppendLabel = document.getElementById('import-mode-append-label');
    dom.importModeReplaceLabel = document.getElementById('import-mode-replace-label');
    dom.importPreviewTitle = document.getElementById('import-preview-title');
    dom.importCheckAll = document.getElementById('import-check-all');
    dom.importPreviewList = document.getElementById('import-preview-list');
    dom.importSyncSemWrap = document.getElementById('import-sync-sem-wrap');
    dom.importSyncSemester = document.getElementById('import-sync-semester');
    dom.importSyncSemLabel = document.getElementById('import-sync-sem-label');
    dom.importSyncPeriodsWrap = document.getElementById('import-sync-periods-wrap');
    dom.importSyncPeriods = document.getElementById('import-sync-periods');
    dom.importSyncPeriodsLabel = document.getElementById('import-sync-periods-label');
    dom.importCloseIcon = document.getElementById('import-modal-close');
    dom.importCloseBtn = document.getElementById('import-btn-close');
    dom.btnConfirmImport = document.getElementById('btn-confirm-import');

    dom.semesterModal = document.getElementById('semester-modal');
    dom.semesterForm = document.getElementById('semester-form');
    dom.semesterGradeInput = document.getElementById('semester-grade-input');
    dom.semesterGradeDisplay = document.getElementById('semester-grade-display');
    dom.btnSemesterGradePicker = document.getElementById('btn-semester-grade-picker');
    dom.semesterStartInput = document.getElementById('semester-start-input');
    dom.semesterStartDisplay = document.getElementById('semester-start-display');
    dom.btnSemesterStartPicker = document.getElementById('btn-semester-start-picker');
    dom.semesterWeeksSelect = document.getElementById('semester-weeks-select');
    dom.semesterWeeksDisplay = document.getElementById('semester-weeks-display');
    dom.btnSemesterWeeksPicker = document.getElementById('btn-semester-weeks-picker');
    dom.semesterPreviewPill = document.getElementById('semester-preview-pill');
    dom.semesterTermsSection = document.getElementById('semester-terms-section');
    dom.semesterTermsList = document.getElementById('semester-terms-list');
    dom.semesterCloseIcon = document.getElementById('semester-modal-close');
    dom.semesterCancelBtn = document.getElementById('semester-btn-cancel');

    dom.periodsModal = document.getElementById('periods-modal');
    dom.periodsForm = document.getElementById('periods-form');
    dom.periodsEditorList = document.getElementById('periods-editor-list');
    dom.periodsFormError = document.getElementById('periods-form-error');
    dom.periodsResetBtn = document.getElementById('periods-btn-reset');
    dom.periodsCloseIcon = document.getElementById('periods-modal-close');
    dom.periodsCancelBtn = document.getElementById('periods-btn-cancel');

    dom.libraryModal = document.getElementById('library-modal');
    dom.libraryCoinsPill = document.getElementById('library-coins-pill');
    dom.libraryStatsText = document.getElementById('library-stats-text');
    dom.libraryIdlePane = document.getElementById('library-idle-pane');
    dom.libraryActivePane = document.getElementById('library-active-pane');
    dom.studyModeLabel = document.getElementById('study-mode-label');
    dom.studyCountdown = document.getElementById('study-countdown');
    dom.studySubMetrics = document.getElementById('study-sub-metrics');
    dom.btnStartFocus = document.getElementById('btn-start-focus');
    dom.btnToggleBreak = document.getElementById('btn-toggle-break');
    dom.btnFinishStudy = document.getElementById('btn-finish-study');
    dom.btnCancelStudy = document.getElementById('btn-cancel-study');
    dom.libraryCloseIcon = document.getElementById('library-modal-close');
    dom.libraryCloseBtn = document.getElementById('library-btn-close');

    dom.playgroundModal = document.getElementById('playground-modal');
    dom.runSemesterRange = document.getElementById('run-semester-range');
    dom.runSemesterCount = document.getElementById('run-semester-count');
    dom.runSemesterKm = document.getElementById('run-semester-km');
    dom.runForm = document.getElementById('run-form');
    dom.runKmInput = document.getElementById('run-km-input');
    dom.runChipBtns = document.querySelectorAll('.run-chip-btn');
    dom.runFormError = document.getElementById('run-form-error');
    dom.runHistoryList = document.getElementById('run-history-list');
    dom.playgroundCloseIcon = document.getElementById('playground-modal-close');
    dom.playgroundCloseBtn = document.getElementById('playground-btn-close');

    dom.shopModal = document.getElementById('shop-modal');
    dom.shopCoinsPill = document.getElementById('shop-coins-pill');
    dom.shopGrid = document.getElementById('shop-grid');
    dom.shopCloseIcon = document.getElementById('shop-modal-close');
    dom.shopCloseBtn = document.getElementById('shop-btn-close');

    dom.decoModal = document.getElementById('deco-modal');
    dom.decoDetailIcon = document.getElementById('deco-detail-icon');
    dom.decoDetailName = document.getElementById('deco-detail-name');
    dom.decoDetailPrice = document.getElementById('deco-detail-price');
    dom.btnMoveDeco = document.getElementById('btn-move-deco');
    dom.btnRecycleDeco = document.getElementById('btn-recycle-deco');
    dom.decoCloseIcon = document.getElementById('deco-modal-close');

    dom.canteenModal = document.getElementById('canteen-modal');
    dom.canteenWheelCanvas = document.getElementById('canteen-wheel-canvas');
    dom.canteenResult = document.getElementById('canteen-result');
    dom.btnSpinWheel = document.getElementById('btn-spin-wheel');
    dom.canteenNewInput = document.getElementById('canteen-new-input');
    dom.btnAddCanteen = document.getElementById('btn-add-canteen');
    dom.btnResetCanteen = document.getElementById('btn-reset-canteen');
    dom.canteenChipList = document.getElementById('canteen-chip-list');
    dom.canteenCloseIcon = document.getElementById('canteen-modal-close');
    dom.canteenCloseBtn = document.getElementById('canteen-btn-close');

    dom.summaryModal = document.getElementById('summary-modal');
    dom.summaryPeriodTabs = document.getElementById('summary-period-tabs');
    dom.summaryPeriodBtns = document.querySelectorAll('[data-summary-period]');
    dom.summaryDateNote = document.getElementById('summary-date-note');
    dom.summaryAttendNum = document.getElementById('summary-attend-num');
    dom.summaryStudyNum = document.getElementById('summary-study-num');
    dom.summaryCoinsNum = document.getElementById('summary-coins-num');
    dom.summaryCoinCapNote = document.getElementById('summary-coin-cap-note');
    dom.summaryEncourage = document.getElementById('summary-encourage');
    dom.summaryCloseIcon = document.getElementById('summary-modal-close');
    dom.summaryCloseBtn = document.getElementById('summary-btn-close');

    dom.badgeModal = document.getElementById('badge-modal');
    dom.badgeSummaryPill = document.getElementById('badge-summary-pill');
    dom.badgeStarsPill = document.getElementById('badge-stars-pill');
    dom.badgeFilterBtns = document.querySelectorAll('[data-badge-filter]');
    dom.badgeGrid = document.getElementById('badge-grid');
    dom.badgeCloseIcon = document.getElementById('badge-modal-close');
    dom.badgeCloseBtn = document.getElementById('badge-btn-close');

    dom.buildingModal = document.getElementById('building-modal');
    dom.buildingTitle = document.getElementById('building-modal-title');
    dom.buildingColorDot = document.getElementById('building-color-dot');
    dom.buildingLevelBadge = document.getElementById('building-level-badge');
    dom.buildingSizeBadge = document.getElementById('building-size-badge');
    dom.buildingPeriodsBadge = document.getElementById('building-periods-badge');
    dom.buildingCreditsBadge = document.getElementById('building-credits-badge');
    dom.buildingTeacherBlock = document.getElementById('building-teacher-block');
    dom.buildingTeacher = document.getElementById('building-teacher');
    dom.buildingGrowthText = document.getElementById('building-growth-text');
    dom.buildingAttendText = document.getElementById('building-attend-text');
    dom.buildingGrowthFill = document.getElementById('building-growth-fill');
    dom.buildingWeedNote = document.getElementById('building-weed-note');
    dom.buildingLocation = document.getElementById('building-location');
    dom.buildingScheduleList = document.getElementById('building-schedule-list');
    dom.buildingCloseIcon = document.getElementById('building-modal-close');
    dom.buildingCloseBtn = document.getElementById('building-btn-close');

    dom.confirmModal = document.getElementById('confirm-modal');
    dom.confirmTitle = document.getElementById('confirm-title');
    dom.confirmMessage = document.getElementById('confirm-message');
    dom.confirmOk = document.getElementById('confirm-ok');
    dom.confirmCancel = document.getElementById('confirm-cancel');
    dom.confirmClose = document.getElementById('confirm-close');
    dom.toast = document.getElementById('toast');

    dom.itemsModal = document.getElementById('items-modal');
    dom.itemsTermPill = document.getElementById('items-term-pill');
    dom.itemsTabs = document.getElementById('items-tabs');
    dom.itemsTabBtns = document.querySelectorAll('.items-tab-btn');
    dom.itemsSortBar = document.getElementById('items-sort-bar');
    dom.itemsScopeNote = document.getElementById('items-scope-note');
    dom.itemsListWrap = document.getElementById('items-list-wrap');
    dom.itemsCompletedSection = document.getElementById('items-completed-section');
    dom.itemsCompletedToggle = document.getElementById('items-completed-toggle');
    dom.itemsCompletedArrow = document.getElementById('items-completed-arrow');
    dom.itemsCompletedLabel = document.getElementById('items-completed-label');
    dom.itemsCompletedList = document.getElementById('items-completed-list');
    dom.btnItemsCreate = document.getElementById('btn-items-create');
    dom.itemsCloseIcon = document.getElementById('items-modal-close');
    dom.itemsCloseBtn = document.getElementById('items-btn-close');

    dom.quickNoteModal = document.getElementById('quick-note-modal');
    dom.quickNoteCoursePill = document.getElementById('quick-note-course-pill');
    dom.btnPickHomework = document.getElementById('btn-pick-homework');
    dom.btnPickNote = document.getElementById('btn-pick-note');
    dom.quickNoteClose = document.getElementById('quick-note-close');
    dom.quickNoteCancel = document.getElementById('quick-note-cancel');

    dom.itemEditorModal = document.getElementById('item-editor-modal');
    dom.itemEditorTitle = document.getElementById('item-editor-title');
    dom.itemEditorForm = document.getElementById('item-editor-form');
    dom.itemCourseField = document.getElementById('item-course-field');
    dom.btnItemCoursePicker = document.getElementById('btn-item-course-picker');
    dom.itemCourseDot = document.getElementById('item-course-dot');
    dom.itemCourseDisplay = document.getElementById('item-course-display');
    dom.itemContentLabel = document.getElementById('item-content-label');
    dom.itemContentInput = document.getElementById('item-content-input');
    dom.itemDueSection = document.getElementById('item-due-section');
    dom.itemDueChips = document.querySelectorAll('.item-due-chip');
    dom.btnItemDueDate = document.getElementById('btn-item-due-date');
    dom.itemDueDateDisplay = document.getElementById('item-due-date-display');
    dom.btnItemDueTime = document.getElementById('btn-item-due-time');
    dom.itemDueTimeDisplay = document.getElementById('item-due-time-display');
    dom.itemDueHint = document.getElementById('item-due-hint');
    dom.itemRemindSection = document.getElementById('item-remind-section');
    dom.itemRemindToggle = document.getElementById('item-remind-toggle');
    dom.itemRemindBody = document.getElementById('item-remind-body');
    dom.itemRemChips = document.querySelectorAll('.item-rem-chip');
    dom.itemRemindersList = document.getElementById('item-reminders-list');
    dom.btnAddReminderTime = document.getElementById('btn-add-reminder-time');
    dom.itemStarsLabel = document.getElementById('item-stars-label');
    dom.itemStarsPicker = document.getElementById('item-stars-picker');
    dom.itemPinSection = document.getElementById('item-pin-section');
    dom.itemPinToday = document.getElementById('item-pin-today');
    dom.itemHwPinNote = document.getElementById('item-hw-pin-note');
    dom.itemEditorError = document.getElementById('item-editor-error');
    dom.btnItemDelete = document.getElementById('btn-item-delete');
    dom.itemEditorClose = document.getElementById('item-editor-close');
    dom.itemEditorCancel = document.getElementById('item-editor-cancel');

    // 系统状态栏明暗联动
    if (TT.native && typeof TT.native.syncStatusBar === 'function' && typeof window.matchMedia === 'function') {
      var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
      TT.native.syncStatusBar(Boolean(darkQuery.matches));
      var onSchemeChange = function (ev) { TT.native.syncStatusBar(Boolean(ev.matches)); };
      if (typeof darkQuery.addEventListener === 'function') darkQuery.addEventListener('change', onSchemeChange);
    }

    function bootAfterStorageReady() {
      TT.store.load();
      var autoHandover = typeof TT.store.resolveAutoActiveTerm === 'function'
        ? TT.store.resolveAutoActiveTerm(getEffectiveNow())
        : null;
      if (typeof TT.store.setStorageErrorHandler === 'function') {
        TT.store.setStorageErrorHandler(function () {
          showToast('本地存储空间已满或被禁用，本次改动仅暂存于内存，刷新可能丢失');
        });
      }
      initReducedMotionWatcher();
      walkerCtrl = TT.walker.createController();
      updateBadgeMenuLabel();
      updateHeaderItemsBadge();
      updateRemindersMenuLabel();
      syncViewTabsUI(currentView);

      if (TT.timetable && typeof TT.timetable.initForm === 'function') {
        var preFormBadges = [];
        var origOpenCourseModal = openCourseModal;
        openCourseModal = function (opts) {
          preFormBadges = snapshotBadges();
          origOpenCourseModal(opts);
        };
        TT.timetable.initForm({
          onChanged: function (message) {
            updateBadgeMenuLabel();
            syncNativeRemindersQuietly();
            renderApp({ snapWalker: false });
            if (message) showToast(message);
            if (preFormBadges.length > 0) {
              checkAndCelebrateBadges(preFormBadges, 1400);
              preFormBadges = [];
            }
          },
          onClose: function () {
            popOpenModal(document.getElementById('course-modal'));
            restoreFocusIfNoModal();
          },
          openConfirm: openConfirm
        });
      }

      bindGlobalEvents();
      renderApp({ snapWalker: true });
      syncNativeRemindersQuietly();

      if (TT.native && typeof TT.native.registerNotificationTap === 'function') {
        TT.native.registerNotificationTap(function (extra) {
          if (!extra || !extra.kind) return;
          if (extra.termId && TT.store && typeof TT.store.getActiveTerm === 'function') {
            var curT = TT.store.getActiveTerm();
            if (curT && curT.id !== extra.termId && typeof TT.store.switchTerm === 'function') {
              TT.store.switchTerm(extra.termId);
              viewingWeek = null;
              updateHeaderItemsBadge();
              renderApp({ snapWalker: true });
            }
          }
          if (extra.kind === 'homework' || extra.kind === 'note' || extra.kind === 'remark') {
            openItemsModal(extra.kind);
          }
        });
      }

      if (autoHandover && autoHandover.switched && autoHandover.toTerm) {
        var handMsg = autoHandover.reason === 'upcoming_after_end' && autoHandover.fromTerm
          ? '🌸 「' + autoHandover.fromTerm.label + '」已结课，已自动无缝衔接至「' + autoHandover.toTerm.label + '」课表！'
          : '🌸 新学期开启！已自动无缝衔接至「' + autoHandover.toTerm.label + '」课表！';
        showToast(handMsg, true);
      }

      if (!TT.store.isStorageAvailable()) {
        showToast('当前环境禁用本地存储，已切换为内存临时模式（刷新不会保留数据）');
      }

      // 每日首次打开若有记录则展示昨日小结（已永久移除首次新手引导）
      if (TT.campus && TT.campus.shouldShowDailySummary(TT.store.getStateSnapshot(), getEffectiveNow())) {
        openSummaryModal();
      }

      if (studyIntervalId) window.clearInterval(studyIntervalId);
      studyIntervalId = window.setInterval(function () {
        refreshStudyUI();
      }, 1000);

      if (statusIntervalId) window.clearInterval(statusIntervalId);
      lastTickDateKey = TT.growth ? TT.growth.formatDateKey(getEffectiveNow()) : '';
      statusIntervalId = window.setInterval(function () {
        if (!document.hidden) {
          var nowTick = getEffectiveNow();
          var curDateKey = TT.growth ? TT.growth.formatDateKey(nowTick) : '';
          var dateChanged = Boolean(lastTickDateKey && curDateKey && curDateKey !== lastTickDateKey);
          lastTickDateKey = curDateKey;

          if (currentView === 'town') {
            refreshTimeStatus({ snap: false });
          } else if (currentView === 'today' && !getTopOpenModal()) {
            renderApp({ snapWalker: false });
          } else if (currentView === 'week' && dateChanged && !getTopOpenModal()) {
            viewingWeek = null;
            renderApp({ snapWalker: false });
          }
          syncNativeItemReminders(false);
        }
      }, 30000);
    }

    if (TT.native && typeof TT.native.restoreBackupIfMissing === 'function') {
      TT.native.restoreBackupIfMissing().then(bootAfterStorageReady, bootAfterStorageReady);
    } else {
      bootAfterStorageReady();
    }
  }

  TT.app = {
    render: renderApp,
    setView: setView,
    getNow: getEffectiveNow,
    showToast: showToast,
    openConfirm: openConfirm,
    refreshStudyUI: refreshStudyUI
  };

  document.addEventListener('DOMContentLoaded', init);
})(window.TT = window.TT || {});
