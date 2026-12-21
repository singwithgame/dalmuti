# 웹 달무티 (Web Dalmuti) 👑

[![Play Game](https://img.shields.io/badge/Play-Dalmuti_Web-cc785c?style=for-the-badge&logo=firebase)](https://singwithgame.github.io/dalmuti/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

인기 보드게임 **'달무티(The Great Dalmuti)'**를 모바일과 PC 웹 브라우저에서 쾌적하게 즐길 수 있도록 구현한 실시간 멀티플레이 웹 애플리케이션입니다.

## 🚀 개발 배경

오프라인에서 즐기던 달무티의 재미를 친구들과 언제 어디서나 웹 브라우저로 실시간 플레이하기 위해 시작되었습니다.  
본 프로젝트는 **Google DeepMind의 Agentic AI 코딩 어시스턴트 'Antigravity'와 사용자가 페어 프로그래밍(Pair Programming)**으로 기획·디자인·로직·보안 감사까지 함께 개발한 오픈소스 프로젝트입니다.

## ✨ 주요 기능

- **실시간 멀티플레이 (4~8인)**: Firebase Anonymous Auth + Realtime Database 트랜잭션 기반으로 정원 초과나 방 코드 충돌, 닉네임 사칭 없이 안정적인 실시간 게임 진행을 지원합니다.
- **서버 수준 손패/세금 비공개 보호**: 각 플레이어의 손패(`roomHands/{roomId}/{uid}`)와 세금 교환 내역(`roomTax/{roomId}/receipts/{uid}`)을 Firebase 보안 규칙으로 격리해 네트워크 단에서 타인의 패 열람을 차단합니다.
- **첫 라운드 무작위 자리 배치**: 첫 게임 시작 시 암호학적 난수(`crypto.getRandomValues`) 기반 셔플로 공정한 시작 순서를 배정합니다.
- **비공개 세금 징수 & 혁명/대혁명**: 왕↔노예, 귀족↔평민 간 카드 교환을 자동화하고 당사자만 교환 내역을 확인할 수 있습니다. 조커(어릿광대) 2장 보유 시 혁명/대혁명 발동과 방장의 지연 강제 진행을 지원합니다.
- **편의성 & 안정성**: 트릭 단위 자동 패스 스위치, 중도 퇴장 시 방장 권한 자동 위임 및 턴 복구, 동일 브라우저 세션 토큰 기반 재접속을 지원합니다.
- **경량화된 모바일 UX & 접근성**: 전체 카드 일러스트를 WebP(~550KB)로 최적화했으며, 키보드 포커스·스크린 리더·`prefers-reduced-motion`을 지원합니다.
- **게임 기록 조회 (Game History)**: 라운드별 시작 계급, 세금 교환(하사/상납 카드 포함), 혁명 여부, 최종 순위를 서버 측 페이지네이션으로 조회하고 클립보드로 복사할 수 있습니다.

## 🛠️ 기술 스택

- **Frontend**: React 19, Vite 8, Vanilla CSS
- **Backend / Auth**: Firebase Realtime Database, Firebase Authentication (Anonymous)
- **Linting**: oxlint
- **Deployment**: GitHub Actions → GitHub Pages

## 🎲 게임 방법

1. 방장이 비밀번호를 입력해 6자리 방 코드를 생성하고 친구들에게 공유합니다.
2. 4~8명의 플레이어가 입장하여 **[준비 완료]**를 누릅니다.
3. 첫 라운드는 무작위 자리 순서로 시작되며, 손패를 먼저 모두 소진한 순서대로 다음 라운드 계급(👑 왕 → 💎 귀족 → 💰 상인 → 🌾 평민 → ⛏️ 노예)이 결정됩니다.
4. 두 번째 라운드부터 세금 교환 및 혁명/대혁명 규칙이 적용됩니다.

> **"Das Leben ist ungerecht" (인생은 불공평하다)**

---

## 💻 나만의 서버 구축하기 (Self-Hosting Guide)

누구나 저장소를 클론(Clone) 또는 포크(Fork)하여 자신의 Firebase Realtime Database와 연동해 독립된 달무티 서버를 운영할 수 있습니다.

### 1단계: Firebase 프로젝트, 인증 및 규칙 설정

1. [Firebase Console](https://console.firebase.google.com/)에서 새 프로젝트를 생성합니다.
2. **빌드 > Realtime Database**를 생성합니다 (예: `asia-southeast1` 등 가까운 리전 선택).
3. 이 저장소의 [`firebase.json`](firebase.json)과 [`database.rules.json`](database.rules.json)을 사용해 **익명 로그인(Anonymous Auth)**과 **데이터베이스 보안 규칙**을 한 번에 배포합니다:
   ```bash
   npx firebase-tools deploy --only auth,database --project <YOUR_PROJECT_ID>
   ```
   - `auth.providers.anonymous`: 별도 회원가입 없이 모든 플레이어에게 고유 UID를 자동 발급
   - `rooms/$roomId`: 6자리 숫자 방 코드 검증, `uid` 소유권 고정(사칭 방지), 활성 방 무단 삭제 차단
   - `roomHands/$roomId/$uid`, `roomTax/$roomId/receipts/$uid`: 본인 UID만 읽을 수 있는 비공개 손패·세금 영수증 격리
   - `history/$recordId`: 기존 기록 덮어쓰기·삭제가 불가능한 **Append-only** 정책 및 `timestamp` 인덱싱
4. **프로젝트 설정 > 일반 > 내 앱**에서 웹 앱(`</>`)을 등록하고 Firebase 구성 값을 확인합니다.

### 2단계: 저장소 복제 및 환경 변수 설정

```bash
# 1. 저장소 클론
git clone https://github.com/singwithgame/dalmuti.git
cd dalmuti

# 2. 의존성 설치
npm install

# 3. 환경 변수 템플릿 복사
cp .env.example .env
```

`.env` 파일을 열어 본인의 Firebase 정보와 비밀번호를 입력합니다 (`.env`는 `.gitignore`에 포함되어 Git에 커밋되지 않습니다):

```env
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
VITE_FIREBASE_DATABASE_URL=https://your_database_name.asia-southeast1.firebasedatabase.app
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project_id.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_ROOM_PASSWORD=your_custom_password
```

### 3단계: 로컬 실행, 검증 및 배포

```bash
# 개발 서버 실행 (http://localhost:5173)
npm run dev

# 코드 린트 검사
npm run lint

# 프로덕션 빌드 (dist/ 생성)
npm run build
```

#### GitHub Pages 자동 배포
이 저장소를 Fork한 뒤 **Settings > Secrets and variables > Actions**에 위 `.env`의 8개 키(`VITE_FIREBASE_*` 7개 + `VITE_ROOM_PASSWORD`)를 등록하고, **Settings > Pages** 소스를 **GitHub Actions**로 지정하면 `main` 브랜치 푸시 시 자동으로 린트·빌드·배포됩니다.  
*(저장소 이름이 `dalmuti`가 아닌 경우 [`vite.config.js`](vite.config.js)의 `base` 경로를 `/<저장소이름>/`으로 변경해주세요.)*

### 🔒 보안 참고 사항
- 모든 플레이어는 백그라운드 **Firebase Anonymous Auth**로 자동 인증되며, 손패(`roomHands`)와 세금 교환 영수증(`roomTax/receipts`)은 본인 UID만 읽을 수 있도록 서버 규칙으로 보호됩니다. (단, 별도 게임 서버 없이 방장 브라우저가 딜러 역할을 수행하므로 방장은 패 분배 및 세금 정산 권한을 가집니다.)
- `VITE_ROOM_PASSWORD`는 방 생성 및 기록 조회용 프런트엔드 편의 잠금장치이며 클라이언트 번들에 포함되므로, 민감한 개인 비밀번호를 재사용하지 마세요.

---

## 📄 라이선스 및 저작권 안내 (License & Disclaimer)

- **소스 코드 (Source Code)**: 본 저장소의 모든 자체 작성 소스 코드는 [**MIT License**](LICENSE)에 따라 배포됩니다. 출처 및 저작권 표시를 유지하는 조건으로 자유롭게 사용·수정·복제·배포할 수 있습니다.
- **게임 규칙 및 상표 (Game Concept & Trademark)**: 본 프로젝트는 보드게임 **'달무티(The Great Dalmuti)'**의 규칙을 바탕으로 제작된 비상업적 팬 메이드 작품입니다. 원작의 게임 아이디어, 명칭, 상표 및 규칙에 대한 권리는 원작자 **Richard Garfield** 및 원작 퍼블리셔(Amigo 등)에 있습니다. 본 코드를 영리·상업적 서비스로 운영할 경우 원작자의 권리를 침해할 수 있으므로 비상업적 용도로만 활용해 주세요.
- **그래픽 에셋 (Artwork)**: `public/assets/cards/` 내 카드 일러스트레이션은 본 프로젝트만을 위해 AI로 생성된 비상업적 에셋입니다.
