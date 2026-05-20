/**
 * ui.js
 * ======
 * UI 렌더링 헬퍼 모음.
 * - 매핑 리스트 렌더
 * - 시퀀서 상태 시각화
 * - 감지 결과 칩 렌더
 * - 통계 업데이트
 * - 로그 출력
 * - 토스트 알림
 * - 모달 열기/닫기
 */

// ════════════════════════════════════════════
// LOG
// ════════════════════════════════════════════
const UILog = (() => {
  const MAX_LINES = 200;

  function add(message, type = 'info') {
    const container = document.getElementById('log-container');
    if (!container) return;

    const entry = document.createElement('div');
    entry.className = `log-entry log-${type}`;
    const now = new Date();
    const ts  = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}:${now.getSeconds().toString().padStart(2,'0')}`;
    entry.textContent = `[${ts}] ${message}`;
    container.appendChild(entry);

    // 최대 줄 수 초과 시 오래된 것 삭제
    while (container.children.length > MAX_LINES) {
      container.removeChild(container.firstChild);
    }
    // 스크롤 하단 유지
    container.scrollTop = container.scrollHeight;
  }

  function clear() {
    const container = document.getElementById('log-container');
    if (container) container.innerHTML = '';
  }

  return { add, clear };
})();


// ════════════════════════════════════════════
// TOAST
// ════════════════════════════════════════════
function showToast(message, type = 'info', durationMs = 3000) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', info: 'fa-info-circle', warn: 'fa-exclamation-triangle' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<i class="fas ${icons[type] || icons.info}"></i><span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.transition = 'all 0.3s ease';
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(40px)';
    setTimeout(() => toast.remove(), 300);
  }, durationMs);
}


// ════════════════════════════════════════════
// MAPPING LIST
// ════════════════════════════════════════════
function renderMappingList(labelToMotion, onDelete) {
  const list = document.getElementById('mapping-list');
  if (!list) return;
  list.innerHTML = '';

  const entries = Object.entries(labelToMotion);
  if (entries.length === 0) {
    list.innerHTML = '<div class="no-detect">매핑 없음</div>';
    return;
  }

  entries.forEach(([label, info]) => {
    const motionNum = typeof info === 'object' ? info.motion : info;
    const desc      = typeof info === 'object' ? info.desc   : '';

    const item = document.createElement('div');
    item.className = 'mapping-item';
    item.innerHTML = `
      <span class="mapping-label">${label}</span>
      <span class="mapping-arrow">→</span>
      <span class="mapping-motion">${motionNum}</span>
      ${desc ? `<span class="mapping-desc">${desc}</span>` : ''}
      <button class="mapping-del" title="삭제"><i class="fas fa-times"></i></button>
    `;
    item.querySelector('.mapping-del').addEventListener('click', () => {
      if (onDelete) onDelete(label);
    });
    list.appendChild(item);
  });

  // HUD 매핑 바 업데이트
  updateHudMappingBar(labelToMotion);
}

function updateHudMappingBar(labelToMotion) {
  const bar = document.getElementById('hud-mapping-bar');
  if (!bar) return;
  const parts = Object.entries(labelToMotion).map(([label, info]) => {
    const m = typeof info === 'object' ? info.motion : info;
    return `${label}→${m}번`;
  });
  bar.textContent = parts.length
    ? `매핑: ${parts.join('  |  ')}`
    : '매핑: (없음)';
}


// ════════════════════════════════════════════
// SEQUENCER UI
// ════════════════════════════════════════════
function updateSequencerUI(sequencer) {
  const idleEl   = document.getElementById('sm-idle');
  const actionEl = document.getElementById('sm-action');
  const returnEl = document.getElementById('sm-return');
  const progressBar  = document.getElementById('seq-progress-bar');
  const timerLabel   = document.getElementById('seq-timer-label');
  const currentMotion = document.getElementById('seq-current-motion');
  const triggerCount = document.getElementById('seq-trigger-count');
  const packetCount  = document.getElementById('seq-packet-count');

  // 상태 활성화
  [idleEl, actionEl, returnEl].forEach(el => el?.classList.remove('active'));
  const state = sequencer.state;
  if (state === MotionSequencer.STATE_IDLE)   idleEl?.classList.add('active');
  if (state === MotionSequencer.STATE_ACTION) actionEl?.classList.add('active');
  if (state === MotionSequencer.STATE_RETURN) returnEl?.classList.add('active');

  // 프로그레스 바
  if (progressBar) {
    const pct = (sequencer.progressRatio * 100).toFixed(1);
    progressBar.style.width = `${pct}%`;

    // 색상 변경
    if (state === MotionSequencer.STATE_ACTION) {
      progressBar.style.background = 'linear-gradient(90deg, #ffd600, #ff8800)';
    } else if (state === MotionSequencer.STATE_RETURN) {
      progressBar.style.background = 'linear-gradient(90deg, #a855f7, #6600cc)';
    } else {
      progressBar.style.background = 'linear-gradient(90deg, var(--accent-cyan), var(--accent-green))';
    }
  }

  // 타이머 레이블
  if (timerLabel) timerLabel.textContent = sequencer.statusMessage;

  // 현재 모션
  if (currentMotion) {
    currentMotion.textContent = sequencer.currentMotion
      ? `#${sequencer.currentMotion} — ${PacketBuilder.getMotionName(sequencer.currentMotion)}`
      : '-';
  }

  // 카운터
  if (triggerCount) triggerCount.textContent = sequencer.triggerCount;
  if (packetCount)  packetCount.textContent  = window.appState?.robot?.packetCount ?? 0;

  // HUD 업데이트
  const hudSeq = document.getElementById('hud-seq-status');
  if (hudSeq) hudSeq.textContent = sequencer.statusMessage;  // motion-sequencer.js 에서 한국어 반환
}


