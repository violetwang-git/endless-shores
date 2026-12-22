import {
  FIRSTS_PRESET_TYPES,
  computeExactAge,
  resolveCanonicalCity,
} from '../utils/reunion.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDotDate(dateStr = '') {
  return dateStr ? dateStr.replace(/-/g, '.') : '—';
}

/**
 * 构建城市详情抽屉中的「城市记忆档案」（仅当独立访问 >= 2 次时展示）
 */
export function renderCityMemoryArchiveHtml(fp, reunionIndex) {
  if (!fp || !reunionIndex || fp.shoreType === 'beyond') return '';
  const canon = resolveCanonicalCity(fp.city, fp.country, fp.lat, fp.lng);
  const arch = reunionIndex.citiesMap.get(canon.key);
  if (!arch || arch.totalVisits < 2) return '';

  const titleText = arch.cityEn
    ? `${escapeHtml(arch.cityEn)} · ${escapeHtml(arch.cityZh)}`
    : escapeHtml(arch.cityZh);
  const homeTag = arch.isHometown
    ? `<span style="font-size:10.5px;color:var(--champagne);opacity:0.85;">故乡</span>`
    : '';

  const stayRow = arch.hasStayData
    ? `<div class="cma-row"><span>累计停留</span><strong class="mono-num">${arch.totalStayDays} 天</strong></div>`
    : '';

  const gapNote = arch.maxGapBasis !== 'leave' ? '（按抵达日计）' : '';
  const gapRow =
    arch.maxGapDays > 0
      ? `<div class="cma-row"><span>最长分别</span><strong class="mono-num">${arch.maxGapDays} 天${gapNote}</strong></div>`
      : '';

  return `
    <div class="city-memory-archive">
      <div class="cma-title">
        <span>${titleText}</span>
        ${homeTag}
      </div>
      <div class="cma-grid">
        <div class="cma-row"><span>第一次相遇</span><strong class="mono-num">${escapeHtml(fmtDotDate(arch.firstVisitDate))}</strong></div>
        <div class="cma-row"><span>最近一次重逢</span><strong class="mono-num">${escapeHtml(fmtDotDate(arch.lastVisitDate))}</strong></div>
        <div class="cma-row"><span>共抵达</span><strong class="mono-num">${arch.totalVisits} 次</strong></div>
        ${stayRow}
        ${gapRow}
      </div>
      <div class="cma-epigraph en-serif-italic">Some places become familiar with time.</div>
    </div>
  `;
}

/**
 * 渲染左侧栏二级页面：「重逢 · Reunion」统计与「人生初见 · Firsts」纪念节点
 */
