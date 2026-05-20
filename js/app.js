/**
 * app.js
 * =======
 * 메인 애플리케이션 진입점.
 * ★ 실제 Web Serial API 전용 — 시뮬레이터 없음
 */

// ════════════════════════════════════════════════
// 전역 상태
// ════════════════════════════════════════════════
window.appState = {
  labelToMotion: {
    'person':     { motion: 19, desc: '인사' },
    'bottle':     { motion: 18, desc: '손흔들기' },
    'cell phone': { motion: 20, desc: '사용자 정의 #20' },
  },
  confThreshold:  0.60,
  actionHoldSec:  7,
  returnHoldSec:  3,
  returnMotion:   1,
  baudRate:       115200,

  robot:        null,   // HumanoidRobotWebSerial 인스턴스
  sequencer:    null,
  detector:     new ObjectDetector(),
  webcam:       null,
  isDetecting:  false,
  isAutoMode:   false,
  prevTopLabel: '',
  detectionStats: {},
};

const S = window.appState;

// ════════════════════════════════════════════════
// 초기화
// ════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  loadFromStorage();
  initWebcam();
  initRobot();           // ★ 실제 시리얼 전용
  bindEvents();
  renderMappingList(S.labelToMotion, deleteMapping);
  syncParamUI();
  startMainLoop();
  checkWebSerialSupport();
  UILog.add('[시스템] 초기화 완료. 카메라 시작 후 AI 모델을 로드하세요.', 'info');
});

// ════════════════════════════════════════════════
// 웹캠
// ════════════════════════════════════════════════
function initWebcam() {
  const videoEl  = document.getElementById('webcam-video');
  const canvasEl = document.getElementById('detection-canvas');
  S.webcam   = new WebcamManager(videoEl);
  S.detector.init(videoEl, canvasEl);

  S.detector.onFpsUpdate = (fps) => {
    const el = document.getElementById('fps-counter');
    if (el) el.innerHTML = `<i class="fas fa-tachometer-alt"></i> ${fps} FPS`;
  };
  S.detector.onDetections = handleDetections;
  S.detector.onError = (err) => {
    UILog.add(`[감지 오류] ${err.message}`, 'error');
    showToast(`감지 오류: ${err.message}`, 'error', 4000);
  };
}

// ════════════════════════════════════════════════
// ★ 로봇 초기화 — 실제 Web Serial 전용
// ════════════════════════════════════════════════
function initRobot() {
  // 인스턴스만 생성. connect()는 버튼 클릭 시 호출.
  S.robot = new HumanoidRobotWebSerial(S.baudRate);
  bindRobotCallbacks(S.robot);

  S.sequencer = new MotionSequencer(S.robot, {
    returnMotion:  S.returnMotion,
    actionHoldSec: S.actionHoldSec,
    returnHoldSec: S.returnHoldSec,
  });
  bindSequencerCallbacks(S.sequencer);
}

// ─── 로봇 이벤트 콜백 ────────────────────────────────────────────────
function bindRobotCallbacks(robot) {
  robot.onConnect = (info) => {
    const vid = info?.vendorId  != null ? `0x${info.vendorId.toString(16).padStart(4,'0')}` : '????';
    const pid = info?.productId != null ? `0x${info.productId.toString(16).padStart(4,'0')}` : '????';
    const label = `VID:${vid} PID:${pid}`;
    setSerialStatus(true, `연결됨 — ${label}`);
    UILog.add(`[시리얼] 포트 연결 성공 — 통신속도: ${S.baudRate} bps`, 'serial');
    UILog.add(`[시리얼] 장치 정보: ${label}`, 'serial');
    showToast('🔌 로봇 연결 성공!', 'success');

    document.getElementById('btn-connect-serial').innerHTML  = '<i class="fas fa-unlink"></i> 연결 해제';
    document.getElementById('btn-connect-serial').classList.replace('btn-primary', 'btn-danger');

    // 자동 모드 버튼 활성화
    const autoBtn = document.getElementById('btn-toggle-auto');
    if (autoBtn) autoBtn.disabled = false;
  };

  robot.onDisconnect = () => {
    setSerialStatus(false, '연결 해제됨');
    UILog.add('[시리얼] 포트 연결 해제', 'warn');
    showToast('로봇 연결이 해제됐습니다', 'warn');

    document.getElementById('btn-connect-serial').innerHTML  = '<i class="fas fa-link"></i> 포트 연결';
    document.getElementById('btn-connect-serial').classList.replace('btn-danger', 'btn-primary');

    // 자동 모드 강제 종료
    if (S.isAutoMode) {
      S.isAutoMode = false;
      setAutoModeBtn(false);
    }
  };

  robot.onPacketSent = (packet, motionIndex) => {
    const hex = PacketBuilder.toHexString(packet);
    UILog.add(`[패킷] 모션 #${motionIndex} (${PacketBuilder.getMotionName(motionIndex)}) → ${hex}`, 'packet');
    showPacketPreview(motionIndex);
    const fc = document.getElementById('frame-counter');
    if (fc) fc.innerHTML = `<i class="fas fa-film"></i> 패킷 ${S.robot.packetCount}`;
  };

  robot.onError = (err) => {
    UILog.add(`[시리얼 오류] ${err.message}`, 'error');
    showToast(`시리얼 오류: ${err.message}`, 'error');
  };
}