// ════════════════════════════════════════════
// DETECTION CHIPS
// ════════════════════════════════════════════
function renderDetectionChips(predictions, labelToMotion, topLabel) {
  const list = document.getElementById('detection-list');
  if (!list) return;

  if (!predictions || predictions.length === 0) {
    list.innerHTML = '<div class="no-detect">감지된 객체가 없습니다</div>';
    return;
  }

  // 중복 클래스 합산 (같은 클래스 최고 conf)
  const classMap = {};
  predictions.forEach(p => {
    if (!classMap[p.class] || classMap[p.class] < p.score) {
      classMap[p.class] = p.score;
    }
  });

  list.innerHTML = '';
  Object.entries(classMap)
    .sort((a, b) => b[1] - a[1])
    .forEach(([cls, conf]) => {
      const isMapped = labelToMotion[cls] !== undefined;
      const isTop    = cls === topLabel;

      const chip = document.createElement('div');
      chip.className = `detect-chip${isMapped ? ' mapped' : ''}${isTop ? ' top-detect' : ''}`;
      chip.innerHTML = `
        ${isMapped ? '<i class="fas fa-link" style="font-size:9px"></i>' : ''}
        ${cls}
        <span class="detect-conf">${(conf * 100).toFixed(0)}%</span>
      `;
      list.appendChild(chip);
    });

  // HUD Top 업데이트
  const hudTop = document.getElementById('hud-top-label');
  if (hudTop) {
    if (topLabel) {
      const info = labelToMotion[topLabel];
      const m = info ? (typeof info === 'object' ? info.motion : info) : '';
      hudTop.textContent = `최우선: ${topLabel} (${(classMap[topLabel]*100).toFixed(0)}%)${m ? ` → 모션 ${m}번` : ''}`;
    } else {
      hudTop.textContent = '최우선 객체: -';
    }
  }
}


