# SNU Physical AI Laboratory 홈페이지

Jekyll로 만든 정적 사이트입니다. GitHub Pages가 Jekyll을 자동으로 빌드하므로 따로 설치할 것은 없습니다.

## 주소와 반영 방식

- 저장소: `https://github.com/SPA-SNU-web/website_page`
- 미리 보는 주소: `https://spa-snu-web.github.io/website_page/`
- `main` 브랜치의 파일이 바뀌면 GitHub Pages가 다시 빌드하고, 보통 1~2분 뒤 홈페이지에 반영됩니다.
- 홈페이지가 열리지 않으면 **Settings → Pages → Build and deployment**에서 Source가 **Deploy from a branch**, Branch가 **main / (root)** 인지 확인하세요.

## 양식으로 고치기 (Pages CMS)

[app.pagescms.org](https://app.pagescms.org)에 GitHub으로 로그인해 이 저장소를 열면 왼쪽에 메뉴가 나옵니다. Collaborators에서 이메일로 초대하면 GitHub 계정 없이도 고칠 수 있습니다.

| 메뉴 | 고칠 수 있는 것 | 파일 |
|---|---|---|
| Home | 큰 제목, 소개 글, 단체 사진 | `_data/home.yml` |
| Faculty | 사진, 소개 글, 연락처, 링크, 이력 목록 | `_data/faculty.yml` |
| Members → 멤버 | 한 사람씩 추가·삭제, 사진 | `_members/` |
| Members → 멤버 순서 | 마우스로 끌어 순서 바꾸기 | `_data/member_order.yml` |
| Members → 졸업생 | 졸업생 명단 | `_data/alumni.yml` |
| Members → 페이지 제목과 추가 내용 | 제목과 묶음 이름 | `_data/members.yml` |
| Research | 연구 분야, 세부 주제, 설명 글, 그림(선택) | `_data/research.yml` |
| Publications → 논문 | 한 편씩 추가·삭제, 링크, 대표 그림 | `_publications/` |
| Publications → 페이지 제목과 추가 내용 | 제목, 펼쳐 둘 첫 연도 | `_data/publications.yml` |
| 새 메뉴·페이지 | News, Projects 같은 새 메뉴와 페이지를 만들고 지우기 | `_tabs/` |
| 공통 | 연구실 이름, 로고, 머리 그림, 연락처, 기본 메뉴의 이름과 순서 | `_data/site.yml` |

- 모든 페이지에 **추가 내용** 칸이 있습니다. 글, 사진, 글과 사진 나란히, 날짜 목록, 카드, 유튜브 영상 중에서 골라 원하는 만큼 넣고, 순서를 바꾸거나 숨기거나 지울 수 있습니다.
- 칸을 비우면 그 부분은 홈페이지에서 사라집니다.
- 그림은 `assets/uploads/`에 저장됩니다. 한 장에 5MB까지이고, 가로 2000px 정도면 충분합니다.
- 저장하면 보통 1~2분 뒤 홈페이지에 반영됩니다.
- 논문의 공동 1저자는 이름 뒤에 `*`, 교신저자는 `†`를 붙입니다. (예: `Konyul Park*, Daehun Kim*, and Jun Won Choi†`)
- 멤버가 졸업하면 **Members → 멤버**에서 그 사람을 열고 위쪽(또는 ⋮ 메뉴)의 **졸업생으로 옮기기**를 누릅니다. 졸업생 구분, 졸업 시기, 현재 소속을 적으면 멤버에서 빠지고 졸업생 명단에 들어갑니다.
- 새 멤버는 자기 묶음의 맨 뒤에 나옵니다. 순서는 **Members → 멤버 순서**에서 끌어서 바꿉니다.
- 메뉴는 순서 번호가 작을수록 왼쪽에 나옵니다. 처음 값은 Home 10, Faculty 20, Members 30, Research 40, Publications 50이고, 새 메뉴는 60입니다.
- 첫 화면 애니메이션과 논문 검색창의 글자는 양식이 아니라 코드에 있습니다.

## 자동 작업 (GitHub Actions)

- `graduate.yml`: "졸업생으로 옮기기" 버튼이 실행합니다. 멤버 파일을 지우고 졸업생 명단에 넣습니다. 사진은 `assets/uploads/`에 남습니다.
- `member-order.yml`: 멤버가 추가되거나 빠지면 "멤버 순서" 목록을 맞춥니다.
- 둘 다 `.github/scripts/members.rb`를 씁니다. 실패하면 저장소의 **Actions** 탭에 기록이 남습니다.

## 정식 공개할 때

1. `_config.yml`의 `draft: true`를 `false`로 바꿉니다. 그전까지는 검색엔진에 노출되지 않게 되어 있습니다.
2. Settings → Pages → Custom domain에 `spa.snu.ac.kr`을 먼저 등록한 뒤, 정보화본부에 DNS 변경을 신청합니다.

## 첫 화면 장면

`assets/scene.js`가 WebGL로 실시간으로 그립니다. 외부 라이브러리는 없습니다. 차는 마우스가 있는 쪽으로 경로를 잡고, 도로를 클릭하면 장애물이 생겨 피해 갑니다. 실제 센서 데이터가 아니라 시뮬레이션이며, WebGL2가 없는 기기에서는 `assets/img/poster.jpg`가 대신 나옵니다.

글꼴: Barlow, Barlow Semi Condensed (SIL Open Font License, `assets/fonts/OFL.txt`)
