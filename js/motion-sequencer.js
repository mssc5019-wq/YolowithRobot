/**
 * motion-sequencer.js
 * ====================
 * Python MotionSequencer 를 JS로 1:1 포팅 (비차단 방식).
 *
 * 상태 머신:
 *   IDLE  ──trigger(N)──▶  ACTION  ──actionHoldSec──▶  RETURN  ──returnHoldSec──▶  IDLE
 *
 * 사용법:
 *   const seq = new MotionSequencer(robot, {
 *     returnMotion:  1,
 *     actionHoldSec: 7,
 *     returnHoldSec: 3,
 *   });
 *   // 매 프레임:
 *   seq.update();
 *   if (someEvent) seq.trigger(19);
 */

class MotionSequencer {
  static STATE_IDLE   = 0;
  static STATE_ACTION = 1;
  static STATE_RETURN = 2;

  constructor(robot, options = {}) {
    this.robot          = robot;
    this.returnMotion   = options.returnMotion   ?? 1;
    this.actionHoldSec  = options.actionHoldSec  ?? 7;
    this.returnHoldSec  = options.returnHoldSec  ?? 3;

    this._state          = MotionSequencer.STATE_IDLE;
    this._t0             = 0;           // 현재 상태 진입 시각 (performance.now ms)
    this._currentMotion  = 0;
    this._triggerCount   = 0;

    // 이벤트 콜백
    this.onStateChange  = null;   // (newState, motionIndex) => void
    this.onTrigger      = null;   // (motionIndex) => void
    this.onReturn       = null;   // () => void
    this.onIdle         = null;   // () => void
  }

  // ─── 외부 읽기 전용 속성 ──────────────────────────────────────────
  get isBusy()         { return this._state !== MotionSequencer.STATE_IDLE; }
  get state()          { return this._state; }
  get currentMotion()  { return this._currentMotion; }
  get triggerCount()   { return this._triggerCount; }

  get statusMessage() {
    const now = performance.now();
    if (this._state === MotionSequencer.STATE_IDLE) {
      return '상태: 감지 중 (IDLE)';
    }
    if (this._state === MotionSequencer.STATE_ACTION) {
      const remain = Math.max(0, this.actionHoldSec - (now - this._t0) / 1000);
      return `동작 중(${this._currentMotion}번)... ${remain.toFixed(1)}초 뒤 복귀`;
    }
    if (this._state === MotionSequencer.STATE_RETURN) {
      const remain = Math.max(0, this.returnHoldSec - (now - this._t0) / 1000);
      return `복귀 중(${this.returnMotion}번)... ${remain.toFixed(1)}초 뒤 감지`;
    }
    return '';
  }

  /** 진행률 0~1 (프로그레스 바용) */
  get progressRatio() {
    const now = performance.now();
    if (this._state === MotionSequencer.STATE_IDLE)   return 0;
    if (this._state === MotionSequencer.STATE_ACTION) {
      return Math.min(1, (now - this._t0) / 1000 / this.actionHoldSec);
    }
    if (this._state === MotionSequencer.STATE_RETURN) {
      return Math.min(1, (now - this._t0) / 1000 / this.returnHoldSec);
    }
    return 0;
  }

  // ─── 트리거 ───────────────────────────────────────────────────────
  /**
   * 모션을 발사한다. 진행 중이면 false 반환(무시).
   * @param {number} motionIndex
   * @returns {boolean}
   */
  async trigger(motionIndex) {
    if (this.isBusy) return false;

    const ok = await this.robot.sendMotion(motionIndex);
    if (!ok) return false;

    this._currentMotion = motionIndex;
    this._state         = MotionSequencer.STATE_ACTION;
    this._t0            = performance.now();
    this._triggerCount++;

    if (this.onTrigger)     this.onTrigger(motionIndex);
    if (this.onStateChange) this.onStateChange(MotionSequencer.STATE_ACTION, motionIndex);
    return true;
  }

  // ─── 업데이트 (매 프레임 호출) ────────────────────────────────────
  async update() {
    const now = performance.now();

    if (this._state === MotionSequencer.STATE_ACTION) {
      const elapsed = (now - this._t0) / 1000;
      if (elapsed >= this.actionHoldSec) {
        // → RETURN 상태로 전환, 복귀 패킷 전송
        await this.robot.sendMotion(this.returnMotion);
        this._state = MotionSequencer.STATE_RETURN;
        this._t0    = performance.now();

        if (this.onReturn)      this.onReturn();
        if (this.onStateChange) this.onStateChange(MotionSequencer.STATE_RETURN, this.returnMotion);
      }
    }
    else if (this._state === MotionSequencer.STATE_RETURN) {
      const elapsed = (now - this._t0) / 1000;
      if (elapsed >= this.returnHoldSec) {
        // → IDLE 복귀
        this._state         = MotionSequencer.STATE_IDLE;
        this._currentMotion = 0;

        if (this.onIdle)        this.onIdle();
        if (this.onStateChange) this.onStateChange(MotionSequencer.STATE_IDLE, 0);
      }
    }
  }

  // ─── 강제 리셋 ────────────────────────────────────────────────────
  reset() {
    this._state         = MotionSequencer.STATE_IDLE;
    this._currentMotion = 0;
    this._t0            = 0;
    if (this.onIdle)        this.onIdle();
    if (this.onStateChange) this.onStateChange(MotionSequencer.STATE_IDLE, 0);
  }
}
