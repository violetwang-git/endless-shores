import {
  TRANSPORT_MODES,
  formatLatLngTelemetry,
  normalizeCityName,
} from '../utils/geo.js';
import {
  searchCitiesOffline,
  searchCitiesOnline,
  mergeDeduplicatedCities,
  pickRandomHorizonDestination,
} from '../data/cities.js';
import {
  loadAllData,
  saveFootprint,
  removeFootprint,
  saveTrip,
  removeTrip,
  saveSettings,
  findDuplicateRouteFootprint,
  recalculateTripDates,
  createSnapshotNow,
  restoreSnapshotById,
  syncToGitHubGist,
  pullFromGitHubGist,
  daysBetweenDates,
  resetWithDemoData,
  clearAllUserData,
  compressImageFile,
  exportBackupJson,
  importBackupJson,
  computeAnalytics,
} from '../services/storage.js';
import {
  getCityInitial,
  sortTripsList,
  sortThisShoresList,
  sortBeyondShoresList,
} from '../utils/sorting.js';
import { generateStarlightPoster } from './PosterGenerator.js';
import { ICONS, getTransportSvg } from './icons.js';
import { ambientSound, AMBIENT_PRESETS } from '../audio/AmbientSound.js';
import { videoRecorder } from './VideoExporter.js';
import { formatUtcHours } from '../utils/astronomy.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLocalTimeFromLng(lng) {
  const offsetHours = Math.round((lng || 0) / 15);
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const local = new Date(utcMs + offsetHours * 3600000);
  const hh = String(local.getHours()).padStart(2, '0');
  const mm = String(local.getMinutes()).padStart(2, '0');
  const sign = offsetHours >= 0 ? `+${offsetHours}` : `${offsetHours}`;
  return `${hh}:${mm} (UTC${sign})`;
}

const STATUS_META = {
  arrived: { label: '此岸 · 已抵达', isBeyond: false },
  beyond: { label: '彼岸 · 向往中', isBeyond: true },
  upcoming: { label: '即将出发', isBeyond: true },
  traveling: { label: '正在旅行', isBeyond: false },
};

/**
 * 无尽的彼岸 · Endless Shores 个人旅行数字博物馆交互控制器
 */
export class AppUI {
  constructor(globe, initialData) {
    this.globe = globe;
    this.trips = initialData.trips || [];
    this.footprints = initialData.footprints || [];
    this.snapshots = initialData.snapshots || [];
    this.settings = initialData.settings || {};
    this.analytics = computeAnalytics(this.footprints, this.trips);

    this.activeTab = 'trips';
    this.selectedFootprintId = null;
    this.activeLocalTripId = null;
    this.timelineCutoffYear = null;
    this.isImmersive = false;
    this.isPureEarthMode = false;
    this.isWanderMode = false;
    this._labelPool = new Map();

    this.formTransportMode = 'flight';
    this.formStatus = 'arrived';
    this.formPhotos = [];

    this.playback = {
      active: false,
      type: null, // 'local' | 'replay'
      speed: 1.0,
      legIds: [],
      legs: [],
      currentIndex: 0,
      legProgress: 0,
      pauseTimer: 0,
      replayStops: [],
      replayIndex: 0,
      replayTimer: 0,
    };

    this._cacheElements();
    this._hydrateSvgIcons();
    this._renderTransportPicker();
    this._bindUIEvents();
    this._setupIdleFade();
    this._setupIntroCurtain();
    this._applyInitialSettings();
    this._syncAstroReadouts();
    this.refreshAll();
  }

  _cacheElements() {
    this.el = {
      statThisShore: document.getElementById('stat-this-shore'),
      statBeyondShore: document.getElementById('stat-beyond-shore'),
      statCountries: document.getElementById('stat-countries'),
      statKm: document.getElementById('stat-km'),
      transportBreakdown: document.getElementById('transport-breakdown'),
      achCountPill: document.getElementById('ach-count-pill'),
      saveStatusPill: document.getElementById('save-status-pill'),
      saveStatusText: document.getElementById('save-status-text'),

      btnWander: document.getElementById('btn-wander'),
      btnImmersive: document.getElementById('btn-immersive'),
      immersiveDock: document.getElementById('immersive-dock'),
      btnExitImmersive: document.getElementById('btn-exit-immersive'),
      immChkPure: document.getElementById('imm-chk-pure'),
      pureRotateSpeed: document.getElementById('pure-rotate-speed'),
      pureChkClouds: document.getElementById('pure-chk-clouds'),
      pureChkStars: document.getElementById('pure-chk-stars'),
      pureChkAurora: document.getElementById('pure-chk-aurora'),
      pureChkLights: document.getElementById('pure-chk-lights'),
      btnPureFullscreen: document.getElementById('btn-pure-fullscreen'),
      btnLayerPicker: document.getElementById('btn-layer-picker'),
      layerPopover: document.getElementById('layer-popover'),
      currentEditionLabel: document.getElementById('current-edition-label'),
      btnDynamicsPicker: document.getElementById('btn-dynamics-picker'),
      dynamicsPopover: document.getElementById('dynamics-popover'),
      chkRealtimeSun: document.getElementById('chk-realtime-sun'),
      sliderUtcHour: document.getElementById('slider-utc-hour'),
      astroUtcReadout: document.getElementById('astro-utc-readout'),
      chkRealtimeMonth: document.getElementById('chk-realtime-month'),
      sliderSeasonMonth: document.getElementById('slider-season-month'),
      astroMonthReadout: document.getElementById('astro-month-readout'),
      paleBlueDotQuote: document.getElementById('pale-blue-dot-quote'),
      btnOpenSettings: document.getElementById('btn-open-settings'),
      settingsDrawer: document.getElementById('settings-drawer'),
      btnCloseSettings: document.getElementById('btn-close-settings'),
      introCurtain: document.getElementById('intro-curtain'),
      btnReplayIntro: document.getElementById('btn-replay-intro'),
      cinemaSubtitleBar: document.getElementById('cinema-subtitle-bar'),
      cinemaSubMain: document.getElementById('cinema-sub-main'),
      cinemaSubMeta: document.getElementById('cinema-sub-meta'),
      btnExportVideo: document.getElementById('btn-export-video'),
      btnLocalRecord: document.getElementById('btn-local-record'),
      btnToggleGistGuide: document.getElementById('btn-toggle-gist-guide'),
      gistTokenGuide: document.getElementById('gist-token-guide'),

      pickingBanner: document.getElementById('picking-banner'),
      btnCancelPick: document.getElementById('btn-cancel-pick'),
      btnTogglePick: document.getElementById('btn-toggle-pick'),

      sliderSun: document.getElementById('slider-sun'),
      sliderBloom: document.getElementById('slider-bloom'),
      chkClouds: document.getElementById('chk-clouds'),
      chkAutoRotate: document.getElementById('chk-autorotate'),

      btnAchievements: document.getElementById('btn-achievements'),
      achievementsModal: document.getElementById('achievements-modal'),
      achievementsGrid: document.getElementById('achievements-grid'),
      btnCloseAchievements: document.getElementById('btn-close-achievements'),

      btnPoster: document.getElementById('btn-poster'),
      lightboxModal: document.getElementById('lightbox-modal'),
      lightboxTitle: document.getElementById('lightbox-title'),
      lightboxImg: document.getElementById('lightbox-img'),
      btnDownloadPoster: document.getElementById('btn-download-poster'),
      btnCloseLightbox: document.getElementById('btn-close-lightbox'),

      btnExportPrivate: document.getElementById('btn-export-private'),
      btnExportPublic: document.getElementById('btn-export-public'),
      inputImportJson: document.getElementById('input-import-json'),
      btnCreateSnapshot: document.getElementById('btn-create-snapshot'),
      snapshotsList: document.getElementById('snapshots-list'),
      inputGistToken: document.getElementById('input-gist-token'),
      inputGistId: document.getElementById('input-gist-id'),
      btnGistPush: document.getElementById('btn-gist-push'),
      btnGistPull: document.getElementById('btn-gist-pull'),
      btnLoadDemo: document.getElementById('btn-load-demo'),
      btnClearAll: document.getElementById('btn-clear-all'),

      // 局部舞台
      localStage: document.getElementById('local-trip-stage'),
      localTripTitle: document.getElementById('local-trip-title'),
      localTripMeta: document.getElementById('local-trip-meta'),
      localRouteChain: document.getElementById('local-route-chain'),
      btnLocalPlay: document.getElementById('btn-local-play'),
      btnLocalReplay: document.getElementById('btn-local-replay'),
      chkLocalFollow: document.getElementById('chk-local-follow'),
      btnExitLocal: document.getElementById('btn-exit-local'),

      localArrivalCard: document.getElementById('local-arrival-card'),
      arrivalBadgeIcon: document.getElementById('arrival-badge-icon'),
      arrivalCityTitle: document.getElementById('arrival-city-title'),
      arrivalLegSub: document.getElementById('arrival-leg-sub'),
      arrivalNoteSnippet: document.getElementById('arrival-note-snippet'),
      btnCloseArrival: document.getElementById('btn-close-arrival'),
      btnOpenArrivalDetail: document.getElementById('btn-open-arrival-detail'),

      // 仪式感幕布 & 漫游卡片
      ceremonyOverlay: document.getElementById('ceremony-overlay'),
      ceremonyDaysText: document.getElementById('ceremony-days-text'),
      ceremonyWishBox: document.getElementById('ceremony-wish-box'),
      ceremonyWishQuote: document.getElementById('ceremony-wish-quote'),
      btnCloseCeremony: document.getElementById('btn-close-ceremony'),

      wanderCard: document.getElementById('wander-card'),
      wanderPhotoWrap: document.getElementById('wander-photo-wrap'),
      wanderPhoto: document.getElementById('wander-photo'),
      wanderCity: document.getElementById('wander-city'),
      wanderDate: document.getElementById('wander-date'),
      wanderQuote: document.getElementById('wander-quote'),
      btnWanderNext: document.getElementById('btn-wander-next'),
      btnExitWander: document.getElementById('btn-exit-wander'),

      // 行程编辑弹窗
      tripModal: document.getElementById('trip-modal'),
      btnCloseTripModal: document.getElementById('btn-close-trip-modal'),
      tripEditForm: document.getElementById('trip-edit-form'),
      editTripId: document.getElementById('edit-trip-id'),
      editTripTitle: document.getElementById('edit-trip-title'),
      editTripSub: document.getElementById('edit-trip-sub'),
      editTripStart: document.getElementById('edit-trip-start'),
      editTripEnd: document.getElementById('edit-trip-end'),
      tripDateModeNote: document.getElementById('trip-date-mode-note'),
      btnRestoreAutoDates: document.getElementById('btn-restore-auto-dates'),
      btnDeleteTripOnly: document.getElementById('btn-delete-trip-only'),
      btnDeleteTripAll: document.getElementById('btn-delete-trip-all'),

      // 3D 叠加层
      cityLabelsLayer: document.getElementById('city-labels-layer'),
      floatingCarrier: document.getElementById('floating-carrier'),
      carrierIcon: document.getElementById('carrier-icon'),
      carrierRoute: document.getElementById('carrier-route'),
      carrierMeta: document.getElementById('carrier-meta'),

      // 左侧栏
      leftSidebar: document.getElementById('left-sidebar'),
      btnCollapseLeft: document.getElementById('btn-collapse-left'),
      btnNewFootprint: document.getElementById('btn-new-footprint'),
      btnRandomBeyond: document.getElementById('btn-random-beyond'),
      inputCitySearch: document.getElementById('input-city-search'),
      citySearchResults: document.getElementById('city-search-results'),
      tabCountTrips: document.getElementById('tab-count-trips'),
      tabCountThis: document.getElementById('tab-count-this'),
      tabCountBeyond: document.getElementById('tab-count-beyond'),
      selectSidebarSort: document.getElementById('select-sidebar-sort'),
      sidebarJumpStrip: document.getElementById('sidebar-jump-strip'),
      tripsList: document.getElementById('trips-list-container'),
      stopsList: document.getElementById('stops-list-container'),
      beyondList: document.getElementById('beyond-list-container'),

      // 右侧手账与表单抽屉
      rightDrawer: document.getElementById('right-drawer'),
      drawerTitle: document.getElementById('drawer-title'),
      btnCloseDrawer: document.getElementById('btn-close-drawer'),
      drawerViewMode: document.getElementById('drawer-view-mode'),
      footprintForm: document.getElementById('footprint-form'),

      formFpId: document.getElementById('form-fp-id'),
      formStatusPicker: document.getElementById('form-status-picker'),
      formTripSelect: document.getElementById('form-trip-select'),
      btnQuickNewTrip: document.getElementById('btn-quick-new-trip'),
      inlineNewTripBox: document.getElementById('inline-new-trip-box'),
      inputNewTripTitle: document.getElementById('input-new-trip-title'),
      inputNewTripSub: document.getElementById('input-new-trip-sub'),
      btnConfirmNewTrip: document.getElementById('btn-confirm-new-trip'),
      btnCancelNewTrip: document.getElementById('btn-cancel-new-trip'),

      formCity: document.getElementById('form-city'),
      formCitySuggestions: document.getElementById('form-city-suggestions'),
      formCountry: document.getElementById('form-country'),
      formRegion: document.getElementById('form-region'),
      formLat: document.getElementById('form-lat'),
      formLng: document.getElementById('form-lng'),
      transportPicker: document.getElementById('transport-mode-picker'),
      formOriginCity: document.getElementById('form-origin-city'),
      formOriginLat: document.getElementById('form-origin-lat'),
      formOriginLng: document.getElementById('form-origin-lng'),
      originSuggestions: document.getElementById('origin-city-suggestions'),
      formTransportNote: document.getElementById('form-transport-note'),
      formDate: document.getElementById('form-date'),
      formArrivalDate: document.getElementById('form-arrival-date'),
      formDepTime: document.getElementById('form-dep-time'),
      formArrTime: document.getElementById('form-arr-time'),
      dupRouteBanner: document.getElementById('dup-route-banner'),
      dupRouteMsg: document.getElementById('dup-route-msg'),
      btnDupEditExisting: document.getElementById('btn-dup-edit-existing'),
      btnDupDismiss: document.getElementById('btn-dup-dismiss'),
      formVisitCount: document.getElementById('form-visit-count'),
      formAmbientSound: document.getElementById('form-ambient-sound'),
      formSong: document.getElementById('form-song'),
      formTicket: document.getElementById('form-ticket'),
      formNotes: document.getElementById('form-notes'),
      formPhotoInput: document.getElementById('form-photo-input'),
      formPhotoPreviews: document.getElementById('form-photo-previews'),

      telemetryCoords: document.getElementById('telemetry-coords'),
      telemetryCountry: document.getElementById('telemetry-country'),
      btnReplayLife: document.getElementById('btn-replay-life'),
      btnTourSpeed: document.getElementById('btn-tour-speed'),
      activeYearDisplay: document.getElementById('active-year-display'),
      timeMachineYears: document.getElementById('time-machine-years'),
      toastContainer: document.getElementById('toast-container'),
    };
  }

