# SNU Physical AI Laboratory 홈페이지

Jekyll로 만든 정적 사이트입니다. GitHub Pages가 Jekyll을 자동으로 빌드하므로 따로 설치할 것은 없습니다.

## 주소와 반영 방식

- 저장소: `https://github.com/daehunkim1029/spa`
- 미리 보는 주소: `https://daehunkim1029.github.io/spa/`
- `main` 브랜치의 파일이 바뀌면 GitHub Pages가 다시 빌드하고, 보통 1~2분 뒤 홈페이지에 반영됩니다.
- 홈페이지가 열리지 않으면 **Settings → Pages → Build and deployment**에서 Source가 **Deploy from a branch**, Branch가 **main / (root)** 인지 확인하세요.

## 내용 고치기

| 고칠 것 | 위치 |
|---|---|
| 논문 | `_publications/` 안의 파일 하나가 논문 한 편 |
| 멤버 | `_members/` 안의 파일 하나가 한 사람 (`group`: phd, ms, parttime) |
| 졸업생 | `_data/alumni.yml` |
| 교수님 소개 | `_data/faculty.yml` |
| 연구 분야 | `_data/research.yml` |
| 첫 화면 문구, 연락처 | `_data/site.yml` |

- 논문의 `pdf`, `project`, `code`에 주소를 적으면 Paper, Project, Code 버튼이 나옵니다. `project_on: false`로 바꾸면 주소를 지우지 않고 Project 버튼만 숨깁니다.
- 저자 이름 뒤에 공동 1저자는 `*`, 교신저자는 `†`를 붙입니다. (예: `Konyul Park*, Daehun Kim*, and Jun Won Choi†`)
- 첫 화면 단체 사진은 `assets/uploads/`에 넣고 `_data/site.yml`의 `photo`에 경로를 적습니다. 비워 두면 초안에서는 빈 자리가 보이고, 정식 공개 후에는 자리가 사라집니다.
- 사진은 `assets/uploads/`에 넣고 `photo: assets/uploads/파일이름.jpg`로 적습니다. 사진이 없으면 이름 머리글자가 나옵니다.

## 양식으로 고치기 (Pages CMS)

`.pages.yml`에 편집 화면이 설정되어 있습니다. [app.pagescms.org](https://app.pagescms.org)에 GitHub으로 로그인해 이 저장소를 연결하고, Collaborators에서 교수님을 이메일로 초대하면 GitHub 계정 없이 논문과 멤버를 고칠 수 있습니다.

## 정식 공개할 때

1. `_config.yml`의 `draft: true`를 `false`로 바꿉니다. 그전까지는 검색엔진에 노출되지 않게 되어 있습니다.
2. Settings → Pages → Custom domain에 `spa.snu.ac.kr`을 먼저 등록한 뒤, 정보화본부에 DNS 변경을 신청합니다.

## 첫 화면 장면

`assets/scene.js`가 WebGL로 실시간으로 그립니다. 외부 라이브러리는 없습니다. 차는 마우스가 있는 쪽으로 경로를 잡고, 도로를 클릭하면 장애물이 생겨 피해 갑니다. 실제 센서 데이터가 아니라 시뮬레이션이며, WebGL2가 없는 기기에서는 `assets/img/poster.jpg`가 대신 나옵니다.

글꼴: Barlow, Barlow Semi Condensed (SIL Open Font License, `assets/fonts/OFL.txt`)
