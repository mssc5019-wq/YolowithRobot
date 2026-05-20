/**
 * robot-controller.js
 * ====================
 * ★ 실제 Web Serial API 전용 — 시뮬레이터 없음
 *
 * 사용법:
 *   const robot = new HumanoidRobotWebSerial(115200);
 *   await robot.connect();     // 브라우저 포트 선택 다이얼로그
 *   await robot.sendMotion(19);
 *   await robot.close();
 */

class HumanoidRobotWebSerial {
  constructor(baudRate = 115200) {
    this.baudRate     = baudRate;
    this._port        = null;
    this._writer      = null;
    this._packetCount = 0;

    // 이벤트 콜백
    this.onConnect    = null;   // (portInfo) => void
    this.onDisconnect = null;   // () => void
    this.onPacketSent = null;   // (packet, motionIndex) => void
    this.onError      = null;   // (error) => void
  }

  // ─── 브라우저 지원 여부 ───────────────────────────────────────────
  static isSupported() {
    return 'serial' in navigator;
  }

  // ─── 포트 연결 ────────────────────────────────────────────────────
  async connect() {
    if (!HumanoidRobotWebSerial.isSupported()) {
      throw new Error(
        'Web Serial API가 지원되지 않습니다.\n' +
        'Chrome 또는 Edge 89 이상을 사용해 주세요.'
      );
    }

    // ★ 브라우저 포트 선택 다이얼로그 표시
    this._port = await navigator.serial.requestPort();

    await this._port.open({ baudRate: this.baudRate });

    // WritableStream 작성기 획득
    this._writer      = this._port.writable.getWriter();
    this._packetCount = 0;

    const info = this._port.getInfo();
    if (this.onConnect) this.onConnect(info);

    // 포트 예기치 않은 종료 감지
    this._watchDisconnect();

    return true;
  }

  // ─── 포트 해제 ────────────────────────────────────────────────────
  async close() {
    try {
      if (this._writer) {
        this._writer.releaseLock();
        this._writer = null;
      }
      if (this._port) {
        await this._port.close();
        this._port = null;
      }
    } catch (_) {
      // 이미 닫혀 있는 경우 무시
    }
    if (this.onDisconnect) this.onDisconnect();
  }

  // ─── 연결 상태 ────────────────────────────────────────────────────
  get isConnected() {
    return !!(this._port && this._writer);
  }

  get packetCount() {
    return this._packetCount;
  }

  // ─── 패킷 전송 ────────────────────────────────────────────────────
  async sendMotion(motionIndex) {
    if (!this.isConnected) {
      if (this.onError) this.onError(new Error('포트가 연결되지 않았습니다'));
      return false;
    }
    try {
      const packet = PacketBuilder.build(motionIndex);
      await this._writer.write(packet);
      this._packetCount++;
      if (this.onPacketSent) this.onPacketSent(packet, motionIndex);
      return true;
    } catch (err) {
      if (this.onError) this.onError(err);
      return false;
    }
  }

  // ─── 패킷 미리보기 (전송 없이 바이트만) ─────────────────────────
  previewPacket(motionIndex) {
    return PacketBuilder.build(motionIndex);
  }

  // ─── 내부: 예기치 않은 연결 끊김 감지 ───────────────────────────
  _watchDisconnect() {
    if (!this._port) return;
    // readable 스트림이 닫히면 연결 끊김으로 처리
    if (this._port.readable) {
      const reader = this._port.readable.getReader();
      reader.read()
        .catch(() => {})
        .finally(() => {
          reader.releaseLock();
          // 이미 close()로 해제한 경우는 콜백 중복 방지
          if (this._port) {
            this._port  = null;
            this._writer = null;
            if (this.onDisconnect) this.onDisconnect();
          }
        });
    }
  }
}
