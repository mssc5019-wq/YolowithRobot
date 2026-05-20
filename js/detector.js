/**
 * detector.js
 * ============
 * TensorFlow.js COCO-SSD 기반 실시간 객체 감지 모듈.
 */

class ObjectDetector {
  constructor() {
    this.model        = null;
    this.isLoaded     = false;
    this.isRunning    = false;
    this._animFrame   = null;
    this._frameCount  = 0;
    this._fps         = 0;
    this._lastFpsTime = performance.now();
    this._fpsFrames   = 0;
    this._processing  = false;   // ★ 동시 추론 방지 플래그

    this.video  = null;
    this.canvas = null;
    this.ctx    = null;

    this.onDetections = null;
    this.onFpsUpdate  = null;
    this.onError      = null;
  }

  // ─── 모델 로드 ────────────────────────────────────────────────────
  async loadModel(modelType = 'mobilenet_v2') {
    try {
      this.isLoaded = false;
      this.model = await cocoSsd.load({ base: modelType });
      this.isLoaded = true;
      return true;
    } catch (err) {
      if (this.onError) this.onError(err);
      return false;
    }
  }

  // ─── 비디오/캔버스 연결 ──────────────────────────────────────────
  init(videoEl, canvasEl) {
    this.video  = videoEl;
    this.canvas = canvasEl;
    this.ctx    = canvasEl.getContext('2d');
  }

  // ─── 추론 루프 시작 ───────────────────────────────────────────────
  start() {
    if (!this.isLoaded) {
      if (this.onError) this.onError(new Error('모델이 로드되지 않았습니다.'));
      return;
    }
    if (!this.video) {
      if (this.onError) this.onError(new Error('비디오 요소가 연결되지 않았습니다.'));
      return;
    }
    this.isRunning    = true;
    this._processing  = false;
    this._lastFpsTime = performance.now();
    this._fpsFrames   = 0;
    this._scheduleNext();
  }

  // ─── 추론 루프 중지 ───────────────────────────────────────────────
  stop() {
    this.isRunning = false;
    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
      this._animFrame = null;
    }
    this._processing = false;
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  // ─── ★ 핵심 수정: 루프를 동기적으로 스케줄링 ─────────────────────
  // requestAnimationFrame → 추론 완료 → 다음 rAF 등록
  // (async 콜백 안에서 재귀 호출하면 rAF 체인이 끊기는 문제 해결)
  _scheduleNext() {
    if (!this.isRunning) return;
    this._animFrame = requestAnimationFrame(() => {
      // 이전 추론이 아직 끝나지 않았으면 이 프레임은 스킵
      if (this._processing) {
        this._scheduleNext();
        return;
      }
      this._processing = true;
      this._processFrame()
        .catch(err => {
          // 오류를 UI 로그로 표시 (조용히 삼키지 않음)
          if (this.onError) this.onError(err);
        })
        .finally(() => {
          this._processing = false;
          this._scheduleNext();   // ★ 추론 완료 후 다음 프레임 예약
        });
    });
  }

  // ─── 실제 추론 처리 ───────────────────────────────────────────────
  async _processFrame() {
    if (!this.video) return;

    // 비디오가 재생 가능 상태인지 확인
    if (this.video.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA) return;
    if (this.video.paused || this.video.ended) return;

    const W = this.video.videoWidth;
    const H = this.video.videoHeight;
    if (W === 0 || H === 0) return;

    // 캔버스 크기를 비디오에 맞춤
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width  = W;
      this.canvas.height = H;
    }

    // ── COCO-SSD 추론 ──
    const predictions = await this.model.detect(this.video);

    // ── 캔버스 초기화 후 박스 그리기 ──
    this.ctx.clearRect(0, 0, W, H);
    if (predictions.length > 0) {
      this._drawDetections(predictions, W, H);
    }