// ─── 시퀀서 이벤트 콜백 ─────────────────────────────────────────────
function bindSequencerCallbacks(seq) {
  seq.onTrigger = (motionIndex) => {
    UILog.add(`[동작] 모션 #${motionIndex} — ${PacketBuilder.getMotionName(motionIndex)} 실행`, 'action');
    showToast(`🤖 모션 #${motionIndex} — ${PacketBuilder.getMotionName(motionIndex)}`, 'success', 2500);
  };
  seq.onReturn = () => {
    UILog.add(`[시퀀서] 복귀 모션 #${seq.returnMotion} 전송`, 'info');
  };
  seq.onIdle = () => {
    UILog.add('[시퀀서] 대기 상태 — 재감지 준비 완료', 'info');
    S.prevTopLabel = '';
  };
}

// ════════════════════════════════════════════════
// 메인 루프
// ════════════════════════════════════════════════
let _loopRunning = false;

function startMainLoop() {
  if (_loopRunning) return;
  _loopRunning = true;
  loop();
}

async function loop() {
  if (!_loopRunning) return;
  if (S.sequencer) {
    await S.sequencer.update();
    updateSequencerUI(S.sequencer);
  }
  requestAnimationFrame(loop);
}

// ════════════════════════════════════════════════
// 감지 핸들러
// ════════════════════════════════════════════════
async function handleDetections(predictions) {
  // 최고 신뢰도 매핑 객체 찾기
  let topLabel = '', topConf = 0;
  predictions.forEach(p => {
    if (S.labelToMotion[p.class] && p.score > topConf) {
      topLabel = p.class;
      topConf  = p.score;
    }
  });

  // 통계 누적
  predictions.forEach(p => {
    S.detectionStats[p.class] = (S.detectionStats[p.class] ?? 0) + 1;
  });
  renderStats(S.detectionStats);

  // 감지 칩 렌더
  renderDetectionChips(predictions, S.labelToMotion, topLabel);

  // 자동 모드 — 로봇 트리거
  if (
    S.isAutoMode &&
    S.sequencer &&
    !S.sequencer.isBusy &&
    topLabel &&
    topConf >= S.confThreshold &&
    topLabel !== S.prevTopLabel
  ) {
    const info   = S.labelToMotion[topLabel];
    const motion = typeof info === 'object' ? info.motion : info;
    const triggered = await S.sequencer.trigger(motion);
    if (triggered) {
      S.prevTopLabel = topLabel;
      UILog.add(`[자동] '${topLabel}' 감지 (${(topConf*100).toFixed(1)}%) → 모션 #${motion}`, 'action');
    }
  }

  if (S.sequencer && !S.sequencer.isBusy) {
    S.prevTopLabel = '';
  }
}

