# 🤖 YOLOv5 + Humanoid Robot Control — Web App

> Python 기반 [`202605_001-YoloV5WithRobot`](https://github.com/wsitedustd3-dev/202605_001-YoloV5WithRobot) 프로젝트를 **100% 웹앱으로 포팅**한 버전.  
> 카메라 영상 → AI 객체 감지 → 로봇 모션 패킷 자동 전송

---

## ✅ 구현 완료 기능

### 🎯 AI 객체 감지
- **TensorFlow.js COCO-SSD** (YOLOv5 COCO 동일 클래스 80종 지원)
- 실시간 웹캠 캡처 → 추론 → 바운딩박스 오버레이 렌더링
- 매핑된 객체: **초록 박스** (코너 장식 포함), 일반 객체: 시안 박스
- FPS 측정 및 헤더 표시

### 🤖 로봇 제어
| 모드 | 설명 |
|------|------|
| **Web Serial API** | 실제 로봇과 시리얼 통신 (Chrome / Edge 전용, baudrate 선택 가능) |
| **Simulator** | Web Serial 미지원 환경에서 패킷 빌드 및 시뮬레이션 |

### 📦 패킷 빌더 (`PacketBuilder`)
- Python `HumanoidRobot.build_packet()` 1:1 포팅
- 15 bytes 패킷 생성 (Header + Motion Index + Checksum)
- HEX 프리뷰 (색상 강조: Header / CMD / MotionIndex / Speed / Checksum)

### 🔄 모션 시퀀서 (`MotionSequencer`)
- Python `MotionSequencer` 1:1 포팅 (비차단 non-blocking)
- 상태 머신: **IDLE → ACTION → RETURN → IDLE**
- 설정 가능한 타이머: Action Hold / Return Hold (초)
- 진행률 바 + 상태 시각화

### ⚙️ 설정 패널
- **Label → Motion 매핑** 추가/삭제 (COCO 80 클래스 선택)
- Confidence Threshold 슬라이더 (0.1 ~ 0.95)
- Action Hold / Return Hold / Return Motion 설정
- **localStorage** 자동 저장

### 🎮 수동 제어
- 모션 번호 직접 입력 전송
- 빠른 버튼: Home(1), Pose(17), Wave(18), Greet(19), Custom(20)

### 📊 로그 & 통계
- 실시간 시스템 로그 (INFO / ACTION / WARN / ERROR / PACKET / SERIAL)
- 감지 통계 (클래스별 감지 횟수 + 바 차트)
- 패킷 HEX 실시간 미리보기

---

## 📁 프로젝트 구조

```
index.html                  # 메인 UI
css/
  style.css                 # 다크 사이버펑크 테마
js/
  packet-builder.js         # 패킷 빌드 로직 (Python HumanoidRobot.build_packet 포팅)
  robot-controller.js       # 시리얼 제어 + 시뮬레이터 (Python HumanoidRobot 포팅)
  motion-sequencer.js       # 비차단 상태 머신 (Python MotionSequencer 포팅)
  detector.js               # TF.js COCO-SSD 추론 + 바운딩박스 렌더
  ui.js                     # UI 렌더링 헬퍼 모음
  app.js                    # 메인 통합 진입점 (Python main.py 역할)
```

---

## 🚀 엔트리 URI

| 경로 | 설명 |
|------|------|
| `/` → `index.html` | 메인 앱 (단일 페이지) |

---

## 🔧 사용 방법

### 1. 카메라 시작
- **Start Camera** 버튼 클릭 → 브라우저 카메라 권한 허용

### 2. AI 모델 로드 + 감지 시작
- **Start Detection** 클릭 → COCO-SSD 모델 자동 다운로드 및 로드

### 3. 로봇 연결
- **Connect Port** 클릭
  - Chrome/Edge: 실제 COM 포트 선택 다이얼로그 표시
  - 기타 브라우저: 자동 시뮬레이터 모드

### 4. 자동 모드 활성화
- **Auto Mode: OFF** → **ON** 클릭
- 이후 카메라에 매핑된 객체(person, bottle, cell phone 등)가 감지되면 자동 패킷 전송

---

## 📡 패킷 규격 (Python 원본과 동일)

```
Bytes : FF FF 4C 53 | 00 00 00 00 | 30 0C 03 | [motion] | 00 | 64 | [chk]
Index :  0  1  2  3    4  5  6  7    8  9 10      11       12   13    14
         ──────────    ──────────    ────────    ──────    ──   ──    ───
           Header       Reserved      Cmd        Motion   Res  Spd  Chksum
```
- **체크섬**: byte[6]~byte[13] 합산 `& 0xFF`

---

## 🛠️ 브라우저 요구사항

| 기능 | 요구사항 |
|------|---------|
| 객체 감지 | 모든 최신 브라우저 |
| 웹캠 사용 | HTTPS 또는 localhost |
| 실제 시리얼 통신 | Chrome 89+ / Edge 89+ (Web Serial API) |

---

## ⏳ 미구현 / 향후 개선

- [ ] 다중 카메라 선택 (deviceId)
- [ ] YOLOv5 모델 직접 로드 (ONNX / TFLite 변환 버전)
- [ ] 커스텀 클래스 학습 모델 지원
- [ ] 패킷 수신 파싱 (로봇 응답)
- [ ] 모션 시퀀스 편집기 (여러 모션 연결)
- [ ] 모바일 반응형 UI 개선
