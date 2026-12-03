# 05. 디렉토리 구조

```text
orbit/
├── .env.example                 # 환경 변수 템플릿 (실제 .env는 커밋하지 않음)
├── .gitignore                   # node_modules, .env, client/build 등 제외
├── CLAUDE.md                    # Claude Code 작업 지침
├── README.md                    # 프로젝트 소개, 실행 방법
├── package.json                 # 루트: 서버 의존성, 실행 스크립트
├── package-lock.json
├── docs/                        # 프로젝트 설계 문서 (이 폴더)
│
├── server/                      # Express 백엔드 (CommonJS)
│   ├── server.js                # 앱 진입점: 미들웨어, 라우트, 에러 핸들러, DB 초기화 후 listen
│   ├── config/
│   │   └── db.js                # 커넥션 풀, initDatabase (DB·테이블 생성)
│   ├── db/
│   │   └── schema.sql           # 테이블 정의 (서버 시작 시 자동 실행)
│   ├── routes/
│   │   ├── postRoutes.js        # /api/posts
│   │   ├── commentRoutes.js     # /api/comments
│   │   └── userRoutes.js        # /api/users
│   ├── controllers/
│   │   ├── postController.js    # 게시글 요청 검증·응답
│   │   ├── commentController.js # 댓글 요청 검증·응답, 게시글 존재 확인
│   │   └── userController.js    # 회원 요청 검증, bcrypt 해싱
│   ├── models/
│   │   ├── Post.js              # posts 테이블 쿼리
│   │   ├── Comment.js           # comments 테이블 쿼리
│   │   └── User.js              # users 테이블 쿼리 (password 제외 컬럼 상수)
│   └── utils/
│       └── asyncHandler.js      # async 함수 에러를 next()로 전달
│
└── client/                      # React 프론트엔드 (Create React App)
    ├── .env.production          # INLINE_RUNTIME_CHUNK=false (CSP 대응)
    ├── package.json             # 클라이언트 의존성, proxy → :5000
    ├── public/                  # index.html, manifest, 아이콘
    └── src/
        ├── index.js             # React 18 createRoot 진입점
        ├── App.js               # 라우팅, 레이아웃 (Header/Sidebar/Footer)
        ├── App.css / index.css  # 전역 스타일
        ├── api.js               # axios 인스턴스 + API 호출 함수 모음
        ├── App.test.js          # 헤더 렌더링 테스트 (유일한 테스트)
        ├── setupTests.js        # jest-dom 설정
        ├── reportWebVitals.js   # CRA 기본 파일
        ├── components/
        │   ├── Header.jsx       # 상단 헤더, 사이드바 토글 버튼
        │   ├── Sidebar.jsx      # 메뉴 목록 (NavLink)
        │   └── Footer.jsx       # 하단 푸터
        ├── pages/
        │   ├── Home.js          # 메인 소개
        │   ├── Posts.js         # 게시글 작성 폼 + 목록
        │   ├── PostDetail.js    # 게시글 상세, 댓글
        │   ├── About.js         # 안내 (placeholder)
        │   └── Contact.js       # 연락처 (placeholder)
        └── styles/
            ├── Header.css
            ├── Sidebar.css
            └── Footer.css
```

## 위치 규칙

| 추가할 것 | 위치 |
| --- | --- |
| 새 API 엔드포인트 | `server/routes` → `server/controllers` → `server/models` 순서로 추가 |
| 새 테이블 | `server/db/schema.sql` 에 `CREATE TABLE IF NOT EXISTS` 추가 |
| 새 API 호출 함수 | `client/src/api.js` |
| 새 화면 | `client/src/pages/` 에 추가 후 `App.js`에 Route 등록 |
| 재사용 UI | `client/src/components/` |
| 컴포넌트 스타일 | `client/src/styles/` (컴포넌트와 같은 이름) |

## 참고

- `client/build/`는 빌드 산출물이므로 저장소에 두지 않는다 (`.gitignore`).
- `client/` 파일 확장자는 `.js`와 `.jsx`가 섞여 있다. 기존 파일 스타일을 따른다.