    // ── FPS 계산 ──
    this._fpsFrames++;
    this._frameCount++;
    const now = performance.now();
    if (now - this._lastFpsTime >= 1000) {
      this._fps         = this._fpsFrames;
      this._fpsFrames   = 0;
      this._lastFpsTime = now;
      if (this.onFpsUpdate) this.onFpsUpdate(this._fps);
    }

    // ── 감지 결과 콜백 ──
    if (this.onDetections) this.onDetections(predictions);
  }

  // ─── 바운딩박스 & 레이블 그리기 ──────────────────────────────────
  _drawDetections(predictions, W, H) {
    const ctx = this.ctx;

    predictions.forEach(p => {
      const [x, y, w, h] = p.bbox;
      const label    = p.class;
      const conf     = p.score;
      const isMapped = window.appState?.labelToMotion?.[label] !== undefined;

      const color = isMapped ? '#00ff88' : '#00d4ff';

      ctx.save();

      // ── 박스 테두리 ──
      ctx.strokeStyle = color;
      ctx.lineWidth   = isMapped ? 3 : 1.5;
      ctx.shadowColor = color;
      ctx.shadowBlur  = isMapped ? 14 : 6;
      ctx.strokeRect(x, y, w, h);

      // ── 박스 반투명 채우기 ──
      ctx.fillStyle = color + '1a';
      ctx.fillRect(x, y, w, h);

      // ── 레이블 텍스트 배경 ──
      const labelText = `${label}  ${(conf * 100).toFixed(0)}%`;
      ctx.font        = 'bold 13px "Share Tech Mono", monospace';
      ctx.shadowBlur  = 0;
      const textW = ctx.measureText(labelText).width;
      const lblH  = 22;
      const lblY  = y >= lblH + 4 ? y - lblH - 2 : y + 2;

      ctx.fillStyle = color + 'dd';
      ctx.fillRect(x, lblY, textW + 14, lblH);

      ctx.fillStyle = '#000000';
      ctx.fillText(labelText, x + 7, lblY + 15);

      // ── 매핑된 객체: 코너 장식 ──
      if (isMapped) {
        const sz = 12;
        ctx.lineWidth   = 2.5;
        ctx.strokeStyle = '#ffffffaa';
        ctx.shadowBlur  = 0;

        // 좌상
        ctx.beginPath(); ctx.moveTo(x, y + sz); ctx.lineTo(x, y); ctx.lineTo(x + sz, y); ctx.stroke();
        // 우상
        ctx.beginPath(); ctx.moveTo(x + w - sz, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + sz); ctx.stroke();
        // 좌하
        ctx.beginPath(); ctx.moveTo(x, y + h - sz); ctx.lineTo(x, y + h); ctx.lineTo(x + sz, y + h); ctx.stroke();
        // 우하
        ctx.beginPath(); ctx.moveTo(x + w - sz, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - sz); ctx.stroke();
      }

      ctx.restore();
    });
  }

  get fps()        { return this._fps; }
  get frameCount() { return this._frameCount; }
}


// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 웹캠 관리
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
class WebcamManager {
  constructor(videoEl) {
    this.video  = videoEl;
    this.stream = null;
  }

  async start(deviceId = null) {
    // ★ PC 웹캠 호환: facingMode 제거, 후면 카메라 강제 안 함
    const videoConstraints = deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { width: { ideal: 1280 }, height: { ideal: 720 } };

    const constraints = { video: videoConstraints, audio: false };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.video.srcObject = this.stream;

      await new Promise((resolve, reject) => {
        this.video.onloadedmetadata = () => {
          this.video.play()
            .then(resolve)
            .catch(reject);
        };
        this.video.onerror = reject;
        // 5초 타임아웃
        setTimeout(() => reject(new Error('카메라 응답 시간 초과')), 5000);
      });

      return true;
    } catch (err) {
      this.stream = null;
      throw err;
    }
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  get isActive() { return this.stream !== null; }
}
