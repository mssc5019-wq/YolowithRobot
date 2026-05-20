/**
 * packet-builder.js
 * ==================
 * YOLOv5WithRobot 의 HumanoidRobot.build_packet() 를 JS로 1:1 포팅.
 *
 * 패킷 규격 (15 bytes):
 *   Header   : FF FF 4C 53
 *   Reserved : 00 00 00 00
 *   Fixed    : 30 0C 03
 *   Motion   : [byte 11]  ← motion_index
 *   Reserved : 00
 *   Speed    : 64 (100)
 *   Checksum : byte[6]~byte[13] 합산 & 0xFF → byte[14]
 */

class PacketBuilder {
  static PACKET_SIZE = 15;
  static HEADER = [0xFF, 0xFF, 0x4C, 0x53];

  /**
   * motion_index (0~255) 를 받아 15바이트 Uint8Array 반환.
   * Python 의 build_packet() 과 동일한 로직.
   */
  static build(motionIndex) {
    if (motionIndex < 0 || motionIndex > 255) {
      throw new RangeError(`motion_index 범위 오류: ${motionIndex} (0~255)`);
    }

    const packet = new Uint8Array([
      0xFF, 0xFF, 0x4C, 0x53,  // header (byte 0~3)
      0x00, 0x00, 0x00, 0x00,  // reserved (byte 4~7)
      0x30, 0x0C, 0x03,        // fixed cmd (byte 8~10)
      motionIndex & 0xFF,      // motion index (byte 11)
      0x00,                    // reserved (byte 12)
      0x64,                    // speed = 100 (byte 13)
      0x00,                    // checksum placeholder (byte 14)
    ]);

    // checksum: byte[6] ~ byte[13] 합산 후 & 0xFF
    let chk = 0;
    for (let i = 6; i < 14; i++) {
      chk = (chk + packet[i]) & 0xFF;
    }
    packet[14] = chk;

    return packet;
  }

  /**
   * Uint8Array → '01 02 03 ...' 형태의 HEX 문자열
   */
  static toHexString(packet) {
    return Array.from(packet)
      .map(b => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
  }

  /**
   * 알려진 모션 번호별 이름 테이블
   */
  static MOTION_NAMES = {
    0:  '정지 / 초기화',
    1:  '기본 자세 (홈)',
    17: '포즈 자세',
    18: '손 흔들기',
    19: '인사 동작',
    20: '사용자 정의 #20',
    21: '사용자 정의 #21',
    22: '사용자 정의 #22',
    23: '사용자 정의 #23',
  };

  static getMotionName(idx) {
    return PacketBuilder.MOTION_NAMES[idx] ?? `Motion #${idx}`;
  }

  /**
   * 패킷 구조를 분석해 사람이 읽기 쉬운 형태로 반환
   */
  static inspect(packet) {
    const hex = PacketBuilder.toHexString(packet);
    const motionIdx = packet[11];
    const speed     = packet[13];
    const checksum  = packet[14];
    return {
      hex,
      motionIndex: motionIdx,
      motionName:  PacketBuilder.getMotionName(motionIdx),
      speed,
      checksum,
      valid: true,
    };
  }
}

// COCO-SSD가 감지할 수 있는 80개 클래스 (YOLO COCO 동일)
const COCO_CLASSES = [
  'person','bicycle','car','motorcycle','airplane','bus','train','truck','boat',
  'traffic light','fire hydrant','stop sign','parking meter','bench',
  'bird','cat','dog','horse','sheep','cow','elephant','bear','zebra','giraffe',
  'backpack','umbrella','handbag','tie','suitcase','frisbee','skis','snowboard',
  'sports ball','kite','baseball bat','baseball glove','skateboard','surfboard',
  'tennis racket','bottle','wine glass','cup','fork','knife','spoon','bowl',
  'banana','apple','sandwich','orange','broccoli','carrot','hot dog','pizza',
  'donut','cake','chair','couch','potted plant','bed','dining table','toilet',
  'tv','laptop','mouse','remote','keyboard','cell phone','microwave','oven',
  'toaster','sink','refrigerator','book','clock','vase','scissors','teddy bear',
  'hair drier','toothbrush'
];