// ════════════════════════════════════════════════
// 이벤트 바인딩
// ════════════════════════════════════════════════
function bindEvents() {

  // ── 카메라 시작 ──
  document.getElementById('btn-start-camera')?.addEventListener('click', async () => {
    try {
      await S.webcam.start();
      document.getElementById('no-camera-msg')?.classList.add('hidden');
      document.getElementById('btn-start-camera')?.classList.add('hidden');
      document.getElementById('btn-stop-camera')?.classList.remove('hidden');
      document.getElementById('btn-toggle-detection')?.classList.remove('hidden');
      document.getElementById('btn-toggle-detection').disabled = false;
      document.getElementById('scan-beam')?.classList.add('active');
      UILog.add('[카메라] 웹캠 시작됨', 'info');
      showToast('카메라가 시작됐습니다', 'success');
    } catch (err) {
      UILog.add(`[카메라 오류] ${err.message}`, 'error');
      showToast(`카메라 오류: ${err.message}`, 'error');
    }
  });

  // ── 카메라 중지 ──
  document.getElementById('btn-stop-camera')?.addEventListener('click', () => {
    S.webcam.stop();
    S.detector.stop();
    S.isDetecting = false;
    S.isAutoMode  = false;
    document.getElementById('no-camera-msg')?.classList.remove('hidden');
    document.getElementById('btn-start-camera')?.classList.remove('hidden');
    document.getElementById('btn-stop-camera')?.classList.add('hidden');
    document.getElementById('btn-toggle-detection')?.classList.add('hidden');
    document.getElementById('btn-toggle-auto')?.classList.add('hidden');
    document.getElementById('scan-beam')?.classList.remove('active');
    renderDetectionChips([], S.labelToMotion, '');
    UILog.add('[카메라] 웹캠 중지됨', 'warn');
  });

  // ── 감지 시작/중지 ──
  document.getElementById('btn-toggle-detection')?.addEventListener('click', async () => {
    const btn          = document.getElementById('btn-toggle-detection');
    const modelStatusEl = document.getElementById('model-status');

    if (!S.isDetecting) {
      if (!S.detector.isLoaded) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 로딩 중...';
        if (modelStatusEl) { modelStatusEl.textContent = '로딩 중...'; modelStatusEl.className = 'chip-model loading'; }
        UILog.add('[AI] COCO-SSD 모델 다운로드 및 로드 중... (최초 10~30초 소요)', 'info');

        const modelType = document.getElementById('model-select')?.value ?? 'mobilenet_v2';
        const ok = await S.detector.loadModel(modelType);

        if (!ok) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-search"></i> 감지 시작';
          if (modelStatusEl) { modelStatusEl.textContent = '오류'; modelStatusEl.className = 'chip-model'; }
          UILog.add('[AI] 모델 로드 실패', 'error');
          showToast('AI 모델 로드 실패', 'error');
          return;
        }
        if (modelStatusEl) { modelStatusEl.textContent = '로드 완료 ✓'; modelStatusEl.className = 'chip-model loaded'; }
        UILog.add('[AI] COCO-SSD 모델 로드 완료', 'action');
        showToast('AI 모델 로드 완료!', 'success');
        btn.disabled = false;
      }

      S.detector.start();
      S.isDetecting = true;
      btn.innerHTML = '<i class="fas fa-stop"></i> 감지 중지';
      btn.classList.replace('btn-accent', 'btn-danger');
      document.getElementById('btn-toggle-auto')?.classList.remove('hidden');
      // 로봇 연결돼 있을 때만 자동 모드 버튼 활성화
      document.getElementById('btn-toggle-auto').disabled = !S.robot?.isConnected;
      UILog.add('[AI] 실시간 감지 시작', 'action');

    } else {
      S.detector.stop();
      S.isDetecting = false;
      S.isAutoMode  = false;
      btn.innerHTML = '<i class="fas fa-search"></i> 감지 시작';
      btn.classList.replace('btn-danger', 'btn-accent');
      setAutoModeBtn(false);
      document.getElementById('btn-toggle-auto')?.classList.add('hidden');
      UILog.add('[AI] 실시간 감지 중지', 'warn');
    }
  });

  // ── 자동 모드 ──
  document.getElementById('btn-toggle-auto')?.addEventListener('click', () => {
    // ★ 로봇 미연결 시 연결 먼저 유도
    if (!S.robot?.isConnected) {
      showToast('⚠️ 먼저 로봇 시리얼 포트를 연결해 주세요', 'warn', 4000);
      UILog.add('[자동] 로봇 미연결 — 자동 모드 사용 불가', 'warn');
      return;
    }
    S.isAutoMode = !S.isAutoMode;
    setAutoModeBtn(S.isAutoMode);
    UILog.add(`[자동] 자동 모드 ${S.isAutoMode ? '켜짐' : '꺼짐'}`, S.isAutoMode ? 'action' : 'warn');
    showToast(`자동 모드 ${S.isAutoMode ? '켜짐 🟢' : '꺼짐 🔴'}`, S.isAutoMode ? 'success' : 'warn');
  });

  // ── ★ 시리얼 포트 연결/해제 (실제 Web Serial 전용) ──
  document.getElementById('btn-connect-serial')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-connect-serial');

    // 이미 연결 중이면 해제
    if (S.robot?.isConnected) {
      await S.robot.close();
      return;
    }

    // Web Serial 미지원 브라우저 차단
    if (!HumanoidRobotWebSerial.isSupported()) {
      showToast('⛔ Chrome 또는 Edge 브라우저에서만 시리얼 연결이 가능합니다', 'error', 5000);
      UILog.add('[시리얼] Web Serial API 미지원 브라우저 — Chrome/Edge를 사용하세요', 'error');
      return;
    }

    // baudrate 갱신
    S.baudRate = parseInt(document.getElementById('baud-select')?.value ?? 115200);

    // 기존 인스턴스 재생성 (baudrate 변경 반영)
    S.robot = new HumanoidRobotWebSerial(S.baudRate);
    bindRobotCallbacks(S.robot);
    S.sequencer.robot = S.robot;

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 연결 중...';

    try {
      await S.robot.connect();   // ← 브라우저 포트 선택 다이얼로그 표시
      btn.disabled = false;
    } catch (err) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-link"></i> 포트 연결';
      if (err.name === 'NotFoundError' || err.message.includes('No port selected')) {
        UILog.add('[시리얼] 포트 선택 취소됨', 'warn');
      } else {
        UILog.add(`[시리얼] 연결 실패: ${err.message}`, 'error');
        showToast(`연결 실패: ${err.message}`, 'error');
      }
    }
  });

  // ── 수동 모션 전송 ──
  document.getElementById('btn-send-motion')?.addEventListener('click', async () => {
    await manualSendMotion();
  });
  document.getElementById('manual-motion-input')?.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') await manualSendMotion();
  });

  // ── 빠른 전송 버튼 ──
  document.querySelectorAll('.btn-quick').forEach(btn => {
    btn.addEventListener('click', async () => {
      await sendMotionDirect(parseInt(btn.dataset.motion));
    });
  });

  // ── 파라미터 슬라이더 ──
  document.getElementById('conf-slider')?.addEventListener('input', (e) => {
    S.confThreshold = parseInt(e.target.value) / 100;
    document.getElementById('conf-val').textContent = S.confThreshold.toFixed(2);
    saveToStorage();
  });
  document.getElementById('action-hold-slider')?.addEventListener('input', (e) => {
    S.actionHoldSec = parseInt(e.target.value);
    document.getElementById('action-hold-val').textContent = `${S.actionHoldSec}초`;
    if (S.sequencer) S.sequencer.actionHoldSec = S.actionHoldSec;
    saveToStorage();
  });
  document.getElementById('return-hold-slider')?.addEventListener('input', (e) => {
    S.returnHoldSec = parseInt(e.target.value);
    document.getElementById('return-hold-val').textContent = `${S.returnHoldSec}초`;
    if (S.sequencer) S.sequencer.returnHoldSec = S.returnHoldSec;
    saveToStorage();
  });
  document.getElementById('return-motion-input')?.addEventListener('change', (e) => {
    S.returnMotion = parseInt(e.target.value);
    if (S.sequencer) S.sequencer.returnMotion = S.returnMotion;
    saveToStorage();
  });

  // ── 매핑 추가 ──
  document.getElementById('btn-add-mapping')?.addEventListener('click', () => openMappingModal());

  // ── 모달 저장 ──
  document.getElementById('btn-modal-save')?.addEventListener('click', () => {
    const label  = document.getElementById('modal-label-select')?.value;
    const motion = parseInt(document.getElementById('modal-motion-num')?.value);
    const desc   = document.getElementById('modal-desc')?.value;

    if (!label || isNaN(motion)) {
      showToast('감지 객체와 모션 번호를 입력해 주세요', 'error');
      return;
    }
    S.labelToMotion[label] = { motion, desc };
    renderMappingList(S.labelToMotion, deleteMapping);
    closeMappingModal();
    saveToStorage();
    UILog.add(`[매핑] 추가: ${label} → 모션 #${motion}`, 'info');
    showToast(`매핑 추가: ${label} → #${motion}`, 'success');
  });

  // ── 모달 취소/닫기 ──
  document.getElementById('btn-modal-cancel')?.addEventListener('click', closeMappingModal);
  document.getElementById('btn-close-modal')?.addEventListener('click',  closeMappingModal);
  document.getElementById('mapping-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'mapping-modal') closeMappingModal();
  });

  // ── 시퀀서 강제 초기화 ──
  document.getElementById('btn-reset-seq')?.addEventListener('click', () => {
    S.sequencer?.reset();
    S.prevTopLabel = '';
    UILog.add('[시퀀서] 강제 초기화 실행', 'warn');
    showToast('시퀀서를 강제 초기화했습니다', 'warn');
  });

  // ── 로그/통계 초기화 ──
  document.getElementById('btn-clear-log')?.addEventListener('click',   () => UILog.clear());
  document.getElementById('btn-clear-stats')?.addEventListener('click', () => {
    S.detectionStats = {};
    renderStats(S.detectionStats);
  });
}