// ════════════════════════════════════════════
// STATS
// ════════════════════════════════════════════
function renderStats(statsMap) {
  const list = document.getElementById('stats-list');
  if (!list) return;

  const entries = Object.entries(statsMap).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    list.innerHTML = '<div class="no-detect">통계 없음</div>';
    return;
  }

  const maxCount = Math.max(...Object.values(statsMap));
  list.innerHTML = '';
  entries.forEach(([label, count]) => {
    const pct = maxCount > 0 ? (count / maxCount * 100).toFixed(0) : 0;
    const item = document.createElement('div');
    item.className = 'stat-item';
    item.innerHTML = `
      <span class="stat-label">${label}</span>
      <div class="stat-bar-outer"><div class="stat-bar-inner" style="width:${pct}%"></div></div>
      <span class="stat-count">${count}</span>
    `;
    list.appendChild(item);
  });
}


// ════════════════════════════════════════════
// SERIAL STATUS
// ════════════════════════════════════════════
function setSerialStatus(connected, label = '') {
  const dot  = document.getElementById('serial-dot');
  const text = document.getElementById('serial-status-text');
  const badge = document.getElementById('system-status-badge');

  if (dot)  dot.className  = `status-dot ${connected ? 'online' : 'offline'}`;
  if (text) text.textContent = connected ? (label || '연결됨') : (label || '연결되지 않음');

  if (badge) {
    badge.className = `header-status${connected ? ' online' : ''}`;
    badge.querySelector('.dot') && (badge.querySelector('.dot').style.background = connected ? 'var(--accent-green)' : 'var(--text-dim)');
    const span = badge.querySelectorAll('span')[1];
    if (span) span.textContent = connected ? ' 시스템 온라인' : ' 시스템 오프라인';
  }
}


// ════════════════════════════════════════════
// MODAL
// ════════════════════════════════════════════
function openMappingModal(editLabel = null, editData = null) {
  const modal  = document.getElementById('mapping-modal');
  const title  = document.getElementById('modal-title');
  const select = document.getElementById('modal-label-select');
  const motionInput = document.getElementById('modal-motion-num');
  const descInput   = document.getElementById('modal-desc');

  // COCO 클래스 채우기
  if (select.options.length === 0) {
    COCO_CLASSES.forEach(cls => {
      const opt = document.createElement('option');
      opt.value = cls;
      opt.textContent = cls;
      select.appendChild(opt);
    });
  }

  if (editLabel) {
    title.innerHTML = '<i class="fas fa-edit"></i> 매핑 편집';
    select.value = editLabel;
    motionInput.value = typeof editData === 'object' ? editData.motion : editData;
    descInput.value   = typeof editData === 'object' ? (editData.desc || '') : '';
  } else {
    title.innerHTML = '<i class="fas fa-plus-circle"></i> 매핑 추가';
    select.value      = 'person';
    motionInput.value = 19;
    descInput.value   = '';
  }

  modal.classList.remove('hidden');
}

function closeMappingModal() {
  document.getElementById('mapping-modal')?.classList.add('hidden');
}


// ════════════════════════════════════════════
// PACKET PREVIEW
// ════════════════════════════════════════════
function showPacketPreview(motionIndex) {
  const box    = document.getElementById('packet-preview');
  const hexDiv = document.getElementById('packet-hex');
  if (!box || !hexDiv) return;

  box.classList.remove('hidden');
  const packet  = PacketBuilder.build(motionIndex);
  const hexStr  = PacketBuilder.toHexString(packet);
  const bytes   = hexStr.split(' ');

  // 색깔 강조: 헤더(4), 예약(4), 커맨드(3), 모션(1), 예약(1), 속도(1), 체크섬(1)
  const colored = bytes.map((b, i) => {
    let color = '';
    if (i < 4)       color = '#a855f7';  // header
    else if (i < 8)  color = '#5a7a99';  // reserved
    else if (i < 11) color = '#00d4ff';  // cmd
    else if (i === 11) color = '#ffd600'; // motion index
    else if (i === 13) color = '#00ff88'; // speed
    else if (i === 14) color = '#ff3b5c'; // checksum
    else               color = '#5a7a99';

    return color ? `<span style="color:${color}">${b}</span>` : b;
  });

  hexDiv.innerHTML = colored.join(' ');
}