  _hydrateSvgIcons() {
    document.querySelectorAll('.svg-slot[data-icon]').forEach((slot) => {
      const fn = ICONS[slot.dataset.icon];
      if (fn) slot.innerHTML = fn(14);
    });
  }

  _setupIdleFade() {
    let idleTimer = null;
    const wake = () => {
      document.body.classList.remove('hud-idle');
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        const hasOpenModal =
          !this.el.rightDrawer.classList.contains('hidden') ||
          !this.el.settingsDrawer.classList.contains('hidden') ||
          !this.el.achievementsModal.classList.contains('hidden') ||
          !this.el.tripModal.classList.contains('hidden');
        if (!hasOpenModal && !this.isImmersive && !this.isWanderMode) {
          document.body.classList.add('hud-idle');
        }
      }, 4500);
    };
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('keydown', wake, { passive: true });
    wake();
  }

  _setupIntroCurtain() {
    const curtain = this.el.introCurtain;
    if (!curtain) return;
    const seen = localStorage.getItem('es_intro_seen') === '1';
    if (seen) {
      curtain.classList.add('hidden');
      return;
    }
    this._playIntroCurtain();
    curtain.addEventListener('click', () => this._dismissIntroCurtain());
  }

  _playIntroCurtain() {
    const curtain = this.el.introCurtain;
    if (!curtain) return;
    clearTimeout(this._introTimer);
    curtain.classList.remove('hidden', 'fade-out');
    this._introTimer = setTimeout(() => this._dismissIntroCurtain(), 3000);
  }

  _dismissIntroCurtain() {
    const curtain = this.el.introCurtain;
    if (!curtain || curtain.classList.contains('hidden')) return;
    clearTimeout(this._introTimer);
    localStorage.setItem('es_intro_seen', '1');
    curtain.classList.add('fade-out');
    setTimeout(() => curtain.classList.add('hidden'), 750);
  }

  _applyInitialSettings() {
    const editionNames = { splendid: '跃金', physical: '山海', political: '疆域' };
    const edition = this.settings.edition || 'splendid';
    document.querySelectorAll('.layer-opt-btn[data-edition]').forEach((b) => {
      b.classList.toggle('active', b.dataset.edition === edition);
    });
    if (this.el.currentEditionLabel) {
      this.el.currentEditionLabel.textContent = editionNames[edition] || '跃金';
    }
    this.globe.setEdition(edition);

    const bloom = this.settings.bloomStrength ?? 0.92;
    this.el.sliderBloom.value = bloom;
    this.globe.setBloomStrength(bloom);

    const sun = this.settings.sunAngle ?? 35;
    this.el.sliderSun.value = sun;
    this.globe.setSunAngle(sun);

    const clouds = this.settings.showClouds !== false;
    this.el.chkClouds.checked = clouds;
    this.globe.setCloudsVisible(clouds);

    const rot = this.settings.autoRotate !== false;
    this.el.chkAutoRotate.checked = rot;
    this.globe.setAutoRotate(rot);

    this.el.inputGistToken.value = this.settings.gistToken || '';
    this.el.inputGistId.value = this.settings.gistId || '';
  }

  _renderTransportPicker() {
    this.el.transportPicker.innerHTML = Object.values(TRANSPORT_MODES)
      .map(
        (m) => `
        <button type="button" class="transport-option-btn ${m.id === this.formTransportMode ? 'selected' : ''}" data-tmode="${m.id}">
          ${getTransportSvg(m.id, 13)}
          <span>${m.label}</span>
        </button>
      `
      )
      .join('');

    this.el.transportPicker.querySelectorAll('.transport-option-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.formTransportMode = btn.dataset.tmode;
        this.el.transportPicker.querySelectorAll('.transport-option-btn').forEach((b) => {
          b.classList.toggle('selected', b.dataset.tmode === this.formTransportMode);
        });
      });
    });
  }

  _bindUIEvents() {
    // 地球三版本图层选择器（跃金 / 山海 / 疆域）
    const editionNames = { splendid: '跃金', physical: '山海', political: '疆域' };
    if (this.el.btnLayerPicker && this.el.layerPopover) {
      this.el.btnLayerPicker.addEventListener('click', (e) => {
        e.stopPropagation();
        this.el.layerPopover.classList.toggle('hidden');
      });
    }
    document.querySelectorAll('.layer-opt-btn[data-edition]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const edition = btn.dataset.edition;
        document.querySelectorAll('.layer-opt-btn[data-edition]').forEach((b) =>
          b.classList.toggle('active', b.dataset.edition === edition)
        );
        if (this.el.currentEditionLabel) {
          this.el.currentEditionLabel.textContent = editionNames[edition] || '跃金';
        }
        this.el.layerPopover?.classList.add('hidden');
        this.settings.edition = edition;
        this.globe.setEdition(edition);
        saveSettings(this.settings);
      });
    });

    // 重播开场序幕 & Gist Token 获取指南折叠
    if (this.el.btnReplayIntro) {
      this.el.btnReplayIntro.addEventListener('click', () => {
        this.el.settingsDrawer.classList.add('hidden');
        this._playIntroCurtain();
      });
    }
    if (this.el.btnToggleGistGuide && this.el.gistTokenGuide) {
      this.el.btnToggleGistGuide.addEventListener('click', () => {
        this.el.gistTokenGuide.classList.toggle('hidden');
      });
    }

    // 导出动态演播视频（主设置菜单 & 局部演播台）
    const toggleVideoExport = () => {
      if (videoRecorder.isRecording) {
        videoRecorder.stop();
        this._syncRecordButtons(false);
        this.showToast('正在合成并导出轨迹视频...');
        return;
      }
      try {
        const canvas = this.globe.renderer.domElement;
        videoRecorder.start(canvas, (ext) => {
          this._syncRecordButtons(false);
          if (ext) {
            this.showToast(`轨迹视频已导出 (.${ext})`);
          }
        });
        this._syncRecordButtons(true);
        this.showToast('已开始录制地球轨迹视频，再次点击即可停止并下载');
      } catch (err) {
        this._syncRecordButtons(false);
        this.showToast(`视频录制启动失败: ${err.message}`);
      }
    };
    this.el.btnExportVideo?.addEventListener('click', () => {
      this.el.settingsDrawer.classList.add('hidden');
      toggleVideoExport();
    });
    this.el.btnLocalRecord?.addEventListener('click', toggleVideoExport);

    // 统一「沉浸（含纯净观星）」模式
    const setImmersive = (val) => {
      this.isImmersive = Boolean(val);
      document.body.classList.toggle('immersive-mode', this.isImmersive);
      this.el.immersiveDock?.classList.toggle('hidden', !this.isImmersive);
      if (this.isImmersive) {
        this.el.settingsDrawer.classList.add('hidden');
        this.el.rightDrawer.classList.add('hidden');
        this.el.layerPopover?.classList.add('hidden');
        this.el.dynamicsPopover?.classList.add('hidden');
        this.showToast('已进入沉浸模式 · 点击地球空白处可收起/唤醒控制栏', 2200);
      } else {
        this._setPureEarthInImmersive(false);
        this.globe.setStarsVisible(true);
        this.globe.earthModel.setCityLightsOpacity(1.0);
        this.globe.setCloudsVisible(this.settings.showClouds !== false);
        this.globe.setAutoRotateSpeed(0.42);
      }
    };
    this._setImmersive = setImmersive;
    this.el.btnImmersive.addEventListener('click', () => setImmersive(true));
    this.el.btnExitImmersive.addEventListener('click', () => setImmersive(false));

    // 浪漫「漫游」重逢模式
    this.el.btnWander.addEventListener('click', () => this.enterWanderMode());
    this.el.btnWanderNext.addEventListener('click', () => this.wanderToAnotherMemory());
    this.el.btnExitWander.addEventListener('click', () => this.exitWanderMode());

    // 统一设置抽屉
    this.el.btnOpenSettings.addEventListener('click', () => {
      this._renderSnapshotsList();
      this.el.settingsDrawer.classList.toggle('hidden');
      this.el.rightDrawer.classList.add('hidden');
    });
    this.el.btnCloseSettings.addEventListener('click', () => {
      this.el.settingsDrawer.classList.add('hidden');
    });

    this.el.sliderSun.addEventListener('input', () => {
      this.settings.sunAngle = Number(this.el.sliderSun.value);
      this.globe.setSunAngle(this.settings.sunAngle);
      saveSettings(this.settings);
    });
    this.el.sliderBloom.addEventListener('input', () => {
      this.settings.bloomStrength = Number(this.el.sliderBloom.value);
      this.globe.setBloomStrength(this.settings.bloomStrength);
      saveSettings(this.settings);
    });
    this.el.chkClouds.addEventListener('change', () => {
      this.settings.showClouds = this.el.chkClouds.checked;
      this.globe.setCloudsVisible(this.settings.showClouds);
      saveSettings(this.settings);
    });
    this.el.chkAutoRotate.addEventListener('change', () => {
      this.settings.autoRotate = this.el.chkAutoRotate.checked;
      this.globe.setAutoRotate(this.settings.autoRotate);
      saveSettings(this.settings);
    });

    // 成就与海报
    this.el.btnAchievements.addEventListener('click', () => {
      this._renderAchievementsModal();
      this.el.achievementsModal.classList.remove('hidden');
    });
    this.el.btnCloseAchievements.addEventListener('click', () => {
      this.el.achievementsModal.classList.add('hidden');
    });

    this.el.btnPoster.addEventListener('click', async () => {
      this.showToast('正在采样 HDR 星球画面并合成海报...');
      try {
        const snap = this.globe.captureCanvasDataURL();
        const posterUrl = await generateStarlightPoster(snap, this.analytics);
        this.el.lightboxTitle.textContent = '无尽的彼岸 · 星球纪念海报';
        this.el.lightboxImg.src = posterUrl;
        this.el.btnDownloadPoster.href = posterUrl;
        this.el.btnDownloadPoster.classList.remove('hidden');
        this.el.lightboxModal.classList.remove('hidden');
      } catch (err) {
        console.error(err);
        this.showToast('海报生成失败，请重试');
      }
    });
    this.el.btnCloseLightbox.addEventListener('click', () => {
      this.el.lightboxModal.classList.add('hidden');
      this.el.btnDownloadPoster.classList.add('hidden');
    });

    // 私人完整导出 / 公开脱敏导出 / 一键导入 / 历史快照 / Gist 同步
    this.el.btnExportPrivate.addEventListener('click', async () => {
      await exportBackupJson(false);
      this.showToast('已导出完整私人档案（含摄影原图与私人随笔）');
    });
    this.el.btnExportPublic.addEventListener('click', async () => {
      await exportBackupJson(true);
      this.showToast('已导出公开分享版（已脱敏坐标、未来计划与随笔）');
    });
    this.el.inputImportJson.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await importBackupJson(file);
        await this.reloadFromStorage();
        this.flashSavedStatus();
        this.showToast('档案导入成功，已写入本地库');
      } catch (err) {
        this.showToast(`导入失败: ${err.message}`);
      }
      e.target.value = '';
    });

    this.el.btnCreateSnapshot.addEventListener('click', async () => {
      await createSnapshotNow('手动存档快照');
      await this.reloadFromStorage();
      this.showToast('已创建当前版本历史快照');
    });

    this.el.btnGistPush.addEventListener('click', async () => {
      const token = this.el.inputGistToken.value.trim();
      const gid = this.el.inputGistId.value.trim();
      try {
        this.showToast('正在同步至 GitHub 私有 Gist...');
        const newId = await syncToGitHubGist(token, gid);
        this.el.inputGistId.value = newId;
        this.settings.gistToken = token;
        this.settings.gistId = newId;
        await saveSettings(this.settings);
        this.showToast(`云端同步成功 (Gist: ${newId.slice(0, 8)}...)`);
      } catch (err) {
        this.showToast(err.message);
      }
    });

    this.el.btnGistPull.addEventListener('click', async () => {
      const token = this.el.inputGistToken.value.trim();
      const gid = this.el.inputGistId.value.trim();
      try {
        this.showToast('正在从 GitHub Gist 拉取档案...');
        await pullFromGitHubGist(token, gid);
        await this.reloadFromStorage();
        this.showToast('已从云端 Gist 恢复档案');
      } catch (err) {
        this.showToast(err.message);
      }
    });

    this.el.btnLoadDemo.addEventListener('click', async () => {
      this.stopAllPlayback();
      if (this.activeLocalTripId) this.exitLocalTripStage();
      await resetWithDemoData();
      await this.reloadFromStorage();
      this.showToast('已加载精选演示档案');
    });

    this.el.btnClearAll.addEventListener('click', async () => {
      if (!confirm('确定要清空当前全部足迹与照片库吗？（建议先导出私人档案备份）')) return;
      this.stopAllPlayback();
      if (this.activeLocalTripId) this.exitLocalTripStage();
      await clearAllUserData();
      await this.reloadFromStorage();
      this.el.rightDrawer.classList.add('hidden');
      this.showToast('已清空档案，等待你的下一次出发');
    });

    // 仪式幕布关闭
    this.el.btnCloseCeremony.addEventListener('click', () => {
      this.el.ceremonyOverlay.classList.add('hidden');
    });

    // 左侧折叠与三标签
    this.el.btnCollapseLeft.addEventListener('click', () => {
      const collapsed = this.el.leftSidebar.classList.toggle('collapsed');
      this.el.btnCollapseLeft.textContent = collapsed ? '▶' : '◀';
    });

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach((b) =>
          b.classList.toggle('active', b.dataset.tab === this.activeTab)
        );
        this.el.tripsList.classList.toggle('hidden', this.activeTab !== 'trips');
        this.el.stopsList.classList.toggle('hidden', this.activeTab !== 'this');
        this.el.beyondList.classList.toggle('hidden', this.activeTab !== 'beyond');
        this._syncSortSelectorForActiveTab();
        this._renderSidebarLists();
      });
    });

    this.el.selectSidebarSort?.addEventListener('change', () => {
      const prefs = this.settings.sortPrefs || {
        trips: 'start_desc',
        this: 'pinyin_asc',
        beyond: 'added_desc',
      };
      prefs[this.activeTab] = this.el.selectSidebarSort.value;
      this.settings.sortPrefs = prefs;
      saveSettings(this.settings);
      this._renderSidebarLists();
    });

    this.el.btnDupDismiss?.addEventListener('click', () => {
      this.el.dupRouteBanner?.classList.add('hidden');
    });

    // 球面点选
    const togglePick = (forceState) => {
      const next = typeof forceState === 'boolean' ? forceState : !this.globe.pickingMode;
      this.globe.setPickingMode(next);
      this.el.pickingBanner.classList.toggle('hidden', !next);
      this.el.btnTogglePick.classList.toggle('active', next);
    };
    this._togglePickMode = togglePick;
    this.el.btnTogglePick.addEventListener('click', () => togglePick());
    this.el.btnCancelPick.addEventListener('click', () => togglePick(false));

    // 快捷键 H (沉浸) / Esc (退出与收起)
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.key === 'h' || e.key === 'H') && !isTyping) {
        setImmersive(!this.isImmersive);
      } else if (e.key === 'Escape') {
        if (this.isImmersive) setImmersive(false);
        if (this.isWanderMode) this.exitWanderMode();
        if (this.globe.pickingMode) togglePick(false);
        this.el.achievementsModal.classList.add('hidden');
        this.el.lightboxModal.classList.add('hidden');
        this.el.tripModal.classList.add('hidden');
        this.el.ceremonyOverlay.classList.add('hidden');
        this.el.settingsDrawer.classList.add('hidden');
        this.el.rightDrawer.classList.add('hidden');
        ambientSound.stop();
      }
    });

    // 邂逅随机彼岸
    this.el.btnRandomBeyond.addEventListener('click', () => {
      const dest = pickRandomHorizonDestination(this.footprints);
      if (!dest) return;
      if (this.activeLocalTripId) this.exitLocalTripStage();
      this.globe.flyToLatLng(dest.lat, dest.lng, 180);
      this.globe.markersAndArcs.triggerArrivalBurst(dest.lat, dest.lng, '#7dd3fc');
      this.openFootprintForm({
        status: 'beyond',
        shoreType: 'beyond',
        city: dest.name,
        country: dest.country,
        countryCode: dest.code || '',
        region: dest.region || '',
        lat: dest.lat,
        lng: dest.lng,
        notes: `在无穷的球面坐标中邂逅了「${dest.name}」，或许下一次远行就会从这里启程。`,
      });
    });

    // 左侧城市快速检索
    let searchTimer = null;
    this.el.inputCitySearch.addEventListener('input', () => {
      const q = this.el.inputCitySearch.value.trim();
      const offline = searchCitiesOffline(q, 8);
      const pickSearchCity = (city) => {
        this.el.inputCitySearch.value = city.name;
        this.el.citySearchResults.classList.add('hidden');
        this.globe.flyToLatLng(city.lat, city.lng, 180);
        this.openFootprintForm({
          city: city.name,
          country: city.country,
          countryCode: city.code || '',
          region: city.region || '',
          lat: city.lat,
          lng: city.lng,
          tripId: this.activeLocalTripId || '',
        });
      };
      this._renderSearchDropdown(this.el.citySearchResults, offline, pickSearchCity);

      clearTimeout(searchTimer);
      if (q.length >= 2) {
        searchTimer = setTimeout(async () => {
          const online = await searchCitiesOnline(q);
          if (online.length > 0 && this.el.inputCitySearch.value.trim() === q) {
            this._renderSearchDropdown(this.el.citySearchResults, mergeDeduplicatedCities(offline, online, 8), pickSearchCity);
          }
        }, 380);
      }
    });

    // 新增足迹 & 抽屉关闭
    this.el.btnNewFootprint.addEventListener('click', () => {
      this.openFootprintForm({
        status: this.activeTab === 'beyond' ? 'beyond' : 'arrived',
        tripId: this.activeLocalTripId || '',
      });
    });
    this.el.btnCloseDrawer.addEventListener('click', () => {
      this.el.rightDrawer.classList.add('hidden');
      ambientSound.stop();
    });

    // 表单五态选择
    this.el.formStatusPicker.querySelectorAll('.shore-btn').forEach((btn) => {
      btn.addEventListener('click', () => this._setFormStatus(btn.dataset.status));
    });

    // 表单目的地智能补全 & 经纬度逆地理识别
    let formCityTimer = null;
    const applyCityToForm = (city) => {
      this.el.formCity.value = city.name;
      if (city.country) this.el.formCountry.value = city.country;
      if (city.region) this.el.formRegion.value = city.region;
      this.el.formLat.value = city.lat;
      this.el.formLng.value = city.lng;
      this.el.formCitySuggestions.classList.add('hidden');
      this.globe.flyToLatLng(city.lat, city.lng, this.activeLocalTripId ? 55 : 185);
    };

    this.el.formCity.addEventListener('input', () => {
      const q = this.el.formCity.value.trim();
      if (!q) {
        this.el.formCitySuggestions.classList.add('hidden');
        return;
      }
      const offline = searchCitiesOffline(q, 6);
      this._renderSearchDropdown(this.el.formCitySuggestions, offline, applyCityToForm);
      clearTimeout(formCityTimer);
      if (q.length >= 2) {
        formCityTimer = setTimeout(async () => {
          const online = await searchCitiesOnline(q);
          if (online.length > 0 && this.el.formCity.value.trim() === q) {
            this._renderSearchDropdown(this.el.formCitySuggestions, mergeDeduplicatedCities(offline, online, 8), applyCityToForm);
          }
        }, 380);
      }
    });

    this.el.formCity.addEventListener('blur', () => {
      setTimeout(() => {
        const q = this.el.formCity.value.trim();
        if (!q || this.el.formLat.value.trim() || this.el.formLng.value.trim()) return;
        const exact = searchCitiesOffline(q, 1).find(
          (c) => c.name.toLowerCase() === q.toLowerCase() || c.nameEn.toLowerCase() === q.toLowerCase()
        );
        if (exact) applyCityToForm(exact);
      }, 180);
    });

    const tryAutoReverseGeocode = () => {
      const lat = parseFloat(this.el.formLat.value);
      const lng = parseFloat(this.el.formLng.value);
      if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
      const geo = this.globe.reverseGeocodeLocal(lat, lng);
      if (!this.el.formCountry.value.trim() && geo.country) this.el.formCountry.value = geo.country;
      if (!this.el.formRegion.value.trim() && geo.region) this.el.formRegion.value = geo.region;
      if (!this.el.formCity.value.trim() && geo.suggestedCity) this.el.formCity.value = geo.suggestedCity;
    };

    this.el.formLat.addEventListener('input', () => {
      const pairMatch = this.el.formLat.value.trim().match(/^\s*(-?\d+(?:\.\d+)?)\s*[,，\s]+\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (pairMatch) {
        this.el.formLat.value = pairMatch[1];
        this.el.formLng.value = pairMatch[2];
        tryAutoReverseGeocode();
      }
    });
    this.el.formLat.addEventListener('change', tryAutoReverseGeocode);
    this.el.formLng.addEventListener('change', tryAutoReverseGeocode);

    // 出发城市联网搜索
    let originTimer = null;
    this.el.formOriginCity.addEventListener('input', () => {
      const q = this.el.formOriginCity.value.trim();
      if (!q) {
        this.el.formOriginLat.value = '';
        this.el.formOriginLng.value = '';
        this.el.originSuggestions.classList.add('hidden');
        return;
      }
      const matches = searchCitiesOffline(q, 6);
      const onSelectOrigin = (city) => {
        this.el.formOriginCity.value = city.name;
        this.el.formOriginLat.value = city.lat;
        this.el.formOriginLng.value = city.lng;
        this.el.originSuggestions.classList.add('hidden');
      };
      this._renderSearchDropdown(this.el.originSuggestions, matches, onSelectOrigin);
      clearTimeout(originTimer);
      if (q.length >= 2) {
        originTimer = setTimeout(async () => {
          const online = await searchCitiesOnline(q);
          if (online.length > 0 && this.el.formOriginCity.value.trim() === q) {
            this._renderSearchDropdown(this.el.originSuggestions, mergeDeduplicatedCities(matches, online, 8), onSelectOrigin);
          }
        }, 380);
      }
    });

    // 内联新建行程 & 编辑行程弹窗
    this.el.formTripSelect.addEventListener('change', () => {
      if (this.el.formTripSelect.value && !this.el.formFpId.value) {
        this._prefillOriginFromTripLastStop(this.el.formTripSelect.value);
      }
    });
    this.el.btnQuickNewTrip.addEventListener('click', () => {
      this.el.inlineNewTripBox.classList.toggle('hidden');
      this.el.inputNewTripTitle.focus();
    });
    this.el.btnCancelNewTrip.addEventListener('click', () => {
      this.el.inlineNewTripBox.classList.add('hidden');
    });
    this.el.btnConfirmNewTrip.addEventListener('click', async () => {
      const title = this.el.inputNewTripTitle.value.trim();
      if (!title) return;
      const created = await saveTrip({
        title,
        subtitle: this.el.inputNewTripSub.value.trim(),
        startDate: this.el.formDate.value || new Date().toISOString().slice(0, 10),
      });
      this.trips.push(created);
      this._populateTripSelectOptions(created.id);
      this.el.inputNewTripTitle.value = '';
      this.el.inputNewTripSub.value = '';
      this.el.inlineNewTripBox.classList.add('hidden');
      this._renderSidebarLists();
    });

    this.el.btnCloseTripModal.addEventListener('click', () => this.el.tripModal.classList.add('hidden'));
    this.el.btnRestoreAutoDates?.addEventListener('click', async () => {
      const id = this.el.editTripId.value;
      if (!id) return;
      const updated = await recalculateTripDates(id, true);
      if (updated) {
        const idx = this.trips.findIndex((t) => t.id === updated.id);
        if (idx >= 0) this.trips[idx] = updated;
        this.el.editTripStart.value = updated.startDate || '';
        this.el.editTripEnd.value = updated.endDate || '';
        if (this.el.tripDateModeNote) {
          this.el.tripDateModeNote.textContent = '已恢复按站点自动推算';
        }
        this.refreshAll();
        this.showToast('已恢复按行程站点自动计算日期', 2000);
      }
    });
    this.el.tripEditForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = this.el.editTripId.value;
      const title = this.el.editTripTitle.value.trim();
      if (!title) return;
      const existing = this.trips.find((t) => t.id === id) || {};
      const nextStart = this.el.editTripStart.value;
      const nextEnd = this.el.editTripEnd.value;
      const datesChanged = nextStart !== (existing.startDate || '') || nextEnd !== (existing.endDate || '');
      const updated = await saveTrip({
        ...existing,
        id,
        title,
        subtitle: this.el.editTripSub.value.trim(),
        startDate: nextStart,
        endDate: nextEnd,
        manualDateLocked: existing.manualDateLocked || datesChanged,
      });
      const idx = this.trips.findIndex((t) => t.id === updated.id);
      if (idx >= 0) this.trips[idx] = updated;
      this.el.tripModal.classList.add('hidden');
      this.refreshAll();
      this.flashSavedStatus();
    });
    this.el.btnDeleteTripOnly.addEventListener('click', () => this._handleDeleteTrip(this.el.editTripId.value, false));
    this.el.btnDeleteTripAll.addEventListener('click', () => this._handleDeleteTrip(this.el.editTripId.value, true));

    // 多图上传
    this.el.formPhotoInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      this.showToast(`正在处理 ${files.length} 张影像存入媒体库...`);
      for (const f of files) {
        try {
          const compressed = await compressImageFile(f);
          this.formPhotos.push(compressed);
        } catch (err) {
          console.warn(err);
        }
      }
      this._renderFormPhotoPreviews();
      e.target.value = '';
    });

    this.el.footprintForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await this._handleFormSubmit();
    });

    // 局部舞台控制
    this.el.btnLocalPlay.addEventListener('click', () => {
      if (this.playback.active && this.playback.type === 'local') this.pausePlayback();
      else this.startLocalTripPlayback(false);
    });
    this.el.btnLocalReplay.addEventListener('click', () => this.startLocalTripPlayback(true));
    this.el.chkLocalFollow?.addEventListener('change', () => {
      this.globe.setFollowEnabled(this.el.chkLocalFollow.checked);
    });
    this.el.btnExitLocal.addEventListener('click', () => this.exitLocalTripStage());
    this.el.btnCloseArrival.addEventListener('click', () => this.el.localArrivalCard.classList.add('hidden'));
    this.el.btnOpenArrivalDetail.addEventListener('click', () => {
      if (this.selectedFootprintId) this.focusAndOpenFootprint(this.selectedFootprintId, false);
    });

    // Time Machine Replay my life & 倍速
    this.el.btnReplayLife.addEventListener('click', () => {
      if (this.playback.active && this.playback.type === 'replay') {
        this.stopAllPlayback();
      } else {
        this.startReplayMyLife();
      }
    });
    this.el.btnTourSpeed.addEventListener('click', () => {
      const speeds = [1.0, 1.8, 0.6];
      const next = speeds[(speeds.indexOf(this.playback.speed) + 1) % speeds.length];
      this.playback.speed = next;
      this.el.btnTourSpeed.textContent = `${next.toFixed(1)}x`;
    });

    // 手机端底部快捷操作坞绑定
    document.querySelectorAll('.mobile-dock-btn[data-mobile-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.dataset.mobilePanel;
        const isAlreadyOpen = this.el.leftSidebar.classList.contains('mobile-open') && this.activeTab === targetTab;
        this.el.rightDrawer.classList.add('hidden');
        this.el.settingsDrawer.classList.add('hidden');
        if (isAlreadyOpen) {
          this.el.leftSidebar.classList.remove('mobile-open');
          btn.classList.remove('active');
        } else {
          this.el.leftSidebar.classList.add('mobile-open');
          document.querySelectorAll('.mobile-dock-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const tabBtn = document.querySelector(`.tab-btn[data-tab="${targetTab}"]`);
          if (tabBtn) tabBtn.click();
        }
      });
    });

    const btnMobileAdd = document.getElementById('btn-mobile-add');
    if (btnMobileAdd) {
      btnMobileAdd.addEventListener('click', () => {
        this.el.leftSidebar.classList.remove('mobile-open');
        this.openFootprintForm({ status: 'arrived' });
      });
    }

    // 点击外部收起下拉
    document.addEventListener('click', (e) => {
      if (!this.el.citySearchResults.contains(e.target) && e.target !== this.el.inputCitySearch) {
        this.el.citySearchResults.classList.add('hidden');
      }
      if (!this.el.originSuggestions.contains(e.target) && e.target !== this.el.formOriginCity) {
        this.el.originSuggestions.classList.add('hidden');
      }
      if (!this.el.formCitySuggestions.contains(e.target) && e.target !== this.el.formCity) {
        this.el.formCitySuggestions.classList.add('hidden');
      }
      if (this.el.layerPopover && !this.el.layerPopover.contains(e.target) && e.target !== this.el.btnLayerPicker && !this.el.btnLayerPicker?.contains(e.target)) {
        this.el.layerPopover.classList.add('hidden');
      }
      if (this.el.dynamicsPopover && !this.el.dynamicsPopover.contains(e.target) && e.target !== this.el.btnDynamicsPicker && !this.el.btnDynamicsPicker?.contains(e.target)) {
        this.el.dynamicsPopover.classList.add('hidden');
      }
    });

    // 动态自然地球 & 纯净观星模式事件绑定
    this._bindLivingEarthEvents();
  }

  _bindLivingEarthEvents() {
    this.el.btnDynamicsPicker?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.layerPopover?.classList.add('hidden');
      this.el.dynamicsPopover?.classList.toggle('hidden');
    });

    this.el.chkRealtimeSun?.addEventListener('change', () => {
      const rt = this.el.chkRealtimeSun.checked;
      this.globe.setAstronomyOverrides({ realtimeSun: rt });
      this._syncAstroReadouts();
    });

    this.el.sliderUtcHour?.addEventListener('input', () => {
      if (this.el.chkRealtimeSun) this.el.chkRealtimeSun.checked = false;
      this.globe.setAstronomyOverrides({
        realtimeSun: false,
        manualUtcHours: Number(this.el.sliderUtcHour.value),
      });
      this._syncAstroReadouts();
    });

    this.el.chkRealtimeMonth?.addEventListener('change', () => {
      const rt = this.el.chkRealtimeMonth.checked;
      this.globe.setAstronomyOverrides({
        manualMonth: rt ? null : Number(this.el.sliderSeasonMonth?.value || 12),
      });
      this._syncAstroReadouts();
    });

    this.el.sliderSeasonMonth?.addEventListener('input', () => {
      if (this.el.chkRealtimeMonth) this.el.chkRealtimeMonth.checked = false;
      this.globe.setAstronomyOverrides({
        manualMonth: Number(this.el.sliderSeasonMonth.value),
      });
      this._syncAstroReadouts();
    });

    this.el.immChkPure?.addEventListener('change', () => {
      this._setPureEarthInImmersive(this.el.immChkPure.checked);
    });

    this.el.pureRotateSpeed?.addEventListener('input', () => {
      this.globe.setAutoRotateSpeed(Number(this.el.pureRotateSpeed.value));
    });
    this.el.pureChkClouds?.addEventListener('change', () => {
      this.globe.setCloudsVisible(this.el.pureChkClouds.checked);
    });
    this.el.pureChkStars?.addEventListener('change', () => {
      this.globe.setStarsVisible(this.el.pureChkStars.checked);
    });
    this.el.pureChkAurora?.addEventListener('change', () => {
      this.globe.earthModel.setAuroraIntensity(this.el.pureChkAurora.checked ? 0.68 : 0.0);
    });
    this.el.pureChkLights?.addEventListener('change', () => {
      this.globe.earthModel.setCityLightsOpacity(this.el.pureChkLights.checked ? 1.0 : 0.0);
    });
    this.el.btnPureFullscreen?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
  }

  _setPureEarthInImmersive(enabled) {
    this.isPureEarthMode = Boolean(enabled);
    if (this.el.immChkPure) this.el.immChkPure.checked = this.isPureEarthMode;
    this.globe.setPureEarthMode(this.isPureEarthMode);
  }

  _syncAstroReadouts() {
    const astro = this.globe.syncAstronomy(true);
    if (!astro) return;
    if (this.el.astroUtcReadout) {
      this.el.astroUtcReadout.textContent = formatUtcHours(astro.utcHours);
    }
    if (this.el.sliderUtcHour && this.el.chkRealtimeSun?.checked) {
      this.el.sliderUtcHour.value = astro.utcHours.toFixed(2);
    }
    if (this.el.astroMonthReadout) {
      this.el.astroMonthReadout.textContent = `${Math.floor(astro.monthFloat)}月`;
    }
    if (this.el.sliderSeasonMonth && this.el.chkRealtimeMonth?.checked) {
      this.el.sliderSeasonMonth.value = astro.monthFloat.toFixed(1);
    }
  }

  _syncRecordButtons(recording) {
    if (this.el.btnExportVideo) {
      this.el.btnExportVideo.classList.toggle('recording', recording);
    }
    if (this.el.btnLocalRecord) {
      this.el.btnLocalRecord.classList.toggle('recording', recording);
      this.el.btnLocalRecord.textContent = recording ? '停止并导出' : '录制视频';
    }
  }

  async reloadFromStorage() {
    const data = await loadAllData();
    this.trips = data.trips;
    this.footprints = data.footprints;
    this.snapshots = data.snapshots || [];
    this.refreshAll();
    if (!this.el.settingsDrawer.classList.contains('hidden')) {
      this._renderSnapshotsList();
    }
  }

  refreshAll() {
    const visibleFootprints = this.timelineCutoffYear
      ? this.footprints.filter((f) => parseInt((f.date || '').slice(0, 4), 10) === this.timelineCutoffYear)
      : this.footprints;

    this.analytics = computeAnalytics(visibleFootprints, this.trips);
    this.fullAnalytics = computeAnalytics(this.footprints, this.trips);

    this.globe.syncData(this.footprints, this.fullAnalytics.legs);
    this.globe.markersAndArcs.setTimelineYear(this.timelineCutoffYear);
    this.globe.earthModel.updateVisitedCountries(visibleFootprints);

    if (this.activeLocalTripId) {
      this.globe.markersAndArcs.setFocusedTrip(
        this.activeLocalTripId,
        this.footprints,
        this.fullAnalytics.legs
      );
      this._renderLocalStageBanner(this.activeLocalTripId);
    }

    this._renderStatsPod();
    this._renderSidebarLists();
    this._renderTimeMachineBar();
  }

  _renderStatsPod() {
    const a = this.analytics;
    this.el.statThisShore.textContent = a.thisShoreCount;
    this.el.statBeyondShore.innerHTML = `${a.beyondShoreCount} <small class="infinity-sym">∞</small>`;
    this.el.statCountries.textContent = a.countriesCount;
    this.el.statKm.textContent = a.totalKm.toLocaleString();
    this.el.achCountPill.textContent = `${a.unlockedAchievements}/${a.achievements.length}`;

    const maxKm = Math.max(1, ...Object.values(a.byModeKm));
    const rowsHtml = Object.values(TRANSPORT_MODES)
      .map((m) => {
        const km = Math.round(a.byModeKm[m.id] || 0);
        const cnt = a.byModeCount[m.id] || 0;
        const pct = Math.min(100, Math.round((km / maxKm) * 100));
        return `
          <div class="breakdown-row">
            <div class="breakdown-row-head">
              <span style="display:inline-flex;align-items:center;gap:5px;">${getTransportSvg(m.id, 12)} ${m.label} <small style="color:#94a3b8">(${cnt})</small></span>
              <strong>${km.toLocaleString()} km</strong>
            </div>
            <div class="breakdown-bar-bg"><div class="breakdown-bar-fill" style="width:${pct}%"></div></div>
          </div>
        `;
      })
      .join('');

    this.el.transportBreakdown.innerHTML = `
      <div class="breakdown-title">
        <span>此岸多交通方式里程</span>
        <span>${a.earthCircles.toFixed(2)} 圈地球</span>
      </div>
      ${rowsHtml}
    `;
  }

  _syncSortSelectorForActiveTab() {
    if (!this.el.selectSidebarSort) return;
    const prefs = this.settings.sortPrefs || {
      trips: 'start_desc',
      this: 'pinyin_asc',
      beyond: 'added_desc',
    };
    const optionsByTab = {
      trips: [
        ['start_desc', '开始时间倒序'],
        ['start_asc', '开始时间正序'],
        ['name_asc', '行程名称 A–Z'],
        ['km_desc', '行程里程优先'],
      ],
      this: [
        ['pinyin_asc', '拼音首字母 A–Z'],
        ['date_desc', '造访时间倒序'],
        ['visits_desc', '造访次数优先'],
        ['country_asc', '按国家归类'],
      ],
      beyond: [
        ['added_desc', '添加时间倒序'],
        ['added_asc', '添加时间正序'],
        ['name_asc', '城市名称 A–Z'],
        ['plan_date_asc', '计划日期优先'],
      ],
    };
    const opts = optionsByTab[this.activeTab] || optionsByTab.trips;
    const cur = prefs[this.activeTab] || opts[0][0];
    this.el.selectSidebarSort.innerHTML = opts
      .map(([val, label]) => `<option value="${val}" ${val === cur ? 'selected' : ''}>${label}</option>`)
      .join('');
  }

  _renderSidebarLists() {
    const full = this.fullAnalytics || this.analytics;
    const aggThisShores = full.aggregatedThisShores || [];
    const beyondShores = this.footprints.filter((f) => f.shoreType === 'beyond');
    const prefs = this.settings.sortPrefs || {
      trips: 'start_desc',
      this: 'pinyin_asc',
      beyond: 'added_desc',
    };
    this._syncSortSelectorForActiveTab();

    this.el.tabCountTrips.textContent = this.trips.length;
    this.el.tabCountThis.textContent = aggThisShores.length;
    this.el.tabCountBeyond.textContent = `${beyondShores.length}/∞`;

    // 1. 「行程」栏（支持排序 + 年份分组定位）
    const tripStatsMap = new Map();
    for (const trip of this.trips) {
      const legs = full.legs.filter((l) => l.tripId === trip.id);
      tripStatsMap.set(trip.id, { km: legs.reduce((s, l) => s + l.distanceKm, 0) });
    }
    const sortedTrips = sortTripsList(this.trips, tripStatsMap, prefs.trips || 'start_desc');

    if (this.activeTab === 'trips' && this.el.sidebarJumpStrip) {
      const tripYears = Array.from(
        new Set(sortedTrips.map((t) => (t.startDate || '').slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))
      );
      if (tripYears.length > 1) {
        this.el.sidebarJumpStrip.classList.remove('hidden');
        this.el.sidebarJumpStrip.innerHTML = tripYears
          .map((y) => `<button type="button" class="jump-pill-btn" data-jump-year="${y}">${y}</button>`)
          .join('');
        this.el.sidebarJumpStrip.querySelectorAll('[data-jump-year]').forEach((b) => {
          b.addEventListener('click', () => {
            const target = this.el.tripsList.querySelector(`[data-trip-year="${b.dataset.jumpYear}"]`);
            target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        });
      } else {
        this.el.sidebarJumpStrip.classList.add('hidden');
      }
    }

    if (sortedTrips.length === 0) {
      this.el.tripsList.innerHTML = `<div class="trip-card" style="text-align:center;color:#94a3b8;padding:24px 12px;">暂无行程专辑</div>`;
    } else {
      let lastYearHead = '';
      this.el.tripsList.innerHTML = sortedTrips
        .map((trip) => {
          const stops = this.footprints.filter((f) => f.tripId === trip.id);
          const tripLegs = full.legs.filter((l) => l.tripId === trip.id);
          const tripKm = tripLegs.reduce((s, l) => s + l.distanceKm, 0);
          const isFocused = this.activeLocalTripId === trip.id;
          const yearStr = (trip.startDate || '').slice(0, 4) || '未定年份';
          const showYearHeader = (prefs.trips === 'start_desc' || prefs.trips === 'start_asc') && yearStr !== lastYearHead;
          if (showYearHeader) lastYearHead = yearStr;

          const dateSpanText = trip.endDate && trip.endDate !== trip.startDate
            ? `${trip.startDate} ~ ${trip.endDate}`
            : trip.startDate || '待定日期';

          const legsHtml = stops.length
            ? `<div class="trip-leg-list">
                ${stops
                  .map((st, idx) => {
                    const leg = tripLegs.find((l) => l.footprintId === st.id);
                    const fromLabel = leg ? `${escapeHtml(leg.fromCity)} → ` : '';
                    const distLabel = leg ? ` · ${leg.distanceKm}km` : '';
                    return `
                      <div class="trip-leg-row">
                        <div class="trip-leg-info" title="${fromLabel}${escapeHtml(st.city)}">
                          ${getTransportSvg(st.transportMode, 11)}
                          <span>${idx + 1}. ${fromLabel}<strong>${escapeHtml(st.city)}</strong>${distLabel}</span>
                        </div>
                        <button type="button" class="trip-leg-edit-btn" data-edit-fp="${escapeHtml(st.id)}">编辑</button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : '';

          return `
            ${showYearHeader ? `<div class="az-group-header" data-trip-year="${escapeHtml(yearStr)}">${escapeHtml(yearStr)}</div>` : ''}
            <div class="trip-card ${isFocused ? 'active' : ''}" data-trip-id="${escapeHtml(trip.id)}">
              <div class="trip-card-head">
                <div>
                  <div class="trip-card-title">${escapeHtml(trip.title)}</div>
                  <div class="trip-card-date">${escapeHtml(dateSpanText)} · ${stops.length} 站 · ${tripKm.toLocaleString()} km</div>
                </div>
                <div class="trip-card-tools">
                  <button type="button" class="btn-icon-mini btn-edit-trip" data-trip-id="${escapeHtml(trip.id)}" title="编辑或删除">${ICONS.edit(12)}</button>
                  <button type="button" class="btn-icon-mini danger btn-del-trip" data-trip-id="${escapeHtml(trip.id)}" title="删除">${ICONS.trash(12)}</button>
                </div>
              </div>
              ${trip.subtitle ? `<div class="trip-card-sub">${escapeHtml(trip.subtitle)}</div>` : ''}
              ${legsHtml}
              <div class="trip-card-actions">
                <button class="btn-trip-lite btn-trip-play btn-focus-trip" data-trip-id="${escapeHtml(trip.id)}">${ICONS.play(12)}<span>演播行程</span></button>
                <button class="btn-trip-lite btn-trip-add btn-add-trip-stop" data-trip-id="${escapeHtml(trip.id)}">＋ 添加站点</button>
              </div>
            </div>
          `;
        })
        .join('');

      this.el.tripsList.querySelectorAll('.trip-leg-edit-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const fp = this.footprints.find((f) => f.id === btn.dataset.editFp);
          if (fp) {
            this.el.leftSidebar.classList.remove('mobile-open');
            this.openFootprintForm(fp);
          }
        });
      });

      this.el.tripsList.querySelectorAll('.btn-focus-trip').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.el.leftSidebar.classList.remove('mobile-open');
          this.enterLocalTripStage(btn.dataset.tripId, true);
        });
      });
      this.el.tripsList.querySelectorAll('.btn-add-trip-stop').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.el.leftSidebar.classList.remove('mobile-open');
          this.openFootprintForm({ tripId: btn.dataset.tripId });
        });
      });
      this.el.tripsList.querySelectorAll('.btn-edit-trip').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.openTripModal(btn.dataset.tripId);
        });
      });
      this.el.tripsList.querySelectorAll('.btn-del-trip').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await this._handleDeleteTrip(btn.dataset.tripId, false, true);
        });
      });
    }

    // 2. 「此岸」栏：默认拼音首字母 A–Z 分组与快跳索引
    const thisSortMode = prefs.this || 'pinyin_asc';
    const sortedThis = sortThisShoresList(aggThisShores, thisSortMode);

    if (this.activeTab === 'this' && this.el.sidebarJumpStrip) {
      if (thisSortMode === 'pinyin_asc' && sortedThis.length > 0) {
        const initials = Array.from(new Set(sortedThis.map((a) => getCityInitial(a.displayCity))));
        this.el.sidebarJumpStrip.classList.remove('hidden');
        this.el.sidebarJumpStrip.innerHTML = initials
          .map((ch) => `<button type="button" class="jump-pill-btn" data-jump-az="${ch}">${ch}</button>`)
          .join('');
        this.el.sidebarJumpStrip.querySelectorAll('[data-jump-az]').forEach((b) => {
          b.addEventListener('click', () => {
            const target = this.el.stopsList.querySelector(`[data-az-group="${b.dataset.jumpAz}"]`);
            target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        });
      } else {
        this.el.sidebarJumpStrip.classList.add('hidden');
      }
    }

    if (sortedThis.length === 0) {
      this.el.stopsList.innerHTML = `<div class="trip-card" style="text-align:center;color:#94a3b8;padding:24px 12px;">此岸尚待点亮</div>`;
    } else {
      let lastAz = '';
      this.el.stopsList.innerHTML = sortedThis
        .map((agg) => {
          const fp = agg.latest;
          const isSelected = agg.visits.some((v) => v.id === this.selectedFootprintId);
          const visitsBadge = agg.totalVisits > 1 ? ` · ${agg.totalVisits} 次` : '';
          const az = getCityInitial(agg.displayCity);
          const showAzHeader = thisSortMode === 'pinyin_asc' && az !== lastAz;
          if (showAzHeader) lastAz = az;

          return `
            ${showAzHeader ? `<div class="az-group-header" data-az-group="${az}">${az}</div>` : ''}
            <div class="stop-item-card ${isSelected ? 'active' : ''}" data-fp-id="${escapeHtml(fp.id)}">
              <div class="stop-item-left">
                <div class="stop-mode-badge">${getTransportSvg(fp.transportMode, 14)}</div>
                <div>
                  <div class="stop-title">${escapeHtml(agg.displayCity)} <small style="color:#fde68a;font-weight:500">${escapeHtml(agg.country)}${visitsBadge}</small></div>
                  <div class="stop-meta">最近：${escapeHtml(fp.date || '')}${agg.visits.length > 1 ? ` · 共 ${agg.visits.length} 条档案` : ''}</div>
                </div>
              </div>
              <span style="color:var(--text-muted);font-size:12px;">›</span>
            </div>
          `;
        })
        .join('');

      this.el.stopsList.querySelectorAll('.stop-item-card').forEach((card) => {
        card.addEventListener('click', () => {
          this.el.leftSidebar.classList.remove('mobile-open');
          this.focusAndOpenFootprint(card.dataset.fpId);
        });
      });
    }

    // 3. 「彼岸」栏：支持排序与星标置顶
    if (this.activeTab === 'beyond' && this.el.sidebarJumpStrip) {
      this.el.sidebarJumpStrip.classList.add('hidden');
    }
    const sortedBeyond = sortBeyondShoresList(beyondShores, prefs.beyond || 'added_desc');

    if (sortedBeyond.length === 0) {
      this.el.beyondList.innerHTML = `<div class="trip-card" style="text-align:center;color:#7dd3fc;padding:24px 12px;">点击上方「彼岸」邂逅远方灯塔</div>`;
    } else {
      this.el.beyondList.innerHTML = sortedBeyond
        .map((fp) => {
          const isSelected = fp.id === this.selectedFootprintId;
          return `
            <div class="stop-item-card is-beyond ${isSelected ? 'active' : ''}" data-fp-id="${escapeHtml(fp.id)}">
              <div class="stop-item-left">
                <div class="stop-mode-badge is-beyond">${ICONS.sparkles(14)}</div>
                <div>
                  <div class="stop-title">${escapeHtml(fp.city)} <small style="color:#7dd3fc;font-weight:500">${escapeHtml(fp.country)}</small></div>
                  <div class="stop-meta">${escapeHtml(fp.date || '')} ${fp.originCity ? `· 自 ${escapeHtml(fp.originCity)}` : ''}</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:4px;">
                <button type="button" class="btn-pin-beyond ${fp.pinned ? 'pinned' : ''}" data-pin-fp="${escapeHtml(fp.id)}" title="${fp.pinned ? '取消置顶' : '置顶向往地'}">${fp.pinned ? '★' : '☆'}</button>
                <span style="color:var(--text-muted);font-size:12px;">›</span>
              </div>
            </div>
          `;
        })
        .join('');

      this.el.beyondList.querySelectorAll('.btn-pin-beyond').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const target = this.footprints.find((f) => f.id === btn.dataset.pinFp);
          if (!target) return;
          const updated = await saveFootprint({ ...target, pinned: !target.pinned });
          const idx = this.footprints.findIndex((f) => f.id === updated.id);
          if (idx >= 0) this.footprints[idx] = updated;
          this._renderSidebarLists();
          this.showToast(updated.pinned ? `已置顶彼岸「${updated.city}」` : `已取消置顶「${updated.city}」`, 1800);
        });
      });

      this.el.beyondList.querySelectorAll('.stop-item-card').forEach((card) => {
        card.addEventListener('click', () => {
          this.el.leftSidebar.classList.remove('mobile-open');
          this.focusAndOpenFootprint(card.dataset.fpId);
        });
      });
    }
  }

  /**
   * Time Machine 底部年份滑轨渲染
   */
  _renderTimeMachineBar() {
    const yearsSet = new Set();
    for (const fp of this.footprints) {
      const y = parseInt((fp.date || '').slice(0, 4), 10);
      if (!Number.isNaN(y)) yearsSet.add(y);
    }
    const years = Array.from(yearsSet).sort((a, b) => a - b);
    const currentYear = new Date().getFullYear();

    const html = [
      `<button class="tm-year-btn ${this.timelineCutoffYear === null ? 'active' : ''}" data-year=""><span class="tm-node-dot"></span><span>航迹</span></button>`,
      ...years.map((y) => {
        const isFuture = y > currentYear;
        const active = this.timelineCutoffYear === y ? 'active' : '';
        return `<button class="tm-year-btn ${isFuture ? 'is-future' : ''} ${active}" data-year="${y}"><span class="tm-node-dot"></span><span>${y}${isFuture ? ' · 计划' : ''}</span></button>`;
      }),
    ].join('');

    if (this.el.activeYearDisplay) {
      this.el.activeYearDisplay.textContent = this.timelineCutoffYear ? `${this.timelineCutoffYear}` : '航迹';
    }

    this.el.timeMachineYears.innerHTML = html;
    this.el.timeMachineYears.querySelectorAll('.tm-year-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const y = btn.dataset.year ? Number(btn.dataset.year) : null;
        this.timelineCutoffYear = y;
        this.refreshAll();
        if (y) {
          const yearStops = this.footprints.filter((f) => parseInt((f.date || '').slice(0, 4), 10) === y);
          const names = yearStops.map((s) => s.city).slice(0, 4).join(' · ');
          this.showToast(`${y} 年版图：${names || '足迹回溯'}`);
        }
      });
    });
  }

  /**
   * 电影感独立旅行杂志城市详情卡片
   */
  focusAndOpenFootprint(fpId, flyCamera = true) {
    const fp = this.footprints.find((f) => f.id === fpId);
    if (!fp) return;

    this.selectedFootprintId = fp.id;
    this.globe.markersAndArcs.setSelectedFootprint(fp.id);
    if (flyCamera) {
      this.globe.flyToLatLng(fp.lat, fp.lng, this.activeLocalTripId ? 38 : 185);
    }
    this._renderSidebarLists();
    this._openMagazineDetailView(fp);
  }

  _openMagazineDetailView(fp) {
    this.el.settingsDrawer.classList.add('hidden');
    this.el.rightDrawer.classList.remove('hidden');
    this.el.footprintForm.classList.add('hidden');
    this.el.drawerViewMode.classList.remove('hidden');

    const statusKey = fp.status || (fp.shoreType === 'beyond' ? 'beyond' : 'arrived');
    const stInfo = STATUS_META[statusKey] || STATUS_META.arrived;
    this.el.drawerTitle.textContent = `${fp.city} · 城市馆藏`;

    const modeCfg = TRANSPORT_MODES[fp.transportMode] || TRANSPORT_MODES.flight;
    const leg = this.analytics.legs.find((l) => l.footprintId === fp.id);
    const trip = this.trips.find((t) => t.id === fp.tripId);
    const localTimeStr = getLocalTimeFromLng(fp.lng);

    // 上一站 / 下一站计算
    const sorted = this.footprints;
    const curIdx = sorted.findIndex((f) => f.id === fp.id);
    const prevStop = curIdx > 0 ? sorted[curIdx - 1] : null;
    const nextStop = curIdx >= 0 && curIdx < sorted.length - 1 ? sorted[curIdx + 1] : null;

    const heroPhoto = Array.isArray(fp.photos) && fp.photos.length > 0 ? fp.photos[0] : null;
    const extraPhotos = Array.isArray(fp.photos) && fp.photos.length > 1 ? fp.photos.slice(1) : [];

    const heroHtml = heroPhoto
      ? `<img src="${heroPhoto.dataUrl}" alt="${escapeHtml(fp.city)}" data-photo-idx="0" />`
      : `<div class="mag-hero-placeholder"></div>`;

    const ambientLabel = fp.ambientSound ? AMBIENT_PRESETS[fp.ambientSound]?.label : '';
    const isPlayingThisSound = fp.ambientSound && ambientSound.isPlaying && ambientSound.currentPreset === fp.ambientSound;

    const ticketText =
      typeof fp.ticket === 'string'
        ? fp.ticket
        : fp.ticket
          ? `${fp.ticket.kind || ''} ${fp.ticket.code || ''} ${fp.ticket.seat || ''}`.trim()
          : '';

    // 查找同城历次造访记录，供顶部切换胶囊使用
    const normName = normalizeCityName(fp.city);
    const sameCityRecords = this.footprints.filter(
      (f) => f.shoreType !== 'beyond' && normalizeCityName(f.city) === normName
    );
    const visitTabsHtml =
      sameCityRecords.length > 1
        ? `<div class="mag-visit-tabs">
            ${sameCityRecords
              .map(
                (rec, i) => `
              <button type="button" class="mag-visit-tab ${rec.id === fp.id ? 'active' : ''}" data-visit-fp="${escapeHtml(rec.id)}">
                第 ${i + 1} 段 · ${escapeHtml(rec.date || '未定')}
              </button>
            `
              )
              .join('')}
          </div>`
        : '';

    this.el.drawerViewMode.innerHTML = `
      <div class="mag-hero">
        ${heroHtml}
        <div class="mag-hero-gradient"></div>
        <div class="mag-hero-caption">
          <span class="mag-status-pill ${stInfo.isBeyond ? 'is-beyond' : ''}">${stInfo.label}${fp.visitCount > 1 ? ` · 第 ${fp.visitCount} 次造访` : ''}</span>
          <div class="journal-hero-title">${escapeHtml(fp.city)}</div>
          <div class="journal-sub-loc">${escapeHtml(fp.country)}${fp.region ? ` · ${escapeHtml(fp.region)}` : ''}</div>
        </div>
      </div>

      <div class="mag-body">
        ${visitTabsHtml}
        <div class="mag-meta-grid">
          <div>
            <div class="mag-meta-label">造访 / 计划日期</div>
            <div class="mag-meta-val">${escapeHtml(fp.date || '未记录')}</div>
          </div>
          <div>
            <div class="mag-meta-label">当地时间</div>
            <div class="mag-meta-val">${localTimeStr}</div>
          </div>
          <div>
            <div class="mag-meta-label">球面坐标</div>
            <div class="mag-meta-val">${formatLatLngTelemetry(fp.lat, fp.lng)}</div>
          </div>
          <div>
            <div class="mag-meta-label">抵达方式</div>
            <div class="mag-meta-val">${modeCfg.label}${leg ? ` · ${leg.distanceKm.toLocaleString()} km` : ''}</div>
          </div>
        </div>

        ${
          trip
            ? `<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 11px;border-radius:9px;background:rgba(255,255,255,0.03);border:1px solid rgba(148,163,184,0.18);font-size:12px;">
                <span>所属行程：<strong>${escapeHtml(trip.title)}</strong></span>
                <button type="button" class="btn-ghost-xs" id="btn-detail-focus-trip">局部放大</button>
              </div>`
            : ''
        }

        ${
          leg
            ? `<div class="journey-geo-entry">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                  <span style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(leg.fromCity)} → ${escapeHtml(leg.toCity)}</span>
                  <button type="button" id="btn-toggle-journey-geo" class="btn-plain-text accent-champagne">沿途地理 ▾</button>
                </div>
                <div id="journey-geo-panel" class="journey-geo-panel hidden"></div>
              </div>`
            : ''
        }

        ${
          fp.song || fp.ambientSound
            ? `<div class="mag-song-bar">
                <div style="display:flex;align-items:center;gap:7px;">
                  ${ICONS.music(14)}
                  <span>${fp.song ? `当时在听：<strong>${escapeHtml(fp.song)}</strong>` : escapeHtml(ambientLabel)}</span>
                </div>
                ${
                  fp.ambientSound
                    ? `<button type="button" id="btn-toggle-ambient" class="btn-ghost-xs">
                        ${isPlayingThisSound ? ICONS.soundOn(13) : ICONS.soundOff(13)} ${isPlayingThisSound ? '静音' : '环境音'}
                      </button>`
                    : ''
                }
              </div>`
            : ''
        }

        ${
          ticketText
            ? `<div class="ticket-stub">
                <span style="display:inline-flex;align-items:center;gap:6px;">${ICONS.ticket(14)} <strong>票根纪念</strong></span>
                <span>${escapeHtml(ticketText)}</span>
              </div>`
            : ''
        }

        ${fp.notes ? `<div class="journal-story">${escapeHtml(fp.notes)}</div>` : '<div class="journal-story" style="color:#64748b;">尚无私人随笔，点击下方编辑添写记忆。</div>'}

        ${
          extraPhotos.length > 0
            ? `<div class="photo-preview-grid">
                ${extraPhotos.map((p, i) => `<div class="photo-thumb-item"><img src="${p.dataUrl}" alt="${escapeHtml(fp.city)}" data-photo-idx="${i + 1}" /></div>`).join('')}
              </div>`
            : ''
        }

        ${
          stInfo.isBeyond
            ? `<button type="button" id="btn-arrive-this-shore" class="btn-cyber-primary full-w" style="border-color:rgba(254,243,199,0.55);color:#fef3c7;">抵达彼岸 · 转为我的「此岸」记忆</button>`
            : ''
        }

        <div class="mag-neighbors">
          <button type="button" id="btn-prev-stop" class="btn-ghost-xs" ${!prevStop ? 'disabled style="opacity:0.35"' : ''}>← 上一站${prevStop ? `：${escapeHtml(prevStop.city)}` : ''}</button>
          <button type="button" id="btn-next-stop" class="btn-ghost-xs" ${!nextStop ? 'disabled style="opacity:0.35"' : ''}>下一站${nextStop ? `：${escapeHtml(nextStop.city)}` : ''} →</button>
        </div>

        <div class="journal-actions-bar">
          <button type="button" id="btn-edit-fp" class="btn-cyber-ghost full-w">${ICONS.edit(13)} 编辑记忆 / 照片</button>
          <button type="button" id="btn-delete-fp" class="btn-ghost-xs danger-text">${ICONS.trash(13)} 删除</button>
        </div>
      </div>
    `;

    // 绑定详情内交互
    this.el.drawerViewMode.querySelectorAll('.mag-visit-tab').forEach((tab) => {
      tab.addEventListener('click', () => this.focusAndOpenFootprint(tab.dataset.visitFp, false));
    });

    const btnFocusTrip = document.getElementById('btn-detail-focus-trip');
    if (btnFocusTrip && trip) {
      btnFocusTrip.addEventListener('click', () => this.enterLocalTripStage(trip.id, true));
    }

    const btnJourneyGeo = document.getElementById('btn-toggle-journey-geo');
    const panelJourneyGeo = document.getElementById('journey-geo-panel');
    if (btnJourneyGeo && panelJourneyGeo && leg) {
      btnJourneyGeo.addEventListener('click', async () => {
        const isHidden = panelJourneyGeo.classList.contains('hidden');
        if (!isHidden) {
          panelJourneyGeo.classList.add('hidden');
          btnJourneyGeo.textContent = '沿途地理 ▾';
          return;
        }
        panelJourneyGeo.classList.remove('hidden');
        btnJourneyGeo.textContent = '沿途地理 ▴';
        if (!panelJourneyGeo.dataset.loaded) {
          const { analyzeJourneyGeography } = await import('../utils/journeyGeography.js');
          const res = analyzeJourneyGeography({ footprint: fp, leg });
          panelJourneyGeo.dataset.loaded = '1';
          if (!res) {
            panelJourneyGeo.innerHTML = `<div class="jg-note">缺少起点/终点有效坐标，无法展开沿途地理。</div>`;
          } else {
            const sr = res.solarReport;
            const landmarksHtml = res.passedLandmarks.length
              ? res.passedLandmarks.map((l) => `<span class="jg-chip">${escapeHtml(l.name)}</span>`).join('')
              : '<span class="jg-note">无大洲显著山地/海域交叉记录</span>';
            const solarHtml = sr.hasTimeData
              ? `
                <div class="jg-row"><span>行程光照分布</span><strong>白昼 ${sr.dayPct}% · 暮光 ${sr.twilightPct}% · 黑夜 ${sr.nightPct}%</strong></div>
                <div class="jg-row"><span>起降太阳高度</span><strong>${sr.depSunElev}° → ${sr.arrSunElev}°（俯角阈 ${sr.horizonThresholdDeg}°）</strong></div>
                <div class="jg-row"><span>高空日出 / 日落</span><strong>${sr.events.length ? sr.events.map((e) => `${e.type} ${e.depLocal}`).join(' · ') : '途中未跨越晨昏线'}</strong></div>
              `
              : `<div class="jg-note">${escapeHtml(sr.note)}</div>`;
            panelJourneyGeo.innerHTML = `
              <div class="jg-essay">${escapeHtml(res.essay)}</div>
              <div class="jg-meta">
                <div class="jg-row"><span>轨迹性质</span><strong>${escapeHtml(res.trackLabel)}</strong></div>
                <div class="jg-row"><span>时区跨度</span><strong>${escapeHtml(res.tzDiffText)}</strong></div>
                ${solarHtml}
              </div>
              <div class="jg-landmarks">${landmarksHtml}</div>
            `;
          }
        }
      });
    }

    const btnAmbient = document.getElementById('btn-toggle-ambient');
    if (btnAmbient && fp.ambientSound) {
      btnAmbient.addEventListener('click', () => {
        if (ambientSound.isPlaying && ambientSound.currentPreset === fp.ambientSound) {
          ambientSound.stop();
        } else {
          ambientSound.play(fp.ambientSound);
        }
        this._openMagazineDetailView(fp);
      });
    }

    const btnArrive = document.getElementById('btn-arrive-this-shore');
    if (btnArrive) {
      btnArrive.addEventListener('click', () => this._triggerBeyondToThisShore(fp));
    }

    if (prevStop) {
      document.getElementById('btn-prev-stop').addEventListener('click', () => this.focusAndOpenFootprint(prevStop.id, true));
    }
    if (nextStop) {
      document.getElementById('btn-next-stop').addEventListener('click', () => this.focusAndOpenFootprint(nextStop.id, true));
    }

    this.el.drawerViewMode.querySelectorAll('img[data-photo-idx]').forEach((imgEl) => {
      imgEl.addEventListener('click', () => {
        const photo = fp.photos[Number(imgEl.dataset.photoIdx)];
        if (photo) {
          this.el.lightboxTitle.textContent = `${fp.city} · 影像馆藏`;
          this.el.lightboxImg.src = photo.dataUrl;
          this.el.btnDownloadPoster.classList.add('hidden');
          this.el.lightboxModal.classList.remove('hidden');
        }
      });
    });

    document.getElementById('btn-edit-fp').addEventListener('click', () => this.openFootprintForm(fp));
    document.getElementById('btn-delete-fp').addEventListener('click', async () => {
      if (!confirm(`确定要移除「${fp.city}」的馆藏记忆吗？`)) return;
      await removeFootprint(fp.id);
      this.footprints = this.footprints.filter((item) => item.id !== fp.id);
      if (fp.tripId) {
        const updatedTrip = await recalculateTripDates(fp.tripId, false);
        if (updatedTrip) {
          const tIdx = this.trips.findIndex((t) => t.id === updatedTrip.id);
          if (tIdx >= 0) this.trips[tIdx] = updatedTrip;
        }
      }
      this.selectedFootprintId = null;
      this.el.rightDrawer.classList.add('hidden');
      ambientSound.stop();
      this.refreshAll();
      this.flashSavedStatus();
    });
  }

  /**
   * 「彼岸已成此岸」专属转化仪式
   */
  async _triggerBeyondToThisShore(fp) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const wishDate = fp.wishCreatedAt || fp.date || todayStr;
    const daysUsed = daysBetweenDates(wishDate, todayStr);
    const originalWish = fp.wishNote || fp.notes || '';

    const updated = await saveFootprint({
      ...fp,
      status: 'arrived',
      shoreType: 'this',
      date: todayStr,
      wishNote: originalWish,
    });

    const idx = this.footprints.findIndex((item) => item.id === updated.id);
    if (idx >= 0) this.footprints[idx] = updated;

    this.refreshAll();
    this.flashSavedStatus();
    this.globe.markersAndArcs.triggerShoreTransformBurst(updated.lat, updated.lng);
    this.focusAndOpenFootprint(updated.id, true);

    // 弹出杂志感纪念仪式幕布
    this.el.ceremonyDaysText.textContent = `你用了 ${daysUsed} 天，抵达了曾经向往的地方（${updated.city}）。`;
    if (originalWish) {
      this.el.ceremonyWishBox.classList.remove('hidden');
      this.el.ceremonyWishQuote.textContent = `“${originalWish}”`;
    } else {
      this.el.ceremonyWishBox.classList.add('hidden');
    }
    this.el.ceremonyOverlay.classList.remove('hidden');
  }

  /**
   * 浪漫彩蛋：「漫游（Wander）」模式 — 无任务无统计，随机重逢过去某次抵达
   */
  enterWanderMode() {
    const arrivedPool = this.footprints.filter((f) => f.shoreType !== 'beyond');
    if (arrivedPool.length === 0) {
      this.showToast('尚无「此岸」记忆可供漫游，先去点亮一处吧');
      return;
    }
    this.stopAllPlayback();
    if (this.activeLocalTripId) this.exitLocalTripStage();

    this.isWanderMode = true;
    document.body.classList.add('immersive-mode');
    this.el.immersiveDock?.classList.add('hidden');
    this.el.wanderCard.classList.remove('hidden');
    this.wanderToAnotherMemory();
  }

  wanderToAnotherMemory() {
    const arrivedPool = this.footprints.filter((f) => f.shoreType !== 'beyond');
    if (arrivedPool.length === 0) return;
    const candidates = arrivedPool.length > 1
      ? arrivedPool.filter((f) => f.id !== this.selectedFootprintId)
      : arrivedPool;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];

    this.selectedFootprintId = pick.id;
    this.globe.markersAndArcs.setSelectedFootprint(pick.id);
    this.globe.flyToLatLng(pick.lat, pick.lng, 165, 1.8);

    const photo = Array.isArray(pick.photos) && pick.photos.length > 0 ? pick.photos[0] : null;
    if (photo) {
      this.el.wanderPhoto.src = photo.dataUrl;
      this.el.wanderPhotoWrap.classList.remove('hidden');
    } else {
      this.el.wanderPhotoWrap.classList.add('hidden');
    }

    this.el.wanderCity.textContent = `${pick.city} · ${pick.country}`;
    this.el.wanderDate.textContent = `${pick.date || ''} · ${formatLatLngTelemetry(pick.lat, pick.lng)}`;
    this.el.wanderQuote.textContent = pick.notes || '那天风很轻，一切都刚刚好。';

    if (pick.ambientSound) {
      ambientSound.play(pick.ambientSound);
    } else {
      ambientSound.stop();
    }
  }

  exitWanderMode() {
    this.isWanderMode = false;
    document.body.classList.remove('immersive-mode');
    this.el.wanderCard.classList.add('hidden');
    ambientSound.stop();
  }

  openFootprintForm(prefill = {}) {
    this.el.settingsDrawer.classList.add('hidden');
    this.el.rightDrawer.classList.remove('hidden');
    this.el.drawerViewMode.classList.add('hidden');
    this.el.footprintForm.classList.remove('hidden');

    const isEdit = Boolean(prefill.id);
    this.el.drawerTitle.textContent = isEdit ? `编辑记忆 · ${prefill.city}` : '记录新记忆';

    this.el.formFpId.value = prefill.id || '';
    const initStatus = prefill.status || (prefill.shoreType === 'beyond' ? 'beyond' : 'arrived');
    this._setFormStatus(initStatus);
    this._populateTripSelectOptions(prefill.tripId || '');

    this.el.formCity.value = prefill.city || '';
    this.el.formCountry.value = prefill.country || '';
    this.el.formRegion.value = prefill.region || '';
    this.el.formLat.value = prefill.lat ?? '';
    this.el.formLng.value = prefill.lng ?? '';

    this.formTransportMode = prefill.transportMode || 'flight';
    this._renderTransportPicker();

    this.el.formOriginCity.value = prefill.originCity || '';
    this.el.formOriginLat.value = prefill.originLat ?? '';
    this.el.formOriginLng.value = prefill.originLng ?? '';
    this.el.formTransportNote.value = prefill.transportNote || '';

    if (!isEdit && prefill.tripId && !prefill.originCity) {
      this._prefillOriginFromTripLastStop(prefill.tripId);
    }

    this.el.formDate.value = prefill.date || new Date().toISOString().slice(0, 10);
    if (this.el.formArrivalDate) this.el.formArrivalDate.value = prefill.arrivalDate || '';
    if (this.el.formDepTime) this.el.formDepTime.value = prefill.departureTime || '';
    if (this.el.formArrTime) this.el.formArrTime.value = prefill.arrivalTime || '';
    this.el.dupRouteBanner?.classList.add('hidden');
    this.el.formVisitCount.value = prefill.visitCount || 1;
    this.el.formAmbientSound.value = prefill.ambientSound || '';
    this.el.formSong.value = prefill.song || '';
    this.el.formTicket.value =
      typeof prefill.ticket === 'string'
        ? prefill.ticket
        : prefill.ticket
          ? `${prefill.ticket.kind || ''} ${prefill.ticket.code || ''} ${prefill.ticket.seat || ''}`.trim()
          : '';
    this.el.formNotes.value = prefill.notes || '';

    this.formPhotos = Array.isArray(prefill.photos) ? [...prefill.photos] : [];
    this._renderFormPhotoPreviews();
  }

  _setFormStatus(status) {
    this.formStatus = STATUS_META[status] ? status : 'arrived';
    this.el.formStatusPicker.querySelectorAll('.shore-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.status === this.formStatus);
    });
  }

  _populateTripSelectOptions(selectedTripId = '') {
    const opts = ['<option value="">— 独立记录 —</option>'];
    for (const t of this.trips) {
      const sel = t.id === selectedTripId ? 'selected' : '';
      opts.push(`<option value="${escapeHtml(t.id)}" ${sel}>${escapeHtml(t.title)}</option>`);
    }
    this.el.formTripSelect.innerHTML = opts.join('');
  }

  _prefillOriginFromTripLastStop(tripId) {
    const stops = this.footprints.filter((f) => f.tripId === tripId);
    if (stops.length > 0) {
      const last = stops[stops.length - 1];
      this.el.formOriginCity.value = last.city;
      this.el.formOriginLat.value = last.lat;
      this.el.formOriginLng.value = last.lng;
    }
  }

  _renderFormPhotoPreviews() {
    this.el.formPhotoPreviews.innerHTML = this.formPhotos
      .map(
        (p, idx) => `
        <div class="photo-thumb-item">
          <img src="${p.dataUrl}" alt="preview" />
          <button type="button" class="photo-remove-btn" data-rm-idx="${idx}">✕</button>
        </div>
      `
      )
      .join('');
    this.el.formPhotoPreviews.querySelectorAll('.photo-remove-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.formPhotos.splice(Number(btn.dataset.rmIdx), 1);
        this._renderFormPhotoPreviews();
      });
    });
  }

  async _handleFormSubmit() {
    const city = this.el.formCity.value.trim();
    let country = this.el.formCountry.value.trim();
    let region = this.el.formRegion.value.trim();
    const lat = parseFloat(this.el.formLat.value);
    const lng = parseFloat(this.el.formLng.value);

    if (!city || Number.isNaN(lat) || Number.isNaN(lng)) {
      this.showToast('请至少填写地点名称与经纬度');
      return;
    }

    if (!country || !region) {
      const autoGeo = this.globe.reverseGeocodeLocal(lat, lng);
      if (!country) country = autoGeo.country || '远方 / 海洋疆域';
      if (!region && autoGeo.region) region = autoGeo.region;
    }

    const originCity = this.el.formOriginCity.value.trim();
    let originLat = parseFloat(this.el.formOriginLat.value);
    let originLng = parseFloat(this.el.formOriginLng.value);
    if (originCity && (Number.isNaN(originLat) || Number.isNaN(originLng))) {
      const match = searchCitiesOffline(originCity, 1)[0];
      if (match) {
        originLat = match.lat;
        originLng = match.lng;
      }
    }

    const existingId = this.el.formFpId.value;
    const prevRecord = existingId ? this.footprints.find((f) => f.id === existingId) : null;
    const tripId = this.el.formTripSelect.value;
    const tripStopsCount = tripId ? this.footprints.filter((f) => f.tripId === tripId).length : 0;
    const isBeyond = this.formStatus === 'beyond' || this.formStatus === 'upcoming';
    const notes = this.el.formNotes.value.trim();

    const record = {
      id: existingId || undefined,
      status: this.formStatus,
      shoreType: isBeyond ? 'beyond' : 'this',
      tripId,
      order: prevRecord ? prevRecord.order || tripStopsCount + 1 : tripStopsCount + 1,
      city,
      country,
      region,
      lat,
      lng,
      transportMode: this.formTransportMode,
      originCity,
      originLat: Number.isNaN(originLat) ? null : originLat,
      originLng: Number.isNaN(originLng) ? null : originLng,
      transportNote: this.el.formTransportNote.value.trim(),
      date: this.el.formDate.value,
      arrivalDate: this.el.formArrivalDate?.value || '',
      departureTime: this.el.formDepTime?.value || '',
      arrivalTime: this.el.formArrTime?.value || '',
      pinned: Boolean(prevRecord?.pinned),
      createdAt: prevRecord?.createdAt || Date.now(),
      visitCount: Math.max(1, parseInt(this.el.formVisitCount.value, 10) || 1),
      ambientSound: this.el.formAmbientSound.value,
      song: this.el.formSong.value.trim(),
      ticket: this.el.formTicket.value.trim(),
      wishCreatedAt: prevRecord?.wishCreatedAt || new Date().toISOString().slice(0, 10),
      wishNote: isBeyond ? notes : prevRecord?.wishNote || '',
      notes,
      photos: [...this.formPhotos],
    };

    // 同日期、同起点、同终点的同向重复路线检测（编辑时排除当前记录）
    const dup = findDuplicateRouteFootprint(this.footprints, {
      date: record.date,
      originCity: record.originCity,
      city: record.city,
      excludeId: existingId,
    });
    if (dup && this.el.dupRouteBanner) {
      this.el.dupRouteMsg.textContent = `已存在 ${dup.date} 「${dup.originCity} → ${dup.city}」同向记录，默认不允许重复录入。`;
      this.el.dupRouteBanner.classList.remove('hidden');
      this.el.btnDupEditExisting.onclick = () => {
        this.el.dupRouteBanner.classList.add('hidden');
        this.openFootprintForm(dup);
      };
      this.showToast('检测到同日同向重复路线，请核对或编辑已有记录', 2400);
      return;
    }

    try {
      const saved = await saveFootprint(record);
      const idx = this.footprints.findIndex((f) => f.id === saved.id);
      if (idx >= 0) this.footprints[idx] = saved;
      else this.footprints.push(saved);

      this.footprints.sort((a, b) => {
        const da = a.date || '';
        const db = b.date || '';
        if (da !== db) return da.localeCompare(db);
        return (a.order || 0) - (b.order || 0);
      });

      if (saved.tripId) {
        const updatedTrip = await recalculateTripDates(saved.tripId, false);
        if (updatedTrip) {
          const tIdx = this.trips.findIndex((t) => t.id === updatedTrip.id);
          if (tIdx >= 0) this.trips[tIdx] = updatedTrip;
        }
      }

      this.refreshAll();
      this.flashSavedStatus();
      this.globe.markersAndArcs.triggerArrivalBurst(
        saved.lat,
        saved.lng,
        isBeyond ? '#91C5DB' : '#D8BD88'
      );
      this.focusAndOpenFootprint(saved.id, true);
      this.showToast(isBeyond ? `已收入彼岸灯塔「${saved.city}」` : `已收入此岸馆藏「${saved.city}」`, 2000);
    } catch (err) {
      console.error('[SaveFootprintError]', err);
      this.showToast(`保存失败：${err.message || '本地存储写入异常'}（已保留表单内容）`, 3500);
    }
  }

  enterLocalTripStage(tripId, autoStartPlay = true) {
    const trip = this.trips.find((t) => t.id === tripId);
    const tripStops = this.footprints.filter((f) => f.tripId === tripId);
    if (!trip || tripStops.length === 0) return;

    this.stopAllPlayback();
    this.activeLocalTripId = tripId;
    this._wasSidebarCollapsedBeforeLocal = this.el.leftSidebar.classList.contains('collapsed');
    this.el.leftSidebar.classList.add('collapsed');
    this.el.btnCollapseLeft.textContent = '▶';
    this.el.rightDrawer.classList.add('hidden');
    this.el.settingsDrawer.classList.add('hidden');
    this.el.localArrivalCard.classList.add('hidden');
    this.el.localStage.classList.remove('hidden');

    this.globe.enterLocalTripFocus(tripId, this.footprints, this.analytics.legs);
    this._renderLocalStageBanner(tripId);
    this._renderSidebarLists();

    if (autoStartPlay) this.startLocalTripPlayback(true, 0.95);
  }

  _renderLocalStageBanner(tripId) {
    const trip = this.trips.find((t) => t.id === tripId);
    if (!trip) return;
    const stops = this.footprints.filter((f) => f.tripId === tripId);
    const legs = this.analytics.legs.filter((l) => l.tripId === tripId);
    const totalKm = legs.reduce((s, l) => s + l.distanceKm, 0);

    this.el.localTripTitle.textContent = trip.title;
    this.el.localTripMeta.textContent = `${stops.length} 站 · ${totalKm.toLocaleString()} km`;

    const parts = [];
    if (legs.length > 0 && legs[0].fromCity && legs[0].fromCity !== stops[0]?.city) {
      parts.push(`<span class="chain-stop-chip" style="opacity:0.75;cursor:default;">${escapeHtml(legs[0].fromCity)}</span>`);
    }
    stops.forEach((st) => {
      const leg = legs.find((l) => l.footprintId === st.id);
      if (leg) {
        const isPlayingLeg =
          this.playback.active &&
          this.playback.type === 'local' &&
          this.playback.legs[this.playback.currentIndex]?.id === leg.id;
        parts.push(`<span class="chain-leg-arrow ${isPlayingLeg ? 'playing' : ''}">${getTransportSvg(leg.mode, 11)} ${leg.distanceKm}km</span>`);
      }
      const isSel = st.id === this.selectedFootprintId;
      parts.push(`<button type="button" class="chain-stop-chip ${isSel ? 'active' : ''}" data-stop-id="${escapeHtml(st.id)}">${escapeHtml(st.city)}</button>`);
    });

    this.el.localRouteChain.innerHTML = parts.join('');
    this.el.localRouteChain.querySelectorAll('button[data-stop-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.pausePlayback();
        this.globe.markersAndArcs.clearPlaybackProgress();
        this.focusAndOpenFootprint(btn.dataset.stopId, true);
      });
    });
  }

  exitLocalTripStage() {
    this.stopAllPlayback();
    this.activeLocalTripId = null;
    this.el.localStage.classList.add('hidden');
    this.el.localArrivalCard.classList.add('hidden');
    this.el.floatingCarrier.classList.add('hidden');
    if (!this._wasSidebarCollapsedBeforeLocal) {
      this.el.leftSidebar.classList.remove('collapsed');
      this.el.btnCollapseLeft.textContent = '◀';
    }
    this.globe.exitLocalTripFocus(this.footprints, this.analytics.legs);
    this._renderSidebarLists();
  }

  startLocalTripPlayback(restart = false, initialDelay = 0) {
    if (!this.activeLocalTripId) return;
    const legs = this.analytics.legs.filter((l) => l.tripId === this.activeLocalTripId);
    if (legs.length === 0) return;
    if (restart || this.playback.type !== 'local' || this.playback.currentIndex >= legs.length) {
      this.playback.currentIndex = 0;
      this.playback.legProgress = 0;
    }
    this.playback.type = 'local';
    this.playback.active = true;
    this.playback.legs = legs;
    this.playback.legIds = legs.map((l) => l.id);
    this.playback.pauseTimer = initialDelay;
    this.el.btnLocalPlay.textContent = '暂停';
    this.el.btnTourSpeed.classList.remove('hidden');
    this.globe.setFollowEnabled(this.el.chkLocalFollow?.checked ?? true);
    this.globe.markersAndArcs.setPlaybackRouteProgress(this.playback.legIds, this.playback.currentIndex, this.playback.legProgress);
    this._renderLocalStageBanner(this.activeLocalTripId);
  }

  /**
   * Time Machine: ▶ Replay my life — 从第一段记忆按年份重新走过世界
   */
  startReplayMyLife() {
    if (this.footprints.length === 0) return;
    if (this.activeLocalTripId) this.exitLocalTripStage();
    this.playback.type = 'replay';
    this.playback.active = true;
    this.playback.replayStops = [...this.footprints];
    this.playback.replayIndex = 0;
    this.playback.replayTimer = 0.1;
    this.el.btnReplayLife.classList.add('playing');
    this.el.btnTourSpeed.classList.remove('hidden');
    this.showToast('正在从第一次出发重新回放你走过的世界...');
  }

  pausePlayback() {
    this.playback.active = false;
    this.el.btnLocalPlay.textContent = '继续';
    this.el.btnReplayLife.classList.remove('playing');
  }

  stopAllPlayback() {
    this.playback.active = false;
    this.playback.type = null;
    this.el.btnLocalPlay.textContent = '演播行程';
    this.el.btnReplayLife.classList.remove('playing');
    this.el.btnTourSpeed.classList.add('hidden');
    this.el.floatingCarrier.classList.add('hidden');
    this.el.cinemaSubtitleBar?.classList.add('hidden');
    videoRecorder.setSubtitle('', '');
    if (videoRecorder.isRecording) {
      videoRecorder.stop();
    }
    this.globe.markersAndArcs.clearPlaybackProgress();
  }

  handleFrameUpdate({ carrier, labels, delta, camDist = 255 }) {
    // 远景宇宙彩蛋过渡（超过 480 淡出常规界面，最远 > 2100 停留后浮现 Pale Blue Dot 诗句）
    const isFarHud = !this.activeLocalTripId && camDist > 480;
    if (this._lastFarHud !== isFarHud) {
      this._lastFarHud = isFarHud;
      document.body.classList.toggle('far-cosmos-hud', isFarHud);
    }
    if (!this.activeLocalTripId && camDist > 2100) {
      this._farDwellSec = (this._farDwellSec || 0) + delta;
      if (this._farDwellSec > 1.5) {
        this.el.paleBlueDotQuote?.classList.remove('hidden');
      }
    } else {
      this._farDwellSec = 0;
      this.el.paleBlueDotQuote?.classList.add('hidden');
    }

    if (this.playback.active) {
      if (this.playback.type === 'local') {
        if (this.playback.pauseTimer > 0) {
          this.playback.pauseTimer -= delta;
        } else {
          const activeLeg = this.playback.legs[this.playback.currentIndex];
          if (activeLeg) {
            const legDuration = Math.max(1.8, Math.min(3.4, 1.7 + activeLeg.distanceKm / 2600));
            this.playback.legProgress += (delta * this.playback.speed) / legDuration;

            if (this.playback.legProgress >= 1.0) {
              this.globe.markersAndArcs.setPlaybackRouteProgress(this.playback.legIds, this.playback.currentIndex, 1.0);
              this.globe.markersAndArcs.triggerArrivalBurst(activeLeg.to.lat, activeLeg.to.lng, '#fef3c7');
              this.selectedFootprintId = activeLeg.footprintId;
              this.globe.markersAndArcs.setSelectedFootprint(activeLeg.footprintId);
              this._showLocalArrivalCard(activeLeg);

              this.playback.currentIndex++;
              this.playback.legProgress = 0;
              this.playback.pauseTimer = 1.05;
              this._renderLocalStageBanner(this.activeLocalTripId);

              if (this.playback.currentIndex >= this.playback.legs.length) {
                this.playback.active = false;
                this.el.btnLocalPlay.textContent = '演播行程';
                this.el.btnTourSpeed.classList.add('hidden');
                this.el.cinemaSubtitleBar?.classList.add('hidden');
                videoRecorder.setSubtitle('', '');
                if (videoRecorder.isRecording) videoRecorder.stop();
                this.globe.markersAndArcs.clearPlaybackProgress();
                this.el.floatingCarrier.classList.add('hidden');
                this._renderLocalStageBanner(this.activeLocalTripId);
              }
            } else {
              this.globe.markersAndArcs.setPlaybackRouteProgress(this.playback.legIds, this.playback.currentIndex, this.playback.legProgress);
            }
          }
        }
      } else if (this.playback.type === 'replay') {
        this.playback.replayTimer -= delta * this.playback.speed;
        if (this.playback.replayTimer <= 0) {
          if (this.playback.replayIndex >= this.playback.replayStops.length) {
            this.timelineCutoffYear = null;
            this.stopAllPlayback();
            this.refreshAll();
            this.showToast('人生时间轴回放完成');
          } else {
            const stop = this.playback.replayStops[this.playback.replayIndex];
            const y = parseInt((stop.date || '').slice(0, 4), 10);
            if (!Number.isNaN(y) && y !== this.timelineCutoffYear) {
              this.timelineCutoffYear = y;
              this.refreshAll();
            }
            this.globe.markersAndArcs.triggerArrivalBurst(stop.lat, stop.lng, stop.shoreType === 'beyond' ? '#91C5DB' : '#D8BD88');
            this.selectedFootprintId = stop.id;
            this.globe.markersAndArcs.setSelectedFootprint(stop.id);
            this.globe.flyToLatLng(stop.lat, stop.lng, 185);
            const subMain = `${stop.city} · ${stop.country}`;
            const subMeta = `${stop.date || ''} · ${stop.shoreType === 'beyond' ? '彼岸向往' : '此岸已至'}`;
            if (this.el.cinemaSubtitleBar) {
              this.el.cinemaSubtitleBar.classList.remove('hidden');
              this.el.cinemaSubMain.textContent = subMain;
              this.el.cinemaSubMeta.textContent = subMeta;
            }
            videoRecorder.setSubtitle(subMain, subMeta);
            this.playback.replayIndex++;
            this.playback.replayTimer = 2.4;
          }
        }
      }
    }

    if (carrier && this.playback.active && this.playback.type === 'local') {
      this.el.floatingCarrier.classList.remove('hidden');
      this.el.floatingCarrier.style.transform = `translate3d(${carrier.x.toFixed(1)}px, ${carrier.y.toFixed(1)}px, 0) translate(-50%, -128%)`;

      const activeMode = this.playback.legs[this.playback.currentIndex]?.mode || 'flight';
      if (this._lastCarrierMode !== activeMode) {
        this._lastCarrierMode = activeMode;
        this.el.carrierIcon.innerHTML = getTransportSvg(activeMode, 15);
      }
      const routeTitle = `${carrier.fromCity} → ${carrier.toCity}`;
      if (this._lastCarrierRoute !== routeTitle) {
        this._lastCarrierRoute = routeTitle;
        this.el.carrierRoute.textContent = routeTitle;
        if (this.el.cinemaSubMain) this.el.cinemaSubMain.textContent = routeTitle;
      }
      const notePrefix = carrier.transportNote ? `${carrier.transportNote} · ` : `${carrier.modeLabel} · `;
      const routeMeta = `${notePrefix}${carrier.currentKm.toLocaleString()} / ${carrier.totalKm.toLocaleString()} km`;
      if (this._lastCarrierMeta !== routeMeta) {
        this._lastCarrierMeta = routeMeta;
        this.el.carrierMeta.textContent = routeMeta;
        if (this.el.cinemaSubMeta) this.el.cinemaSubMeta.textContent = routeMeta;
      }

      if (this.el.cinemaSubtitleBar) {
        this.el.cinemaSubtitleBar.classList.remove('hidden');
      }
      videoRecorder.setSubtitle(routeTitle, routeMeta);
    } else {
      this.el.floatingCarrier.classList.add('hidden');
    }

    // DOM 复用池更新城市屏幕标签（彻底消除每帧重建 innerHTML 导致的频闪）
    const activeIds = new Set();
    if (labels && labels.length > 0 && !this.isPureEarthMode) {
      for (const lb of labels) {
        activeIds.add(lb.id);
        let el = this._labelPool.get(lb.id);
        const textKey = `${lb.order || ''}|${lb.city}|${lb.isSelected ? 1 : 0}`;
        if (!el) {
          el = document.createElement('div');
          el.className = 'city-pin-label';
          this.el.cityLabelsLayer.appendChild(el);
          this._labelPool.set(lb.id, el);
        }
        if (el.dataset.textKey !== textKey) {
          el.dataset.textKey = textKey;
          el.className = `city-pin-label ${lb.isSelected ? 'is-selected' : ''}`;
          const orderHtml = lb.order ? `<span class="city-pin-order">${lb.order}</span>` : '';
          el.innerHTML = `${orderHtml}${escapeHtml(lb.city)}`;
        }
        el.style.transform = `translate3d(${lb.x.toFixed(1)}px, ${lb.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }
    for (const [id, el] of this._labelPool.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this._labelPool.delete(id);
      }
    }
  }

  _renderSnapshotsList() {
    if (!this.snapshots || this.snapshots.length === 0) {
      this.el.snapshotsList.innerHTML = `<div style="font-size:11.5px;color:var(--text-muted);">暂无历史快照，编辑足迹时会自动生成</div>`;
      return;
    }
    this.el.snapshotsList.innerHTML = this.snapshots
      .map((s) => {
        const timeStr = new Date(s.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
        return `
          <div class="snapshot-row">
            <div>
              <div class="snapshot-meta">${escapeHtml(s.reason || '自动快照')}</div>
              <div class="snapshot-sub">${timeStr} · ${s.footprintsCount || 0} 条记录</div>
            </div>
            <button type="button" class="btn-ghost-xs btn-restore-snap" data-snap-id="${escapeHtml(s.id)}">恢复</button>
          </div>
        `;
      })
      .join('');

    this.el.snapshotsList.querySelectorAll('.btn-restore-snap').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('确定恢复到该历史快照版本吗？')) return;
        await restoreSnapshotById(btn.dataset.snapId);
        await this.reloadFromStorage();
        this.showToast('已恢复到选定的历史快照');
      });
    });
  }

  openTripModal(tripId) {
    const trip = this.trips.find((t) => t.id === tripId);
    if (!trip) return;
    this.el.editTripId.value = trip.id;
    this.el.editTripTitle.value = trip.title || '';
    this.el.editTripSub.value = trip.subtitle || '';
    this.el.editTripStart.value = trip.startDate || '';
    this.el.editTripEnd.value = trip.endDate || '';
    if (this.el.tripDateModeNote) {
      this.el.tripDateModeNote.textContent = trip.manualDateLocked
        ? '当前为手动设置日期（不随站点自动覆盖）'
        : '根据行程内站点自动推算';
    }
    this.el.tripModal.classList.remove('hidden');
  }

  async _handleDeleteTrip(tripId, deleteStops = false, askConfirm = true) {
    const trip = this.trips.find((t) => t.id === tripId);
    if (!trip) return;
    if (askConfirm) {
      const msg = deleteStops ? `确定彻底删除行程「${trip.title}」及下属站点吗？` : `确定删除行程「${trip.title}」吗？（站点保留为独立记录）`;
      if (!confirm(msg)) return;
    }
    if (this.activeLocalTripId === tripId) this.exitLocalTripStage();
    await removeTrip(tripId, deleteStops);
    this.el.tripModal.classList.add('hidden');
    await this.reloadFromStorage();
    this.flashSavedStatus();
  }

  _showLocalArrivalCard(leg) {
    const fp = this.footprints.find((f) => f.id === leg.footprintId);
    if (!fp) return;
    this.el.arrivalBadgeIcon.innerHTML = getTransportSvg(leg.mode, 15);
    this.el.arrivalCityTitle.textContent = `${fp.city} · ${fp.country}`;
    this.el.arrivalLegSub.textContent = `${leg.fromCity} → ${leg.toCity} · ${leg.distanceKm.toLocaleString()} km`;
    this.el.arrivalNoteSnippet.textContent = fp.notes || '点击下方按钮翻开城市杂志卡片。';
    this.el.localArrivalCard.classList.remove('hidden');
  }

  handleGlobeBackgroundClick() {
    if (this.isImmersive) {
      this.el.immersiveDock?.classList.toggle('hidden');
      return;
    }
    if (!this.el.rightDrawer.classList.contains('hidden') && !this.el.drawerViewMode.classList.contains('hidden')) {
      this.el.rightDrawer.classList.add('hidden');
      ambientSound.stop();
    }
    this.el.settingsDrawer.classList.add('hidden');
  }

  flashSavedStatus() {
    if (!this.el.saveStatusPill) return;
    this.el.saveStatusPill.classList.add('saving');
    if (this.el.saveStatusText) this.el.saveStatusText.textContent = '已同步';
    clearTimeout(this._saveFlashTimer);
    this._saveFlashTimer = setTimeout(() => {
      this.el.saveStatusPill.classList.remove('saving');
      if (this.el.saveStatusText) this.el.saveStatusText.textContent = '已存档';
    }, 1600);
  }

  handleTelemetryUpdate({ lat, lng, country }) {
    this.el.telemetryCoords.textContent = formatLatLngTelemetry(lat, lng);
    this.el.telemetryCountry.textContent = country || '海洋 / 未划分疆域';
  }

  handleSurfacePick(pickInfo) {
    this._togglePickMode(false);
    this.globe.flyToLatLng(pickInfo.lat, pickInfo.lng, this.activeLocalTripId ? 45 : 185);
    this.openFootprintForm({
      city: pickInfo.suggestedCity || '',
      country: pickInfo.country || '',
      countryCode: pickInfo.countryCode || '',
      region: pickInfo.region || '',
      lat: pickInfo.lat,
      lng: pickInfo.lng,
      tripId: this.activeLocalTripId || '',
    });
  }

  _renderSearchDropdown(container, items, onSelect) {
    if (!items || items.length === 0) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');
    container.innerHTML = items
      .map(
        (c, idx) => `
        <div class="search-item" data-idx="${idx}">
          <span><strong>${escapeHtml(c.name)}</strong> ${c.region ? `<small style="color:#7dd3fc">${escapeHtml(c.region)}</small>` : ''}</span>
          <span class="search-item-sub">${escapeHtml(c.country)}</span>
        </div>
      `
      )
      .join('');
    container.querySelectorAll('.search-item').forEach((el) => {
      el.addEventListener('click', () => {
        const city = items[Number(el.dataset.idx)];
        if (city) onSelect(city);
      });
    });
  }

  _renderAchievementsModal() {
    this.el.achievementsGrid.innerHTML = this.analytics.achievements
      .map(
        (ach) => `
        <div class="ach-card ${ach.unlocked ? 'unlocked' : ''}">
          <div class="ach-icon">${ach.icon}</div>
          <div class="ach-title">
            <span>${escapeHtml(ach.title)}</span>
            <span class="ach-status-tag">${ach.unlocked ? '已点亮' : '待解锁'}</span>
          </div>
          <div class="ach-desc">${escapeHtml(ach.desc)}</div>
          <div class="ach-prog">${escapeHtml(ach.progress)}</div>
        </div>
      `
      )
      .join('');
  }

  showToast(message, durationMs = 2400) {
    const div = document.createElement('div');
    div.className = 'toast-msg';
    div.textContent = message;
    this.el.toastContainer.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity 0.3s';
      setTimeout(() => div.remove(), 320);
    }, durationMs);
  }
}
