# RefStage — iPadOS 레퍼런스 보드 & 배경 컨셉 아트 보조 앱

Procreate 옆 **1/3 분할 화면(Split View)**에 상시 띄워두고 쓰는 iPadOS 네이티브 레퍼런스 & 3D 투시/포즈 보조 앱입니다.

---

## 주요 기능

1. **무한 캔버스 & 스마트 임포트**
   - 폴더 통째로 불러오기(자동 바둑판 "쫘라락" 정렬), 사진 보관함, 파일 앱, Safari/Pinterest 외부 드래그 수신.
   - 보드(프로젝트)별 아이패드 로컬 저장 및 LOD 썸네일 캐싱으로 Procreate와 동시 실행 시 RAM 절약.
2. **Procreate 양방향 드래그 앤 드롭 연동**
   - 캔버스 이미지를 **0.4초 꾹 길게 눌러** Procreate 캔버스로 바로 복사.
   - 개별/다중 사진에서 추출한 팔레트를 **Procreate `.swatches` 파일**로 즉석 생성해 Procreate 팔레트 탭으로 드래그.
3. **자유 스케치 · 조색 브러시 · 흐림(Smudge) 블렌딩 · 스포이드**
   - 캔버스 빈 공간은 물론, 올려둔 사진이나 3D 구도 카드 바로 위에 브러시 스케치 및 픽셀 흐림(블렌드) 혼색 가능.
   - 실시간 루페 스포이드 (HEX 원탭 복사 · 명도% 표시 · 팔레트 즉시 저장).
4. **배경 컨셉 아트 · 판타지 랜드스케이프용 3D 투시·화각 스테이지**
   - 직육면체·원기둥·원뿔·경사면 최대 20개 배치 (위치 X/Y/Z, 길이 W/H/D, 회전, 바닥 맞춤).
   - 35mm 환산 화각(14mm 초광각 ~ 85mm 망원), 원근 바닥 그리드, 지평선, 소실점 투시 연장선, 1.7m 사람 스케일 기준 실루엣, 태양 광원 & 대기 원근(Fog).
   - **캔버스에 올리기:** 만든 3D 장면을 무한 캔버스에 카드로 배치하고, 나중에 카드의 `3D 투시` 뱃지를 눌러 **언제든 다시 편집** 가능.
5. **관절 조작 3D 포즈 & 광원 스튜디오 (두상 · 몸 전체 · 손)**
   - 아사로 평면형 두상, 전신 마네킹, 5손가락 15관절 손 모델의 각 관절을 직접 탭해 회전 조작 + 포즈 프리셋 + 실시간 광원 조절 + 캔버스 라이브 카드 전송.
6. **관찰 도구 & 온라인 레퍼런스 추천 & 크로키 타이머**
   - 흑백(명도 체크), 3~6단계 포스터라이즈, 좌우·상하 반전, 비파괴 크롭, 그리드 오버레이, 위치 잠금, 비율(등신) 자 & 각도기, 스티키 메모, 색채 조화·그림자 색 추천기.
   - 온라인 환경에서 **Wikimedia Commons · The Met** 무료 고화질 배경/판타지 레퍼런스 추천 및 원탭 캔버스 추가.

---

## Mac 없이 Windows + GitHub만으로 아이패드에 설치하는 방법

### 1단계: GitHub 저장소에 이 폴더 올리기
1. GitHub에서 새 저장소(Public 또는 Private, 예: `RefStage`)를 만듭니다.
2. Windows 터미널(PowerShell)에서 `RefStage` 폴더로 이동해 푸시합니다:
   ```powershell
   cd "c:\소프트웨어 작업물\RefStage"
   git init
   git add .
   git commit -m "Initial RefStage iPadOS app"
   git branch -M main
   git remote add origin https://github.com/<본인_아이디>/RefStage.git
   git push -u origin main
   ```

### 2단계: GitHub Actions에서 `.ipa` 자동 빌드 다운로드
1. GitHub 저장소 상단의 **Actions** 탭으로 이동합니다.
2. `Build iPadOS Unsigned IPA` 워크플로우가 무료 클라우드 macOS에서 자동으로 실행됩니다 (약 2~3분 소요).
3. 초록색 체크 표시로 완료되면 해당 실행을 클릭하고, 하단 **Artifacts**에서 **`RefStage-iPadOS-IPA`**를 다운로드해 압축을 풉니다 (`RefStage.ipa`).

### 3단계: 아이패드에 독립 앱으로 설치 (무료 Apple ID)
* **방법 A — Windows `Sideloadly` (가장 쉬움):**
  1. Windows에 [Sideloadly](https://sideloadly.io/) 설치 및 실행.
  2. 아이패드를 USB 케이블로 PC에 연결.
  3. `RefStage.ipa` 파일을 드래그해 넣고 Apple ID 입력 → **Start** 클릭.
  4. 아이패드 `설정 > 일반 > VPN 및 기기 관리`에서 본인 Apple ID 개발자 앱 **신뢰** 선택 후 실행!
* **방법 B — 아이패드 `SideStore` / `AltStore` (Wi-Fi 7일 자동 갱신):**
  * SideStore가 설치된 아이패드라면 `RefStage.ipa`를 파일 앱으로 옮겨 SideStore에서 `+` 버튼으로 바로 설치할 수 있습니다.