export function renderReunionAndFirstsSidebar({
  container,
  reunionIndex,
  firsts = [],
  suggestions = [],
  userProfile = {},
  expandedStatKey = '',
  callbacks = {},
}) {
  if (!container || !reunionIndex) return;
  const st = reunionIndex.stats;
  const cards = [];

  if (st.mostVisitedAway) {
    const a = st.mostVisitedAway;
    const dates = a.visits.map((v) => v.arriveDate).filter(Boolean);
    cards.push({
      key: 'mostVisitedAway',
      kicker: '最常回到的异乡',
      title: `${a.cityZh}${a.cityEn ? ` · ${a.cityEn}` : ''}`,
      badge: `${a.totalVisits} 次`,
      sub: `${a.country} · 最近重逢 ${fmtDotDate(a.lastVisitDate)}`,
      lat: a.lat,
      lng: a.lng,
      fpId: a.footprints[a.footprints.length - 1]?.id,
      dates,
    });
  }

  if (st.longestReunion) {
    const a = st.longestReunion;
    const dates = a.visits.map((v) => v.arriveDate).filter(Boolean);
    const basis = a.maxGapBasis === 'leave' ? '离开至重逢' : '两次抵达间隔';
    cards.push({
      key: 'longestReunion',
      kicker: '最漫长的重逢',
      title: `${a.cityZh}${a.cityEn ? ` · ${a.cityEn}` : ''}`,
      badge: `${a.maxGapDays} 天`,
      sub: `${basis} · 共抵达 ${a.totalVisits} 次`,
      lat: a.lat,
      lng: a.lng,
      fpId: a.footprints[a.footprints.length - 1]?.id,
      dates,
    });
  }

  if (st.repeatedRoute) {
    const r = st.repeatedRoute;
    const dates = r.footprints.map((f) => f.date).filter(Boolean);
    cards.push({
      key: 'repeatedRoute',
      kicker: '反复走过的路',
      title: `${r.fromCity} → ${r.toCity}`,
      badge: `${r.count} 次`,
      sub: `跨越时间的熟悉轨迹`,
      lat: (r.fromLat + r.toLat) * 0.5,
      lng: (r.fromLng + r.toLng) * 0.5,
      fpId: r.footprints[r.footprints.length - 1]?.id,
      dates,
    });
  }

  if (st.familiarStation) {
    const s = st.familiarStation;
    cards.push({
      key: 'familiarStation',
      kicker: '最熟悉的站台',
      title: s.name,
      badge: `${s.count} 次`,
      sub: `${s.city} · 铁道记忆`,
      lat: s.lat,
      lng: s.lng,
      fpId: s.footprints[s.footprints.length - 1]?.id,
      dates: s.footprints.map((f) => f.date).filter(Boolean),
    });
  }

  if (st.familiarTerminal) {
    const t = st.familiarTerminal;
    cards.push({
      key: 'familiarTerminal',
      kicker: '最熟悉的航站楼',
      title: t.name,
      badge: `${t.count} 次`,
      sub: `云端起降的印记`,
      lat: t.lat,
      lng: t.lng,
      fpId: t.footprints[t.footprints.length - 1]?.id,
      dates: t.footprints.map((f) => f.date).filter(Boolean),
    });
  }

  if (st.furthestNightFromHome) {
    const f = st.furthestNightFromHome;
    const a = f.archive;
    cards.push({
      key: 'furthestNight',
      kicker: '与故乡最远的一夜',
      title: `${a.cityZh} · ${a.country}`,
      badge: `${f.distanceKm.toLocaleString()} km`,
      sub: `距故乡 ${reunionIndex.homeCanon?.cityZh || ''} 最远的驻留`,
      lat: a.lat,
      lng: a.lng,
      fpId: a.footprints[a.footprints.length - 1]?.id,
      dates: a.visits.map((v) => v.arriveDate).filter(Boolean),
    });
  }

  if (st.unexpectedReunions && st.unexpectedReunions.length > 0) {
    const u = st.unexpectedReunions[st.unexpectedReunions.length - 1];
    cards.push({
      key: 'unexpectedReunion',
      kicker: '曾经以为不会再来的地方',
      title: `${u.cityZh} · ${u.country}`,
      badge: fmtDotDate(u.date),
      sub: u.note ? u.note.slice(0, 34) : '命运般的再度重逢',
      lat: u.lat,
      lng: u.lng,
      fpId: u.footprint?.id,
      dates: st.unexpectedReunions.map((x) => `${x.cityZh} ${x.date}`),
    });
  }

  // 所有重逢城市列表
  const multiCities = Array.from(reunionIndex.citiesMap.values())
    .filter((c) => c.totalVisits >= 2)
    .sort((a, b) => b.totalVisits - a.totalVisits || (b.lastVisitDate || '').localeCompare(a.lastVisitDate || ''));

  const statsHtml =
    cards.length > 0
      ? cards
          .map((c) => {
            const isExp = expandedStatKey === c.key;
            const chipsHtml =
              isExp && c.dates.length
                ? `<div class="reunion-detail-expand">
                    <div class="reunion-visit-chip-row">
                      ${c.dates.map((d) => `<span class="reunion-visit-chip mono-num">${escapeHtml(d)}</span>`).join('')}
                    </div>
                    ${c.fpId ? `<button type="button" class="btn-plain-text accent-champagne" data-open-reunion-fp="${escapeHtml(c.fpId)}" style="align-self:flex-start;padding:2px 0;">查看城市馆藏 →</button>` : ''}
                  </div>`
                : '';
            return `
              <div class="reunion-stat-card" data-stat-key="${escapeHtml(c.key)}" data-lat="${c.lat}" data-lng="${c.lng}" data-fp-id="${escapeHtml(c.fpId || '')}">
                <div class="reunion-stat-kicker">${escapeHtml(c.kicker)}</div>
                <div class="reunion-stat-main">
                  <span>${escapeHtml(c.title)}</span>
                  <span class="reunion-stat-badge">${escapeHtml(c.badge)}</span>
                </div>
                <div class="reunion-stat-sub">${escapeHtml(c.sub)}</div>
                ${chipsHtml}
              </div>
            `;
          })
          .join('')
      : `<div class="trip-card" style="text-align:center;color:var(--text-muted);padding:18px 12px;font-size:12px;">
          当你在不同旅程中再次回到同一座城市，重逢的时间档案会在这里静静生长。
        </div>`;

  const multiCitiesHtml =
    multiCities.length > 0
      ? `<div class="reunion-section-head" style="margin-top:10px;">
          <span>重逢城市档案 (${multiCities.length})</span>
        </div>
        ${multiCities
          .map((c) => {
            const latestFp = c.footprints[c.footprints.length - 1];
            return `
              <div class="stop-item-card" data-reunion-city-fp="${escapeHtml(latestFp?.id || '')}">
                <div class="stop-item-left">
                  <div>
                    <div class="stop-title">${escapeHtml(c.cityZh)} <small style="color:var(--champagne);">${c.isHometown ? '故乡 · ' : ''}${c.totalVisits} 次抵达</small></div>
                    <div class="stop-meta">${fmtDotDate(c.firstVisitDate)} — ${fmtDotDate(c.lastVisitDate)}${c.maxGapDays > 0 ? ` · 最长分别 ${c.maxGapDays} 天` : ''}</div>
                  </div>
                </div>
                <span style="color:var(--text-muted);font-size:12px;">›</span>
              </div>
            `;
          })
          .join('')}`
      : '';

  const suggestHtml =
    suggestions.length > 0
      ? suggestions
          .map(
            (s, i) => `
          <div class="firsts-suggest-card">
            <div style="display:flex;justify-content:space-between;gap:6px;">
              <strong style="color:var(--champagne);font-weight:500;">✦ 识别建议：${escapeHtml(s.title)}</strong>
              <span class="mono-num" style="color:var(--text-muted);font-size:10.5px;">${escapeHtml(s.date)}</span>
            </div>
            <div style="color:var(--text-muted);margin-top:2px;">${escapeHtml(s.city)} · ${escapeHtml(s.note || '')}</div>
            <div class="firsts-suggest-actions">
              <button type="button" class="btn-plain-text accent-champagne" data-confirm-suggest="${i}">确认收入</button>
              <button type="button" class="btn-plain-text" data-edit-suggest="${i}">修改</button>
              <button type="button" class="btn-plain-text" data-ignore-suggest="${escapeHtml(s.autoKey)}" style="opacity:0.65;">忽略</button>
            </div>
          </div>
        `
          )
          .join('')
      : '';

  const sortedFirsts = [...firsts].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const firstsListHtml =
    sortedFirsts.length > 0
      ? sortedFirsts
          .map((f) => {
            const ageInfo = userProfile?.birthDate ? computeExactAge(userProfile.birthDate, f.date) : null;
            const ageBadge = ageInfo && !ageInfo.isPreBirth ? ` · ${ageInfo.labelZh}` : '';
            return `
              <div class="stop-item-card" data-open-first-id="${escapeHtml(f.id)}">
                <div class="stop-item-left">
                  <span style="color:var(--champagne);font-size:13px;margin-right:6px;">✦</span>
                  <div>
                    <div class="stop-title">${escapeHtml(f.title)}</div>
                    <div class="stop-meta">${escapeHtml(f.date || '')}${ageBadge} · ${escapeHtml(f.city || '')}${f.isEstimate ? '（估算）' : ''}</div>
                  </div>
                </div>
                <span style="color:var(--text-muted);font-size:12px;">›</span>
              </div>
            `;
          })
          .join('')
      : `<div style="font-size:11.5px;color:var(--text-muted);padding:8px 6px;">记录旅途中具有纪念意义的「第一次」，它们会化作时间轴上的香槟金四芒星。</div>`;

  container.innerHTML = `
    <div class="reunion-section-head">
      <span>重逢 · <em class="en-serif-italic">Reunion</em></span>
      ${reunionIndex.homeCanon ? `<span style="color:var(--champagne);">故乡：${escapeHtml(reunionIndex.homeCanon.cityZh)}</span>` : ''}
    </div>
    ${statsHtml}
    ${multiCitiesHtml}

    <div class="reunion-section-head" style="margin-top:14px;border-top:1px solid rgba(255,255,255,0.07);padding-top:10px;">
      <span>人生初见 · <em class="en-serif-italic">Firsts</em></span>
      <button type="button" id="btn-inline-add-first" class="btn-plain-text accent-champagne">+ 记录初见</button>
    </div>
    ${suggestHtml}
    ${firstsListHtml}
  `;

  container.querySelectorAll('.reunion-stat-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-open-reunion-fp]')) return;
      const key = card.dataset.statKey;
      const lat = parseFloat(card.dataset.lat);
      const lng = parseFloat(card.dataset.lng);
      callbacks.onSelectStatCard?.(key, lat, lng, card.dataset.fpId);
    });
  });

  container.querySelectorAll('[data-open-reunion-fp], [data-reunion-city-fp]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const fpId = el.dataset.openReunionFp || el.dataset.reunionCityFp;
      if (fpId) callbacks.onOpenFootprint?.(fpId);
    });
  });

  container.querySelector('#btn-inline-add-first')?.addEventListener('click', () => {
    callbacks.onAddFirst?.();
  });

  container.querySelectorAll('[data-confirm-suggest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = suggestions[Number(btn.dataset.confirmSuggest)];
      if (s) callbacks.onConfirmSuggestion?.(s);
    });
  });

  container.querySelectorAll('[data-edit-suggest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = suggestions[Number(btn.dataset.editSuggest)];
      if (s) callbacks.onEditSuggestion?.(s);
    });
  });

  container.querySelectorAll('[data-ignore-suggest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onIgnoreSuggestion?.(btn.dataset.ignoreSuggest);
    });
  });

  container.querySelectorAll('[data-open-first-id]').forEach((card) => {
    card.addEventListener('click', () => {
      callbacks.onOpenFirst?.(card.dataset.openFirstId);
    });
  });
}

export function getPresetMetaById(presetId) {
  return FIRSTS_PRESET_TYPES.find((p) => p.id === presetId) || FIRSTS_PRESET_TYPES[FIRSTS_PRESET_TYPES.length - 1];
}