// ════════════════════════════════════════════════
// 헬퍼
// ════════════════════════════════════════════════
async function manualSendMotion() {
  const motion = parseInt(document.getElementById('manual-motion-input')?.value ?? 19);
  if (isNaN(motion) || motion < 0 || motion > 255) {
    showToast('모션 번호는 0~255 사이여야 합니다', 'error');
    return;
  }
  await sendMotionDirect(motion);
}

async function sendMotionDirect(motionIndex) {
  // ★ 시뮬레이터 폴백 완전 제거 — 미연결 시 안내만
  if (!S.robot?.isConnected) {
    showToast('⚠️ 로봇이 연결되지 않았습니다. 먼저 포트를 연결해 주세요.', 'warn', 4000);
    UILog.add('[수동] 로봇 미연결 — 포트 연결 후 다시 시도하세요', 'warn');
    return;
  }
  const ok = await S.robot.sendMotion(motionIndex);
  if (ok) {
    UILog.add(`[수동] 모션 #${motionIndex} — ${PacketBuilder.getMotionName(motionIndex)} 전송`, 'action');
  }
}

function setAutoModeBtn(active) {
  const btn = document.getElementById('btn-toggle-auto');
  if (!btn) return;
  btn.innerHTML = active
    ? '<i class="fas fa-robot"></i> 자동 모드: 켜짐'
    : '<i class="fas fa-robot"></i> 자동 모드: 꺼짐';
  btn.classList.toggle('active', active);
}

