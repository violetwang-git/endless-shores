import {
  TRANSPORT_MODES,
  formatLatLngTelemetry,
} from '../utils/geo.js';
import {
  searchCitiesOffline,
  searchCitiesOnline,
  pickRandomHorizonDestination,
} from '../data/cities.js';
import {
  saveFootprint,
  removeFootprint,
  saveTrip,
  removeTrip,
  saveSettings,
  resetWithDemoData,
  clearAllUserData,
  compressImageFile,
  exportBackupJson,
  importBackupJson,
  computeAnalytics,
} from '../services/storage.js';
import { generateStarlightPoster } from './PosterGenerator.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * TerraTrace 全界面交互控制器
 */
export class AppUI {
  constructor(globe, initialData) {
    this.globe = globe;
    this.trips = initialData.trips || [];
    this.footprints = initialData.footprints || [];
    this.settings = initialData.settings || {};
    this.analytics = computeAnalytics(this.footprints, this.trips);

    this.activeTab = 'trips';
    this.selectedFootprintId = null;
    this.activeLocalTripId = null;

    // 表单临时状态
    this.formTransportMode = 'flight';
    this.formShoreType = 'this';
    this.formPhotos = [];

    // 动态演播状态机（支持 'local' 单次行程微距生长演播 & 'global' 全局时光巡礼）
    this.playback = {
      active: false,
      type: null, // 'local' | 'global'
      speed: 1.0,
      legIds: [],
      legs: [],
      currentIndex: 0,
      legProgress: 0,
      pauseTimer: 0,
      globalStops: [],
      globalIndex: 0,
      globalTimer: 0,
    };

    this._cacheElements();
    this._renderTransportPicker();
    this._bindUIEvents();
    this._applyInitialSettings();
    this.refreshAll();
  }

  _cacheElements() {
    this.el = {
      statThisShore: document.getElementById('stat-this-shore'),
      statBeyondShore: document.getElementById('stat-beyond-shore'),
      statCountries: document.getElementById('stat-countries'),
      statKm: document.getElementById('stat-km'),
      statOrbits: document.getElementById('stat-orbits'),
      transportBreakdown: document.getElementById('transport-breakdown'),
      achCountPill: document.getElementById('ach-count-pill'),
      saveStatusPill: document.getElementById('save-status-pill'),
      saveStatusText: document.getElementById('save-status-text'),
      inputQuickImport: document.getElementById('input-quick-import'),

      pickingBanner: document.getElementById('picking-banner'),
      btnCancelPick: document.getElementById('btn-cancel-pick'),
      btnTogglePick: document.getElementById('btn-toggle-pick'),

      btnEnvPopover: document.getElementById('btn-env-popover'),
      envPopover: document.getElementById('env-popover'),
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

      btnDataMenu: document.getElementById('btn-data-menu'),
      dataDropdown: document.getElementById('data-dropdown'),
      btnExportJson: document.getElementById('btn-export-json'),
      inputImportJson: document.getElementById('input-import-json'),
      btnLoadDemo: document.getElementById('btn-load-demo'),
      btnClearAll: document.getElementById('btn-clear-all'),

      // 局部单次行程舞台
      localStage: document.getElementById('local-trip-stage'),
      localTripTitle: document.getElementById('local-trip-title'),
      localTripMeta: document.getElementById('local-trip-meta'),
      localRouteChain: document.getElementById('local-route-chain'),
      btnLocalPlay: document.getElementById('btn-local-play'),
      btnLocalReplay: document.getElementById('btn-local-replay'),
      chkLocalFollow: document.getElementById('chk-local-follow'),
      btnExitLocal: document.getElementById('btn-exit-local'),

      // 局部到站轻量微浮卡
      localArrivalCard: document.getElementById('local-arrival-card'),
      arrivalBadgeIcon: document.getElementById('arrival-badge-icon'),
      arrivalCityTitle: document.getElementById('arrival-city-title'),
      arrivalLegSub: document.getElementById('arrival-leg-sub'),
      arrivalNoteSnippet: document.getElementById('arrival-note-snippet'),
      btnCloseArrival: document.getElementById('btn-close-arrival'),
      btnOpenArrivalDetail: document.getElementById('btn-open-arrival-detail'),

      // 行程专辑编辑删除弹窗
      tripModal: document.getElementById('trip-modal'),
      btnCloseTripModal: document.getElementById('btn-close-trip-modal'),
      tripEditForm: document.getElementById('trip-edit-form'),
      editTripId: document.getElementById('edit-trip-id'),
      editTripTitle: document.getElementById('edit-trip-title'),
      editTripSub: document.getElementById('edit-trip-sub'),
      editTripStart: document.getElementById('edit-trip-start'),
      editTripEnd: document.getElementById('edit-trip-end'),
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
      formShorePicker: document.getElementById('form-shore-picker'),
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
      formTags: document.getElementById('form-tags'),
      formNotes: document.getElementById('form-notes'),
      formPhotoInput: document.getElementById('form-photo-input'),
      formPhotoPreviews: document.getElementById('form-photo-previews'),

      // 底部遥测与时间轴
      telemetryCoords: document.getElementById('telemetry-coords'),
      telemetryCountry: document.getElementById('telemetry-country'),
      btnGlobalTour: document.getElementById('btn-global-tour'),
      btnTourSpeed: document.getElementById('btn-tour-speed'),
      timelineDots: document.getElementById('timeline-dots'),

      toastContainer: document.getElementById('toast-container'),
    };
  }

  _applyInitialSettings() {
    const mode = this.settings.visualMode || 'fusion';
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    this.globe.setVisualMode(mode);

    const bloom = this.settings.bloomStrength ?? 0.88;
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
  }