function deleteMapping(label) {
  delete S.labelToMotion[label];
  renderMappingList(S.labelToMotion, deleteMapping);
  saveToStorage();
  UILog.add(`[매핑] 삭제: ${label}`, 'warn');
}

function syncParamUI() {
  document.getElementById('conf-slider').value          = Math.round(S.confThreshold * 100);
  document.getElementById('conf-val').textContent       = S.confThreshold.toFixed(2);
  document.getElementById('action-hold-slider').value   = S.actionHoldSec;
  document.getElementById('action-hold-val').textContent = `${S.actionHoldSec}초`;
  document.getElementById('return-hold-slider').value   = S.returnHoldSec;
  document.getElementById('return-hold-val').textContent = `${S.returnHoldSec}초`;
  document.getElementById('return-motion-input').value  = S.returnMotion;
}

// ★ Web Serial 지원 여부 안내 (시뮬레이터 폴백 없음)
function checkWebSerialSupport() {
  if (!HumanoidRobotWebSerial.isSupported()) {
    // 버튼 비활성화 + 안내 표시
    const btn = document.getElementById('btn-connect-serial');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-ban"></i> 브라우저 미지원';
      btn.title = 'Chrome 또는 Edge 89 이상에서 실행해 주세요';
    }
    setSerialStatus(false, '브라우저 미지원');
    UILog.add('[시리얼] ⚠️ Web Serial API 미지원 브라우저입니다.', 'error');
    UILog.add('[시리얼] → Chrome 또는 Edge 89 이상을 사용해 주세요.', 'error');
    showToast('⚠️ 이 브라우저는 시리얼 통신을 지원하지 않습니다.\nChrome 또는 Edge를 사용해 주세요.', 'error', 7000);
  } else {
    UILog.add('[시리얼] Web Serial API 지원 확인 ✓ — 포트 연결 버튼을 눌러 로봇을 연결하세요', 'action');
  }
}

// ════════════════════════════════════════════════
// localStorage
// ════════════════════════════════════════════════
function saveToStorage() {
  try {
    localStorage.setItem('yoloRobotConfig', JSON.stringify({
      labelToMotion: S.labelToMotion,
      confThreshold: S.confThreshold,
      actionHoldSec: S.actionHoldSec,
      returnHoldSec: S.returnHoldSec,
      returnMotion:  S.returnMotion,
      baudRate:      S.baudRate,
    }));
  } catch (_) {}
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem('yoloRobotConfig');
    if (!raw) return;
    const cfg = JSON.parse(raw);
    if (cfg.labelToMotion) S.labelToMotion = cfg.labelToMotion;
    if (cfg.confThreshold != null) S.confThreshold = cfg.confThreshold;
    if (cfg.actionHoldSec != null) S.actionHoldSec = cfg.actionHoldSec;
    if (cfg.returnHoldSec != null) S.returnHoldSec = cfg.returnHoldSec;
    if (cfg.returnMotion  != null) S.returnMotion  = cfg.returnMotion;
    if (cfg.baudRate      != null) S.baudRate      = cfg.baudRate;
  } catch (_) {}
}