  _renderTransportPicker() {
    this.el.transportPicker.innerHTML = Object.values(TRANSPORT_MODES)
      .map(
        (m) => `
        <button type="button" class="transport-option-btn ${m.id === this.formTransportMode ? 'selected' : ''}" data-tmode="${m.id}">
          <span>${m.icon}</span>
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
    // 地球模式切换
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        document.querySelectorAll('.mode-btn').forEach((b) =>
          b.classList.toggle('active', b.dataset.mode === mode)
        );
        this.settings.visualMode = mode;
        this.globe.setVisualMode(mode);
        saveSettings(this.settings);
      });
    });

    // 光影弹出菜单与数据下拉菜单
    this.el.btnEnvPopover.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.envPopover.classList.toggle('hidden');
      this.el.dataDropdown.classList.add('hidden');
    });

    this.el.btnDataMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.dataDropdown.classList.toggle('hidden');
      this.el.envPopover.classList.add('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!this.el.envPopover.contains(e.target) && e.target !== this.el.btnEnvPopover) {
        this.el.envPopover.classList.add('hidden');
      }
      if (!this.el.dataDropdown.contains(e.target) && e.target !== this.el.btnDataMenu) {
        this.el.dataDropdown.classList.add('hidden');
      }
      if (!this.el.citySearchResults.contains(e.target) && e.target !== this.el.inputCitySearch) {
        this.el.citySearchResults.classList.add('hidden');
      }
      if (!this.el.originSuggestions.contains(e.target) && e.target !== this.el.formOriginCity) {
        this.el.originSuggestions.classList.add('hidden');
      }
      if (!this.el.formCitySuggestions.contains(e.target) && e.target !== this.el.formCity) {
        this.el.formCitySuggestions.classList.add('hidden');
      }
    });

    this.el.sliderSun.addEventListener('input', () => {
      const val = Number(this.el.sliderSun.value);
      this.settings.sunAngle = val;
      this.globe.setSunAngle(val);
      saveSettings(this.settings);
    });

    this.el.sliderBloom.addEventListener('input', () => {
      const val = Number(this.el.sliderBloom.value);
      this.settings.bloomStrength = val;
      this.globe.setBloomStrength(val);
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

    // 成就勋章墙
    this.el.btnAchievements.addEventListener('click', () => {
      this._renderAchievementsModal();
      this.el.achievementsModal.classList.remove('hidden');
    });
    this.el.btnCloseAchievements.addEventListener('click', () => {
      this.el.achievementsModal.classList.add('hidden');
    });

    // 星球纪念海报生成
    this.el.btnPoster.addEventListener('click', async () => {
      this.showToast('✨ 正在采样 HDR 辉光星球并合成高清海报...');
      try {
        const snap = this.globe.captureCanvasDataURL();
        const posterUrl = await generateStarlightPoster(snap, this.analytics);
        this.el.lightboxTitle.textContent = '📸 我的 3D 星球足迹纪念海报';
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

    // JSON 备份导入导出与示例数据管理
    this.el.btnExportJson.addEventListener('click', async () => {
      await exportBackupJson();
      this.el.dataDropdown.classList.add('hidden');
      this.showToast('📤 已导出完整 JSON 足迹备份文件');
    });

    const handleJsonImportFile = async (file, inputEl) => {
      if (!file) return;
      try {
        await importBackupJson(file);
        await this.reloadFromStorage();
        this.flashSavedStatus();
        this.showToast('📥 分享包导入成功！已加载至本地星球');
      } catch (err) {
        this.showToast(`导入失败: ${err.message}`);
      }
      if (inputEl) inputEl.value = '';
      this.el.dataDropdown.classList.add('hidden');
    };

    this.el.inputImportJson.addEventListener('change', (e) => {
      handleJsonImportFile(e.target.files?.[0], e.target);
    });
    this.el.inputQuickImport.addEventListener('change', (e) => {
      handleJsonImportFile(e.target.files?.[0], e.target);
    });

    this.el.btnLoadDemo.addEventListener('click', async () => {
      this.stopAllPlayback();
      if (this.activeLocalTripId) this.exitLocalTripStage();
      await resetWithDemoData();
      await this.reloadFromStorage();
      this.el.dataDropdown.classList.add('hidden');
      this.showToast('🌟 已重新加载精选多交通演示行程');
    });

    this.el.btnClearAll.addEventListener('click', async () => {
      if (!confirm('确定要清空当前所有演示与个人足迹数据，从零开始记录吗？（建议先导出 JSON 备份）')) {
        return;
      }
      this.stopAllPlayback();
      if (this.activeLocalTripId) this.exitLocalTripStage();
      await clearAllUserData();
      await this.reloadFromStorage();
      this.el.rightDrawer.classList.add('hidden');
      this.el.dataDropdown.classList.add('hidden');
      this.showToast('🗑️ 已清空数据，点击「记录新足迹」或「点选地球」开启你的专属星球');
    });

    // 左侧面板折叠与标签页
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
      });
    });

    // 🎲 邂逅一处随机彼岸
    this.el.btnRandomBeyond.addEventListener('click', () => {
      const dest = pickRandomHorizonDestination(this.footprints);
      if (!dest) return;
      if (this.activeLocalTripId) this.exitLocalTripStage();
      this.globe.flyToLatLng(dest.lat, dest.lng, 180);
      this.globe.markersAndArcs.triggerArrivalBurst(dest.lat, dest.lng, '#fde68a');
      this.openFootprintForm({
        shoreType: 'beyond',
        city: dest.name,
        country: dest.country,
        countryCode: dest.code || '',
        region: dest.region || '',
        lat: dest.lat,
        lng: dest.lng,
        notes: `在无穷的球面坐标中邂逅了「${dest.name}」，或许下一次远行就会从这里启程。`,
      });
      this.showToast(`🌠 邂逅远方彼岸：${dest.name} · ${dest.country}`);
    });

    // 地球球面点击选点模式
    const togglePick = (forceState) => {
      const next = typeof forceState === 'boolean' ? forceState : !this.globe.pickingMode;
      this.globe.setPickingMode(next);
      this.el.pickingBanner.classList.toggle('hidden', !next);
      this.el.btnTogglePick.classList.toggle('active', next);
    };
    this._togglePickMode = togglePick;

    this.el.btnTogglePick.addEventListener('click', () => togglePick());
    this.el.btnCancelPick.addEventListener('click', () => togglePick(false));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.globe.pickingMode) togglePick(false);
        this.el.achievementsModal.classList.add('hidden');
        this.el.lightboxModal.classList.add('hidden');
        this.el.tripModal.classList.add('hidden');
        this.el.rightDrawer.classList.add('hidden');
      }
    });

    // 局部到站轻量微浮卡事件
    this.el.btnCloseArrival.addEventListener('click', () => {
      this.el.localArrivalCard.classList.add('hidden');
    });
    this.el.btnOpenArrivalDetail.addEventListener('click', () => {
      if (this.selectedFootprintId) {
        this.focusAndOpenFootprint(this.selectedFootprintId, false);
      }
    });

    // 行程专辑编辑与删除弹窗事件
    this.el.btnCloseTripModal.addEventListener('click', () => {
      this.el.tripModal.classList.add('hidden');
    });
    this.el.tripEditForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = this.el.editTripId.value;
      const title = this.el.editTripTitle.value.trim();
      if (!title) {
        this.showToast('请输入行程专辑名称');
        return;
      }
      const existing = this.trips.find((t) => t.id === id) || {};
      const updated = await saveTrip({
        ...existing,
        id,
        title,
        subtitle: this.el.editTripSub.value.trim(),
        startDate: this.el.editTripStart.value,
        endDate: this.el.editTripEnd.value,
      });
      const idx = this.trips.findIndex((t) => t.id === updated.id);
      if (idx >= 0) this.trips[idx] = updated;
      this.el.tripModal.classList.add('hidden');
      this.refreshAll();
      this.flashSavedStatus();
      this.showToast(`✏️ 已更新行程「${updated.title}」`);
    });
    this.el.btnDeleteTripOnly.addEventListener('click', async () => {
      const id = this.el.editTripId.value;
      await this._handleDeleteTrip(id, false);
    });
    this.el.btnDeleteTripAll.addEventListener('click', async () => {
      const id = this.el.editTripId.value;
      await this._handleDeleteTrip(id, true);
    });

    // 城市搜索（离线秒级匹配 + 在线防抖增强）
    let searchTimer = null;
    this.el.inputCitySearch.addEventListener('input', () => {
      const q = this.el.inputCitySearch.value.trim();
      const offline = searchCitiesOffline(q, 8);
      this._renderSearchDropdown(this.el.citySearchResults, offline, (city) => {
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
      });

      clearTimeout(searchTimer);
      if (q.length >= 2) {
        searchTimer = setTimeout(async () => {
          const online = await searchCitiesOnline(q);
          if (online.length > 0 && this.el.inputCitySearch.value.trim() === q) {
            const merged = [...offline];
            for (const item of online) {
              if (!merged.some((m) => Math.abs(m.lat - item.lat) < 0.08 && Math.abs(m.lng - item.lng) < 0.08)) {
                merged.push(item);
              }
            }
            this._renderSearchDropdown(this.el.citySearchResults, merged.slice(0, 10), (city) => {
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
            });
          }
        }, 380);
      }
    });

    this.el.inputCitySearch.addEventListener('focus', () => {
      const q = this.el.inputCitySearch.value.trim();
      const offline = searchCitiesOffline(q, 8);
      this._renderSearchDropdown(this.el.citySearchResults, offline, (city) => {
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
      });
    });

    // 新增足迹按钮 & 抽屉关闭
    this.el.btnNewFootprint.addEventListener('click', () => {
      this.openFootprintForm({
        shoreType: this.activeTab === 'beyond' ? 'beyond' : 'this',
        tripId: this.activeLocalTripId || '',
      });
    });

    // 表单内「此岸 / 彼岸」状态切换
    this.el.formShorePicker.querySelectorAll('.shore-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._setFormShoreType(btn.dataset.shore);
      });
    });

    // 表单「目的地城市」智能补全：离线秒匹配 + 联网 Nominatim 全球地名搜索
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
            const merged = [...offline];
            for (const item of online) {
              if (!merged.some((m) => Math.abs(m.lat - item.lat) < 0.08 && Math.abs(m.lng - item.lng) < 0.08)) {
                merged.push(item);
              }
            }
            this._renderSearchDropdown(this.el.formCitySuggestions, merged.slice(0, 8), applyCityToForm);
          }
        }, 380);
      }
    });

    // 失焦时若输入的是精确已知城市且尚未填经纬度，自动补全坐标与国家
    this.el.formCity.addEventListener('blur', () => {
      setTimeout(() => {
        const q = this.el.formCity.value.trim();
        if (!q) return;
        const hasLat = this.el.formLat.value.trim() !== '';
        const hasLng = this.el.formLng.value.trim() !== '';
        if (!hasLat && !hasLng) {
          const exact = searchCitiesOffline(q, 1).find(
            (c) => c.name.toLowerCase() === q.toLowerCase() || c.nameEn.toLowerCase() === q.toLowerCase()
          );
          if (exact) {
            this.el.formLat.value = exact.lat;
            this.el.formLng.value = exact.lng;
            if (!this.el.formCountry.value.trim()) this.el.formCountry.value = exact.country;
            if (!this.el.formRegion.value.trim()) this.el.formRegion.value = exact.region || '';
          }
        }
      }, 180);
    });

    // 经纬度框支持粘贴 "30.5728, 104.0668" 自动拆分，并自动逆地理识别国家与省份
    const tryAutoReverseGeocode = () => {
      const lat = parseFloat(this.el.formLat.value);
      const lng = parseFloat(this.el.formLng.value);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
      const geo = this.globe.reverseGeocodeLocal(lat, lng);
      if (!this.el.formCountry.value.trim() && geo.country) {
        this.el.formCountry.value = geo.country;
      }
      if (!this.el.formRegion.value.trim() && geo.region) {
        this.el.formRegion.value = geo.region;
      }
      if (!this.el.formCity.value.trim() && geo.suggestedCity) {
        this.el.formCity.value = geo.suggestedCity;
      }
    };

    this.el.formLat.addEventListener('input', () => {
      const raw = this.el.formLat.value.trim();
      const pairMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,，\s]+\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (pairMatch) {
        this.el.formLat.value = pairMatch[1];
        this.el.formLng.value = pairMatch[2];
        tryAutoReverseGeocode();
      }
    });
    this.el.formLat.addEventListener('change', tryAutoReverseGeocode);
    this.el.formLng.addEventListener('change', tryAutoReverseGeocode);

    this.el.btnCloseDrawer.addEventListener('click', () => {
      this.el.rightDrawer.classList.add('hidden');
    });

    // 表单内切换所属行程时，自动把该行程上一站预填为出发城市
    this.el.formTripSelect.addEventListener('change', () => {
      const tripId = this.el.formTripSelect.value;
      if (tripId && !this.el.formFpId.value) {
        this._prefillOriginFromTripLastStop(tripId);
      }
    });

    // 内联快速创建新行程专辑
    this.el.btnQuickNewTrip.addEventListener('click', () => {
      this.el.inlineNewTripBox.classList.toggle('hidden');
      this.el.inputNewTripTitle.focus();
    });
    this.el.btnCancelNewTrip.addEventListener('click', () => {
      this.el.inlineNewTripBox.classList.add('hidden');
    });
    this.el.btnConfirmNewTrip.addEventListener('click', async () => {
      const title = this.el.inputNewTripTitle.value.trim();
      if (!title) {
        this.showToast('请输入新行程专辑名称');
        return;
      }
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
      this.showToast(`🧭 已创建新行程「${created.title}」`);
    });

    // 表单内出发城市输入：离线秒匹配 + 联网 Nominatim 增强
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
            const merged = [...matches, ...online];
            this._renderSearchDropdown(this.el.originSuggestions, merged.slice(0, 8), onSelectOrigin);
          }
        }, 380);
      }
    });

    // 多图上传智能压缩
    this.el.formPhotoInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      this.showToast(`📷 正在高清压缩处理 ${files.length} 张照片...`);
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

    // 提交保存足迹
    this.el.footprintForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await this._handleFormSubmit();
    });

    // 单次行程局部舞台控制按钮
    this.el.btnLocalPlay.addEventListener('click', () => {
      if (this.playback.active && this.playback.type === 'local') {
        this.pausePlayback();
      } else {
        this.startLocalTripPlayback(false);
      }
    });
    this.el.btnLocalReplay.addEventListener('click', () => {
      this.startLocalTripPlayback(true);
    });
    this.el.btnExitLocal.addEventListener('click', () => {
      this.exitLocalTripStage();
    });

    // 底部全局时光巡礼与倍速控制
    this.el.btnGlobalTour.addEventListener('click', () => {
      if (this.playback.active && this.playback.type === 'global') {
        this.stopAllPlayback();
      } else {
        this.startGlobalTimelineTour();
      }
    });

    this.el.btnTourSpeed.addEventListener('click', () => {
      const speeds = [1.0, 1.8, 0.6];
      const next = speeds[(speeds.indexOf(this.playback.speed) + 1) % speeds.length];
      this.playback.speed = next;
      this.el.btnTourSpeed.textContent = `${next.toFixed(1)}x`;
    });
  }

  async reloadFromStorage() {
    const { loadAllData } = await import('../services/storage.js');
    const data = await loadAllData();
    this.trips = data.trips;
    this.footprints = data.footprints;
    this.refreshAll();
  }

  refreshAll() {
    this.analytics = computeAnalytics(this.footprints, this.trips);
    this.globe.syncData(this.footprints, this.analytics.legs);
    if (this.activeLocalTripId) {
      this.globe.markersAndArcs.setFocusedTrip(
        this.activeLocalTripId,
        this.footprints,
        this.analytics.legs
      );
      this._renderLocalStageBanner(this.activeLocalTripId);
    }
    this._renderStatsPod();
    this._renderSidebarLists();
    this._renderTimelineBar();
  }

  _renderStatsPod() {
    const a = this.analytics;
    this.el.statThisShore.textContent = a.thisShoreCount;
    this.el.statBeyondShore.innerHTML = `${a.beyondShoreCount} <small class="infinity-sym">∞</small>`;
    this.el.statCountries.textContent = a.countriesCount;
    this.el.statKm.textContent = a.totalKm.toLocaleString();
    this.el.statOrbits.textContent = a.earthCircles.toFixed(2);
    this.el.achCountPill.textContent = `${a.unlockedAchievements}/${a.achievements.length}`;

    // 渲染悬停分类交通方式里程明细条
    const maxKm = Math.max(1, ...Object.values(a.byModeKm));
    const rowsHtml = Object.values(TRANSPORT_MODES)
      .map((m) => {
        const km = Math.round(a.byModeKm[m.id] || 0);
        const cnt = a.byModeCount[m.id] || 0;
        const pct = Math.min(100, Math.round((km / maxKm) * 100));
        return `
          <div class="breakdown-row">
            <div class="breakdown-row-head">
              <span>${m.icon} ${m.label} <small style="color:#94a3b8">(${cnt}段)</small></span>
              <strong>${km.toLocaleString()} km</strong>
            </div>
            <div class="breakdown-bar-bg">
              <div class="breakdown-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');

    this.el.transportBreakdown.innerHTML = `
      <div class="breakdown-title">
        <span>多交通方式里程统计</span>
        <span>共 ${a.legs.length} 段轨迹</span>
      </div>
      ${rowsHtml}
    `;
  }

  _renderSidebarLists() {
    const thisShores = this.footprints.filter((f) => f.shoreType !== 'beyond');
    const beyondShores = this.footprints.filter((f) => f.shoreType === 'beyond');

    this.el.tabCountTrips.textContent = this.trips.length;
    this.el.tabCountThis.textContent = thisShores.length;
    this.el.tabCountBeyond.textContent = `${beyondShores.length}/∞`;

    // 1. 渲染单次行程专辑卡片
    if (this.trips.length === 0) {
      this.el.tripsList.innerHTML = `
        <div class="trip-card" style="text-align:center;color:#94a3b8;padding:24px 12px;">
          暂无单次行程专辑。<br/>点击上方「＋ 记录新足迹」创建行程，即可解锁局部微距放大动态演播！
        </div>
      `;
    } else {
      this.el.tripsList.innerHTML = this.trips
        .map((trip) => {
          const stops = this.footprints.filter((f) => f.tripId === trip.id);
          const tripLegs = this.analytics.legs.filter((l) => l.tripId === trip.id);
          const tripKm = tripLegs.reduce((s, l) => s + l.distanceKm, 0);
          const chainIcons = stops
            .map((s) => {
              const icon = TRANSPORT_MODES[s.transportMode]?.icon || '📍';
              return `${icon} ${escapeHtml(s.city)}`;
            })
            .join(' → ');
          const isFocused = this.activeLocalTripId === trip.id;

          return `
            <div class="trip-card ${isFocused ? 'active' : ''}" data-trip-id="${escapeHtml(trip.id)}">
              <div class="trip-card-head">
                <div>
                  <div class="trip-card-title">${escapeHtml(trip.title)}</div>
                  <div class="trip-card-date">${escapeHtml(trip.startDate || '')} · ${stops.length} 站 · ${tripKm.toLocaleString()} km</div>
                </div>
                <div class="trip-card-tools">
                  <button type="button" class="btn-icon-mini btn-edit-trip" data-trip-id="${escapeHtml(trip.id)}" title="编辑或删除此行程专辑">✎</button>
                  <button type="button" class="btn-icon-mini danger btn-del-trip" data-trip-id="${escapeHtml(trip.id)}" title="删除此行程专辑">🗑</button>
                </div>
              </div>
              ${trip.subtitle ? `<div class="trip-card-sub">${escapeHtml(trip.subtitle)}</div>` : ''}
              <div class="trip-modes-strip">${chainIcons || '尚未添加站点'}</div>
              <div class="trip-card-actions">
                <button class="btn-cyber-primary btn-sm full-w btn-focus-trip" data-trip-id="${escapeHtml(trip.id)}">
                  🔍 局部放大演播
                </button>
                <button class="btn-cyber-ghost btn-sm btn-add-trip-stop" data-trip-id="${escapeHtml(trip.id)}" title="向此行程追加下一站">
                  ＋ 加一站
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      this.el.tripsList.querySelectorAll('.btn-focus-trip').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.enterLocalTripStage(btn.dataset.tripId, true);
        });
      });

      this.el.tripsList.querySelectorAll('.btn-add-trip-stop').forEach((btn) => {
        btn.addEventListener('click', () => {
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

    // 2. 渲染「此岸已至」与「无尽彼岸」列表
    const renderStopCards = (listEl, items, emptyHtml) => {
      if (items.length === 0) {
        listEl.innerHTML = emptyHtml;
        return;
      }
      listEl.innerHTML = items
        .map((fp) => {
          const isBeyond = fp.shoreType === 'beyond';
          const modeCfg = TRANSPORT_MODES[fp.transportMode] || TRANSPORT_MODES.flight;
          const isSelected = fp.id === this.selectedFootprintId;
          return `
            <div class="stop-item-card ${isBeyond ? 'is-beyond' : ''} ${isSelected ? 'active' : ''}" data-fp-id="${escapeHtml(fp.id)}">
              <div class="stop-item-left">
                <div class="stop-mode-badge ${isBeyond ? 'is-beyond' : ''}" title="${isBeyond ? '彼岸向往之地' : modeCfg.label}">${isBeyond ? '🌠' : modeCfg.icon}</div>
                <div>
                  <div class="stop-title">${escapeHtml(fp.city)} <small style="color:${isBeyond ? '#fde68a' : '#7dd3fc'};font-weight:500">${escapeHtml(fp.country)}</small></div>
                  <div class="stop-meta">${escapeHtml(fp.date || '')} ${fp.originCity ? `· 自 ${escapeHtml(fp.originCity)} 启程` : ''}</div>
                </div>
              </div>
              <span style="color:${isBeyond ? '#fde68a' : '#7dd3fc'};font-size:12px;">${isBeyond ? '向往 ›' : '查看 ›'}</span>
            </div>
          `;
        })
        .join('');

      listEl.querySelectorAll('.stop-item-card').forEach((card) => {
        card.addEventListener('click', () => {
          this.focusAndOpenFootprint(card.dataset.fpId);
        });
      });
    };

    renderStopCards(
      this.el.stopsList,
      thisShores,
      `<div class="trip-card" style="text-align:center;color:#94a3b8;padding:24px 12px;">此岸尚待点亮，快去搜索城市或点击地球记下第一处足迹吧！</div>`
    );

    renderStopCards(
      this.el.beyondList,
      beyondShores,
      `<div class="trip-card" style="text-align:center;color:#fde68a;padding:24px 12px;">地球表面无穷无尽，点击上方「🎲 彼岸」随机邂逅一处远方灯塔吧！</div>`
    );
  }

  _renderTimelineBar() {
    this.el.timelineDots.innerHTML = this.footprints
      .map((fp) => {
        const icon = TRANSPORT_MODES[fp.transportMode]?.icon || '📍';
        const active = fp.id === this.selectedFootprintId ? 'active' : '';
        return `
          <button class="tl-node ${active}" data-fp-id="${escapeHtml(fp.id)}">
            ${icon} ${escapeHtml(fp.city)}
          </button>
        `;
      })
      .join('');

    this.el.timelineDots.querySelectorAll('.tl-node').forEach((node) => {
      node.addEventListener('click', () => {
        this.focusAndOpenFootprint(node.dataset.fpId);
      });
    });
  }

  /**
   * 聚焦某个足迹点并展开右侧手账详情卡片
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
    this._renderTimelineBar();
    this._openJournalDetailView(fp);
  }

  _openJournalDetailView(fp) {
    this.el.rightDrawer.classList.remove('hidden');
    this.el.footprintForm.classList.add('hidden');
    this.el.drawerViewMode.classList.remove('hidden');
    const isBeyond = fp.shoreType === 'beyond';
    this.el.drawerTitle.textContent = isBeyond ? '🌠 彼岸 · 向往之地' : '📖 此岸 · 足迹手账';

    const modeCfg = TRANSPORT_MODES[fp.transportMode] || TRANSPORT_MODES.flight;
    const leg = this.analytics.legs.find((l) => l.footprintId === fp.id);
    const trip = this.trips.find((t) => t.id === fp.tripId);

    const photosHtml =
      Array.isArray(fp.photos) && fp.photos.length > 0
        ? `
        <div class="photo-preview-grid">
          ${fp.photos
            .map(
              (p, i) => `
              <div class="photo-thumb-item">
                <img src="${p.dataUrl}" alt="${escapeHtml(fp.city)}" data-photo-idx="${i}" />
              </div>
            `
            )
            .join('')}
        </div>
      `
        : '';

    const tagsHtml =
      Array.isArray(fp.tags) && fp.tags.length > 0
        ? `<div class="journal-tags">${fp.tags.map((t) => `<span class="tag-chip"># ${escapeHtml(t)}</span>`).join('')}</div>`
        : '';

    this.el.drawerViewMode.innerHTML = `
      <div>
        <div class="journal-hero-title">${escapeHtml(fp.city)}</div>
        <div class="journal-sub-loc">
          ${escapeHtml(fp.country)} ${fp.region ? `· ${escapeHtml(fp.region)}` : ''} · ${escapeHtml(fp.date || '')}
        </div>
        <div style="font-size:11px;color:#94a3b8;margin-top:4px;font-family:Consolas,monospace;">
          ${formatLatLngTelemetry(fp.lat, fp.lng)}
        </div>
      </div>

      ${
        trip
          ? `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 11px;border-radius:9px;background:rgba(56,189,248,0.1);border:1px solid rgba(56,189,248,0.25);font-size:12px;">
          <span>🧭 所属行程：<strong>${escapeHtml(trip.title)}</strong></span>
          <button type="button" class="btn-ghost-xs" id="btn-detail-focus-trip">🔍 局部放大</button>
        </div>
      `
          : ''
      }

      <div class="journal-leg-banner">
        <div>
          <strong>${modeCfg.icon} ${modeCfg.label}</strong>
          ${leg ? ` · ${escapeHtml(leg.fromCity)} → ${escapeHtml(leg.toCity)}` : ''}
          ${fp.transportNote ? `<div style="font-size:11px;color:#7dd3fc;margin-top:2px;">${escapeHtml(fp.transportNote)}</div>` : ''}
        </div>
        ${leg ? `<strong style="color:#fde68a;">${leg.distanceKm.toLocaleString()} km</strong>` : ''}
      </div>

      ${tagsHtml}
      ${fp.notes ? `<div class="journal-story">${escapeHtml(fp.notes)}</div>` : '<div class="journal-story" style="color:#64748b;">暂无文字随笔，点击下方「编辑」添写旅途记忆与照片。</div>'}
      ${photosHtml}

      ${
        isBeyond
          ? `<button type="button" id="btn-arrive-this-shore" class="btn-cyber-primary full-w" style="border-color:rgba(251,191,36,0.65);color:#fef3c7;">✨ 抵达彼岸 · 转为我的「此岸」足迹</button>`
          : ''
      }

      <div class="journal-actions-bar">
        <button type="button" id="btn-edit-fp" class="btn-cyber-ghost full-w">✏️ 编辑足迹 / 上传照片</button>
        <button type="button" id="btn-delete-fp" class="btn-ghost-xs danger-text">🗑️ 删除</button>
      </div>
    `;

    const btnArriveShore = document.getElementById('btn-arrive-this-shore');
    if (btnArriveShore) {
      btnArriveShore.addEventListener('click', async () => {
        const updated = await saveFootprint({
          ...fp,
          shoreType: 'this',
          date: new Date().toISOString().slice(0, 10),
        });
        const idx = this.footprints.findIndex((item) => item.id === updated.id);
        if (idx >= 0) this.footprints[idx] = updated;
        this.refreshAll();
        this.flashSavedStatus();
        this.globe.markersAndArcs.triggerArrivalBurst(updated.lat, updated.lng, '#7dd3fc');
        this.focusAndOpenFootprint(updated.id, true);
        this.showToast(`🎉 欢迎抵达「${updated.city}」！彼岸已化为璀璨此岸`);
      });
    }

    const btnFocusTrip = document.getElementById('btn-detail-focus-trip');
    if (btnFocusTrip && trip) {
      btnFocusTrip.addEventListener('click', () => {
        this.enterLocalTripStage(trip.id, true);
      });
    }

    this.el.drawerViewMode.querySelectorAll('img[data-photo-idx]').forEach((imgEl) => {
      imgEl.addEventListener('click', () => {
        const idx = Number(imgEl.dataset.photoIdx);
        const photo = fp.photos[idx];
        if (photo) {
          this.el.lightboxTitle.textContent = `${fp.city} · 旅行影像`;
          this.el.lightboxImg.src = photo.dataUrl;
          this.el.btnDownloadPoster.classList.add('hidden');
          this.el.lightboxModal.classList.remove('hidden');
        }
      });
    });

    document.getElementById('btn-edit-fp').addEventListener('click', () => {
      this.openFootprintForm(fp);
    });

    document.getElementById('btn-delete-fp').addEventListener('click', async () => {
      if (!confirm(`确定要删除「${fp.city}」的足迹记录吗？`)) return;
      await removeFootprint(fp.id);
      this.footprints = this.footprints.filter((item) => item.id !== fp.id);
      this.selectedFootprintId = null;
      this.el.rightDrawer.classList.add('hidden');
      this.refreshAll();
      this.flashSavedStatus();
      this.showToast(`已移除足迹「${fp.city}」`);
    });
  }

  /**
   * 打开新建或编辑足迹抽屉
   */
  openFootprintForm(prefill = {}) {
    this.el.rightDrawer.classList.remove('hidden');
    this.el.drawerViewMode.classList.add('hidden');
    this.el.footprintForm.classList.remove('hidden');

    const isEdit = Boolean(prefill.id);
    this.el.drawerTitle.textContent = isEdit ? `✏️ 编辑足迹 · ${prefill.city}` : '✨ 记录新足迹';

    this.el.formFpId.value = prefill.id || '';
    this._setFormShoreType(prefill.shoreType === 'beyond' ? 'beyond' : 'this');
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

    // 新建且归属于某个行程时，自动把该行程最后一个站点预填为出发城市
    if (!isEdit && prefill.tripId && !prefill.originCity) {
      this._prefillOriginFromTripLastStop(prefill.tripId);
    }

    this.el.formDate.value = prefill.date || new Date().toISOString().slice(0, 10);
    this.el.formTags.value = Array.isArray(prefill.tags) ? prefill.tags.join(', ') : '';
    this.el.formNotes.value = prefill.notes || '';

    this.formPhotos = Array.isArray(prefill.photos) ? [...prefill.photos] : [];
    this._renderFormPhotoPreviews();
  }

  _setFormShoreType(shoreType) {
    this.formShoreType = shoreType === 'beyond' ? 'beyond' : 'this';
    if (!this.el.formShorePicker) return;
    this.el.formShorePicker.querySelectorAll('.shore-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.shore === this.formShoreType);
    });
  }

  _populateTripSelectOptions(selectedTripId = '') {
    const opts = ['<option value="">— 独立足迹（不归入专题行程）—</option>'];
    for (const t of this.trips) {
      const sel = t.id === selectedTripId ? 'selected' : '';
      opts.push(`<option value="${escapeHtml(t.id)}" ${sel}>🧭 ${escapeHtml(t.title)}</option>`);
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
        const idx = Number(btn.dataset.rmIdx);
        this.formPhotos.splice(idx, 1);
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
      this.showToast('请至少填写地点名称以及有效的纬度、经度');
      return;
    }

    // 允许只填名字 + 经纬度：自动通过本地全球国界/省界数据识别国家与省份
    if (!country || !region) {
      const autoGeo = this.globe.reverseGeocodeLocal(lat, lng);
      if (!country) country = autoGeo.country || '远方 / 海洋疆域';
      if (!region && autoGeo.region) region = autoGeo.region;
    }

    // 若填写了出发城市名但未点选下拉坐标，自动从离线城市库尝试补齐坐标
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
    const tripId = this.el.formTripSelect.value;
    const tripStopsCount = tripId
      ? this.footprints.filter((f) => f.tripId === tripId).length
      : 0;

    const record = {
      id: existingId || undefined,
      shoreType: this.formShoreType,
      tripId,
      order: existingId
        ? this.footprints.find((f) => f.id === existingId)?.order || tripStopsCount + 1
        : tripStopsCount + 1,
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
      tags: this.el.formTags.value
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean),
      notes: this.el.formNotes.value.trim(),
      photos: [...this.formPhotos],
    };

    const saved = await saveFootprint(record);
    const idx = this.footprints.findIndex((f) => f.id === saved.id);
    if (idx >= 0) {
      this.footprints[idx] = saved;
    } else {
      this.footprints.push(saved);
    }

    this.footprints.sort((a, b) => {
      const da = a.date || '';
      const db = b.date || '';
      if (da !== db) return da.localeCompare(db);
      return (a.order || 0) - (b.order || 0);
    });

    this.refreshAll();
    this.flashSavedStatus();
    this.globe.markersAndArcs.triggerArrivalBurst(
      saved.lat,
      saved.lng,
      saved.shoreType === 'beyond' ? '#fde68a' : '#7dd3fc'
    );
    this.focusAndOpenFootprint(saved.id, true);
    this.showToast(
      saved.shoreType === 'beyond'
        ? `🌠 已将「${saved.city}」立为远方彼岸并自动保存`
        : `🌍 已点亮此岸「${saved.city}」并自动保存！`
    );
  }

  /**
   * 进入「单次行程局部微距放大与独立动态演播舞台」
   */
  enterLocalTripStage(tripId, autoStartPlay = true) {
    const trip = this.trips.find((t) => t.id === tripId);
    const tripStops = this.footprints.filter((f) => f.tripId === tripId);
    if (!trip || tripStops.length === 0) {
      this.showToast('该行程尚无站点，请先添加站点');
      return;
    }

    this.stopAllPlayback();
    this.activeLocalTripId = tripId;
    this._wasSidebarCollapsedBeforeLocal = this.el.leftSidebar.classList.contains('collapsed');
    this.el.leftSidebar.classList.add('collapsed');
    this.el.btnCollapseLeft.textContent = '▶';
    // 局部放大浏览时自动收起右侧大抽屉，将 85%+ 视野还给 3D 沙盘地球
    this.el.rightDrawer.classList.add('hidden');
    this.el.localArrivalCard.classList.add('hidden');
    this.el.localStage.classList.remove('hidden');

    this.globe.enterLocalTripFocus(tripId, this.footprints, this.analytics.legs);
    this._renderLocalStageBanner(tripId);
    this._renderSidebarLists();

    if (autoStartPlay) {
      // 等待 1.0 秒局部沙盘俯冲镜头到位后开始从 0%->100% 动态生长轨迹演播
      this.startLocalTripPlayback(true, 0.95);
    }
  }

  _renderLocalStageBanner(tripId) {
    const trip = this.trips.find((t) => t.id === tripId);
    if (!trip) return;
    const stops = this.footprints.filter((f) => f.tripId === tripId);
    const legs = this.analytics.legs.filter((l) => l.tripId === tripId);
    const totalKm = legs.reduce((s, l) => s + l.distanceKm, 0);

    this.el.localTripTitle.textContent = trip.title;
    this.el.localTripMeta.textContent = `${stops.length} 个站点 · ${legs.length} 段行程 · 累计 ${totalKm.toLocaleString()} km`;

    // 构建可视化行程链路条（如 上海 -> ✈️ -> 成都 -> 🚄 -> 乐山 ...）
    const parts = [];
    if (legs.length > 0 && legs[0].fromCity && legs[0].fromCity !== stops[0]?.city) {
      parts.push(`<span class="chain-stop-chip" style="opacity:0.78;cursor:default;">${escapeHtml(legs[0].fromCity)}</span>`);
    }

    stops.forEach((st) => {
      const leg = legs.find((l) => l.footprintId === st.id);
      if (leg) {
        const cfg = TRANSPORT_MODES[leg.mode] || TRANSPORT_MODES.flight;
        const isPlayingLeg =
          this.playback.active &&
          this.playback.type === 'local' &&
          this.playback.legs[this.playback.currentIndex]?.id === leg.id;
        parts.push(`
          <span class="chain-leg-arrow ${isPlayingLeg ? 'playing' : ''}" data-leg-id="${escapeHtml(leg.id)}">
            ${cfg.icon} ${leg.distanceKm}km
          </span>
        `);
      }
      const isSel = st.id === this.selectedFootprintId;
      parts.push(`
        <button type="button" class="chain-stop-chip ${isSel ? 'active' : ''}" data-stop-id="${escapeHtml(st.id)}">
          ${escapeHtml(st.city)}
        </button>
      `);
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
    this.showToast('🌐 已返回完整全球星轨视图');
  }

  /**
   * 启动单次行程的逐段动态生长演播（0% -> 100% 轨迹推进 + 交通工具悬浮移动 + 到站粒子爆发）
   */
  startLocalTripPlayback(restart = false, initialDelay = 0) {
    if (!this.activeLocalTripId) return;
    const legs = this.analytics.legs.filter((l) => l.tripId === this.activeLocalTripId);
    if (legs.length === 0) {
      const onlyStop = this.footprints.find((f) => f.tripId === this.activeLocalTripId);
      if (onlyStop) this.focusAndOpenFootprint(onlyStop.id, true);
      return;
    }

    if (restart || this.playback.type !== 'local' || this.playback.currentIndex >= legs.length) {
      this.playback.currentIndex = 0;
      this.playback.legProgress = 0;
    }

    this.playback.type = 'local';
    this.playback.active = true;
    this.playback.legs = legs;
    this.playback.legIds = legs.map((l) => l.id);
    this.playback.pauseTimer = initialDelay;

    this.el.btnLocalPlay.textContent = '⏸ 暂停演播';
    this.globe.markersAndArcs.setPlaybackRouteProgress(
      this.playback.legIds,
      this.playback.currentIndex,
      this.playback.legProgress
    );
    this._renderLocalStageBanner(this.activeLocalTripId);
  }

  pausePlayback() {
    this.playback.active = false;
    this.el.btnLocalPlay.textContent = '▶ 继续演播';
    this.el.btnGlobalTour.textContent = '▶ 全局时光巡礼';
    this.el.btnGlobalTour.classList.remove('playing');
  }

  stopAllPlayback() {
    this.playback.active = false;
    this.playback.type = null;
    this.el.btnLocalPlay.textContent = '▶ 动态演播此行程';
    this.el.btnGlobalTour.textContent = '▶ 全局时光巡礼';
    this.el.btnGlobalTour.classList.remove('playing');
    this.el.floatingCarrier.classList.add('hidden');
    this.globe.markersAndArcs.clearPlaybackProgress();
  }

  /**
   * 启动全局按时间顺序自动巡礼
   */
  startGlobalTimelineTour() {
    if (this.footprints.length === 0) {
      this.showToast('暂无可巡礼的足迹点');
      return;
    }
    if (this.activeLocalTripId) {
      this.exitLocalTripStage();
    }
    this.playback.type = 'global';
    this.playback.active = true;
    this.playback.globalStops = [...this.footprints];
    this.playback.globalIndex = 0;
    this.playback.globalTimer = 0.1; // 立即飞向第一站

    this.el.btnGlobalTour.textContent = '⏸ 停止巡礼';
    this.el.btnGlobalTour.classList.add('playing');
    this.showToast('🚀 开启全局时光巡礼，按时间轴顺序重温每一站旅程');
  }

  /**
   * 每帧由 GlobeController 回调驱动：
   * 1. 推进单次行程动态轨迹生长或全局时间轴巡礼
   * 2. 更新动态交通工具悬浮遥测胶囊与城市微距 3D 屏幕标签
   */
  handleFrameUpdate({ carrier, labels, delta }) {
    // A. 驱动动态演播状态机
    if (this.playback.active) {
      if (this.playback.type === 'local') {
        if (this.playback.pauseTimer > 0) {
          this.playback.pauseTimer -= delta;
        } else {
          const activeLeg = this.playback.legs[this.playback.currentIndex];
          if (activeLeg) {
            // 每段演播时长约 2.3 秒（长距离航班略长，短途略快）
            const legDuration = Math.max(1.8, Math.min(3.4, 1.7 + activeLeg.distanceKm / 2600));
            this.playback.legProgress += (delta * this.playback.speed) / legDuration;

            if (this.playback.legProgress >= 1.0) {
              // 抵达该站！触发光点烟花迸发并在右下角显示轻量到站微浮卡（不遮挡地球）
              this.globe.markersAndArcs.setPlaybackRouteProgress(
                this.playback.legIds,
                this.playback.currentIndex,
                1.0
              );
              this.globe.markersAndArcs.triggerArrivalBurst(activeLeg.to.lat, activeLeg.to.lng);
              this.selectedFootprintId = activeLeg.footprintId;
              this.globe.markersAndArcs.setSelectedFootprint(activeLeg.footprintId);
              this._showLocalArrivalCard(activeLeg);

              this.playback.currentIndex++;
              this.playback.legProgress = 0;
              this.playback.pauseTimer = 1.05; // 到站停顿观赏 1 秒
              this._renderLocalStageBanner(this.activeLocalTripId);

              if (this.playback.currentIndex >= this.playback.legs.length) {
                // 全程演播圆满完成，保留全部完整轨迹
                this.playback.active = false;
                this.el.btnLocalPlay.textContent = '▶ 动态演播此行程';
                this.globe.markersAndArcs.clearPlaybackProgress();
                this.el.floatingCarrier.classList.add('hidden');
                this._renderLocalStageBanner(this.activeLocalTripId);
                this.showToast('🎉 该次行程全程动态演播完成！你可自由旋转微距沙盘细看');
              }
            } else {
              this.globe.markersAndArcs.setPlaybackRouteProgress(
                this.playback.legIds,
                this.playback.currentIndex,
                this.playback.legProgress
              );
            }
          }
        }
      } else if (this.playback.type === 'global') {
        this.playback.globalTimer -= delta * this.playback.speed;
        if (this.playback.globalTimer <= 0) {
          if (this.playback.globalIndex >= this.playback.globalStops.length) {
            this.stopAllPlayback();
            this.showToast('🌍 全局时光巡礼已完成');
          } else {
            const stop = this.playback.globalStops[this.playback.globalIndex];
            this.globe.markersAndArcs.triggerArrivalBurst(stop.lat, stop.lng);
            this.focusAndOpenFootprint(stop.id, true);
            this.playback.globalIndex++;
            this.playback.globalTimer = 2.8;
          }
        }
      }
    }

    // B. 更新动态交通工具载体悬浮遥测胶囊
    if (carrier && this.playback.active && this.playback.type === 'local') {
      this.el.floatingCarrier.classList.remove('hidden');
      this.el.floatingCarrier.style.left = `${carrier.x.toFixed(1)}px`;
      this.el.floatingCarrier.style.top = `${carrier.y.toFixed(1)}px`;
      this.el.carrierIcon.textContent = carrier.icon;
      this.el.carrierRoute.textContent = `${carrier.fromCity} → ${carrier.toCity}`;
      const notePrefix = carrier.transportNote ? `${carrier.transportNote} · ` : `${carrier.modeLabel} · `;
      this.el.carrierMeta.textContent = `${notePrefix}${carrier.currentKm.toLocaleString()} / ${carrier.totalKm.toLocaleString()} km`;

      if (this.el.chkLocalFollow.checked) {
        this.globe.followWorldPointSoftly(carrier.worldPos, delta);
      }
    } else {
      this.el.floatingCarrier.classList.add('hidden');
    }

    // C. 渲染局部微距/选中站点的 3D 城市悬浮标签
    if (labels && labels.length > 0) {
      this.el.cityLabelsLayer.innerHTML = labels
        .map((lb) => {
          const orderHtml = lb.order ? `<span class="city-pin-order">${lb.order}</span>` : '';
          return `
            <div class="city-pin-label ${lb.isSelected ? 'is-selected' : ''}" style="left:${lb.x.toFixed(1)}px;top:${lb.y.toFixed(1)}px;">
              ${orderHtml}${escapeHtml(lb.city)}
            </div>
          `;
        })
        .join('');
    } else {
      this.el.cityLabelsLayer.innerHTML = '';
    }
  }

  handleTelemetryUpdate({ lat, lng, country }) {
    this.el.telemetryCoords.textContent = formatLatLngTelemetry(lat, lng);
    this.el.telemetryCountry.textContent = country || '海洋 / 未知疆域';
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
    this.showToast(
      `🎯 已拾取坐标 ${formatLatLngTelemetry(pickInfo.lat, pickInfo.lng)} ${pickInfo.country ? `(${pickInfo.country})` : ''}`
    );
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

  openTripModal(tripId) {
    const trip = this.trips.find((t) => t.id === tripId);
    if (!trip) return;
    this.el.editTripId.value = trip.id;
    this.el.editTripTitle.value = trip.title || '';
    this.el.editTripSub.value = trip.subtitle || '';
    this.el.editTripStart.value = trip.startDate || '';
    this.el.editTripEnd.value = trip.endDate || '';
    this.el.tripModal.classList.remove('hidden');
  }

  async _handleDeleteTrip(tripId, deleteStops = false, askConfirm = true) {
    const trip = this.trips.find((t) => t.id === tripId);
    if (!trip) return;
    if (askConfirm) {
      const msg = deleteStops
        ? `确定要彻底删除行程「${trip.title}」以及该行程内的全部足迹站点吗？`
        : `确定要删除行程专辑「${trip.title}」吗？（下属站点将保留为独立足迹）`;
      if (!confirm(msg)) return;
    }

    if (this.activeLocalTripId === tripId) {
      this.exitLocalTripStage();
    }
    await removeTrip(tripId, deleteStops);
    this.el.tripModal.classList.add('hidden');
    await this.reloadFromStorage();
    this.flashSavedStatus();
    this.showToast(
      deleteStops
        ? `🗑️ 已删除行程「${trip.title}」及其下属站点`
        : `🗑️ 已移除行程专辑「${trip.title}」（站点已保留）`
    );
  }

  _showLocalArrivalCard(leg) {
    const fp = this.footprints.find((f) => f.id === leg.footprintId);
    if (!fp) return;
    const modeCfg = TRANSPORT_MODES[leg.mode] || TRANSPORT_MODES.flight;
    this.el.arrivalBadgeIcon.textContent = modeCfg.icon;
    this.el.arrivalCityTitle.textContent = `${fp.city} · ${fp.country}`;
    this.el.arrivalLegSub.textContent = `${leg.fromCity} → ${leg.toCity} · ${leg.distanceKm.toLocaleString()} km`;
    this.el.arrivalNoteSnippet.textContent = fp.notes || '点击下方按钮查看该站完整手账与旅行照片。';
    this.el.localArrivalCard.classList.remove('hidden');
  }

  handleGlobeBackgroundClick() {
    // 仅在阅读手账模式（非表单编辑状态）时，点击地球空白处顺手收起右侧遮挡抽屉
    const drawerOpen = !this.el.rightDrawer.classList.contains('hidden');
    const isViewingJournal = !this.el.drawerViewMode.classList.contains('hidden');
    if (drawerOpen && isViewingJournal) {
      this.el.rightDrawer.classList.add('hidden');
    }
  }

  flashSavedStatus() {
    if (!this.el.saveStatusPill) return;
    this.el.saveStatusPill.classList.add('saving');
    this.el.saveStatusText.textContent = '已写入本地库';
    clearTimeout(this._saveFlashTimer);
    this._saveFlashTimer = setTimeout(() => {
      this.el.saveStatusPill.classList.remove('saving');
      this.el.saveStatusText.textContent = '自动保存';
    }, 1600);
  }

  showToast(message) {
    const div = document.createElement('div');
    div.className = 'toast-msg';
    div.textContent = message;
    this.el.toastContainer.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity 0.3s';
      setTimeout(() => div.remove(), 320);
    }, 2900);
  }
}
