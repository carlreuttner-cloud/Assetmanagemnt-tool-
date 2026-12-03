# Web Engineering Course Library

Reference library for the "website design" project. Compiled 3 Dec 2026 from the live course websites listed below. Use it as shared context when we discuss the design of websites and when building your own software.

**What is in here**
1. The 10 core courses (Ivy League plus Stanford and MIT), with lecture lists and slide links
2. What all of them agree on: the common curriculum
3. Design principles distilled from the courses
4. Extra references for building your own software
5. Gaps and caveats
6. Visual design (making it look good): see [visual-design.md](visual-design.md)
7. Downloaded slide PDFs (local copies on Carl's computer)
8. Design, brand and trust for business software (UX, data visualization and marketing courses): see [design-marke-und-vertrauen.md](design-marke-und-vertrauen.md)

> Note on "Ivy League": not every Ivy has a strong public web course. Harvard, Princeton, Columbia, Penn, Brown and Cornell do, and their materials are below. Yale and Dartmouth teach web courses but publish little openly (see section 5). Stanford and MIT are not Ivies, but their courses are the most complete public web engineering material in the world, so they are included.

---

## 1. The courses

### 1.1 Harvard: CS50 Web Programming with Python and JavaScript (CSCI E-33a)
- Instructors: Brian Yu, David J. Malan. Free on OpenCourseWare.
- Site: https://cs50.harvard.edu/web/ · Fall 2025 syllabus: https://cs50.harvard.edu/extension/web/2025/fall/syllabus/
- Videos: https://www.youtube.com/playlist?list=PLhQjrBD2T380xvFSUmToMMzERZ3qB5Ueu
- Stack: HTML/CSS, Git, Python, Django, SQL, JavaScript, React, Bootstrap
- Lectures (each has notes, slides, source and video at `https://cs50.harvard.edu/web/weeks/N/`):
  0 HTML and CSS · 1 Git · 2 Python · 3 Django · 4 SQL, Models and Migrations · 5 JavaScript · 6 User Interfaces · 7 Testing, CI/CD · 8 Scalability and Security
- Projects: 0 Search (Google front end clone), 1 Wiki, 2 Commerce (auction site), 3 Mail (single-page email client), 4 Network (social network), Final project. https://cs50.harvard.edu/web/projects/
- Grading insight: project score = 3×correctness + 2×design + 1×style.

### 1.2 Harvard (with Yale): CS100 Software Engineering in the Arts and Humanities, Fall 2019
- Curriculum with slides: https://cs.harvard.edu/100/curriculum/ · Syllabus: https://cs.harvard.edu/100/syllabus
- Stack: Git, HTML, CSS, Sass, JavaScript, jQuery, Node.js, SQL (SQLite), React, Heroku
- Slides (PDF): lecture0 Intro & Git, lecture1 Git/HTML/CSS, lecture2 JavaScript, lecture3 JavaScript cont., lecture5 Node.js, lecture6 Node.js, lecture7 SQL, lecture9 OOP & React I, lecture11 Final projects, lecture12 Heroku. Pattern: `https://cs.harvard.edu/100/curriculum/pdfs/lectureN.pdf`, code at `.../zips/lectureN.zip`
- Final project: team of 3 to 4, React front end, Node back end, SQL database, deployed.

### 1.3 Princeton: COS 333 Advanced Programming Techniques (Spring 2026)
- Instructor: Robert Dondero. Lectures: https://www.cs.princeton.edu/courses/archive/spr26/cos333/lectures.html · Schedule: .../schedule.html
- Sample slides: https://www.cs.princeton.edu/courses/archive/spring26/cos333/lectures/01overview/01overview.pdf
- Stack: Python, SQLAlchemy, Flask/WSGI, HTML, JavaScript, React, CSS, Bootstrap
- Lectures: 1 Course Overview · 2 Version Control · 3 Python · 4 Database Programming · 5 The Project · 6 Network Programming · 7 Concurrent Programming · 8 Web Programming · 9 Server-side: CGI · 10 Server-side: Python · 11 Web App Deployment · 12 JavaScript Language · 13 Client-side: JavaScript · 14 Client-side: CSS · 15 Web Security · 16 XML · 17 Server-side Options · 18 Client-side Options · 19 Software Engineering · 20 Conclusion
- Why it matters for you: the team project runs like a real product. Milestones are requirements, approval meeting, wireframes, prototype demo, alpha, beta, optional UI expert meeting, final presentation, plus a "grader's guide" and "product evaluation".
- Readings: *The Practice of Programming* (Kernighan & Pike), *The Road to React* (Wieruch), *Beginning Software Engineering* (Stephens).

### 1.4 Columbia: COMS 4170 User Interface Design (Spring 2025)
- Instructor: Lydia Chilton (adapted from Stanford CS 247). Site: https://coms4170.cs.columbia.edu/2025-spring/index.html
- **The best design-focused course in this list.** Slides at `https://coms4170.cs.columbia.edu/2025-spring/slides/`:
  - coms4170-1-intro.pdf (Usability heuristics)
  - coms4170-2-information-design.pdf
  - coms4170-3-layout-grids.pdf
  - coms4170-4-user-models.pdf (user interaction models)
  - coms4170-5-js-widgets.pdf
  - coms4170-6-feedback.pdf
  - coms4170-7-direct-manipulation.pdf
  - coms4170-8-navigation.pdf (menus and navigation)
  - coms4170-9-saving-data.pdf
  - coms4170-10-navbar-widgets.pdf
  - coms4170-11-dbs-templates.pdf
  - coms4170-12-color-type-gestalt.pdf
  - coms4170-13-inclusive-design-accessibility.pdf
  - coms4170-14-project-intro-and-brainstorming.pdf
  - coms4170-16-low-fi-prototypes.pdf
  - 4170-Bridging-Design-and-Code-with-Gen-AI-April-2025.pdf
  - coms4170-17-technical-prototypes.pdf
  - coms4170-18-graphic-design.pdf
- Homework: `https://coms4170.cs.columbia.edu/2025-spring/hw/hwN/hwN.pdf` (N = 1 to 10)
- Lecture videos on Panopto, e.g. https://cvn.hosted.panopto.com/Panopto/Pages/Viewer.aspx?id=9fdbbca7-3f61-45db-86ad-b26c013ef545 (Usability Heuristics)

### 1.5 Penn: CIS 1962 JavaScript (Fall 2026)
- Instructor: Voravich Silapachairueng. Site: https://upenn-cis-1962.vercel.app/ · Syllabus: /syllabus · Style guide: /styleguide
- **The most current modern-stack course in this list.** Slides: `https://upenn-cis-1962.vercel.app/lectures/LecN_1962_fa26.pdf` (N = 1 to 12)
  1 Intro to JavaScript · 2 Collections, Control Flow, Strings · 3 Project Management and TypeScript · 4 HTML, CSS, DOM · 5 Async JS, OOP, Error Handling · 6 React and Web Bundlers · 7 React Hooks, Style, Routing, Libraries · 8 Backend with Express and Authorization · 9 Deployment, Caching, Web Security · 10 WebSockets & Socket.io · 11 Server-side Rendering & Next.js · 12 Accessibility, Mobile, State of JS
- Homework: HW1 Data Analysis, HW2 Type Validation, HW3 Portfolio, HW4 ChatJS, HW5 Pokedex, HW6/7 Blog, Final project. `https://upenn-cis-1962.vercel.app/hw/...`
- Stack: JavaScript, TypeScript, React, Express, Socket.io, Next.js, ESLint

### 1.6 Brown: CSCI 1320 Creating Modern Web and Mobile Applications (Spring 2021)
- Instructor: Steve Reiss. Site: https://cs.brown.edu/courses/csci1320/ · Syllabus: https://cs.brown.edu/courses/cs132/syllabus2021.pdf
- Every lecture has PDF + PPTX slides (Google Drive) and a Panopto video, linked from the course site. Lecture order:
  Intro · Browser and HTML · Accessibility · JavaScript · DOM (x2) · Requirements and Specifications · Frameworks/Vue · Web Server · Node.js · Web Architectures I & II · Project Elevator Pitches · Databases I (SQL) & II (NoSQL) · Mobile Apps · NativeScript · HCI I, II, III · Security I, II, III · Privacy · Testing I & II
- Older slide PDFs on the site, e.g. https://cs.brown.edu/courses/csci1320/lectures/cs132lect13.pdf
- Why it matters for you: there is a **designer track** (wireframes & mockups, prototype instead of backend/mobile code), and the team project is built for **real clients** with requirements, specs, user feedback, front-end design, implementation design, testing reports.

### 1.7 Cornell: INFO 2300 Intermediate Design and Programming for the Web, and CS 5356 Building Startup Systems
- INFO 2300 (Kyle Harms): https://pages.github.coecis.cornell.edu/info2300-2020sp/info2300-2020sp-website/syllabus.html. PHP, SQLite, HTML, JS, with design, inclusivity and usability emphasised. Text: *PHP 7 Solutions* (Powers). Slides are not posted publicly.
- CS 5356 Building Startup Systems (Cornell Tech): https://classes.cornell.edu/browse/roster/SP25/class/CS/5356. "Bridge the gap between academic computer science and production software engineering": web and mobile apps, data storage, version control. Old public site: https://www.cs.cornell.edu/courses/cs5356/2014fa/

### 1.8 Stanford: CS142 Web Applications (Spring 2023)
- Instructor: Mendel Rosenblum. Site: https://web.stanford.edu/class/cs142 · Lectures: https://web.stanford.edu/class/cs142/lectures.html
- **The most complete slide set for full-stack architecture.** All slides at `https://web.stanford.edu/class/cs142/lectures/<name>.pdf`:
  Intro · HTML · CSS · URLs · JavaScriptBasics · JavaScriptProgramming · JavaScriptNewFeatures · DOM · Events · FrontEnd · ReactJS · SPA · RWD (responsive design) · WebApps · HTTP · ServerCom · WebServers · NodeJS · Express · Database · Sessions · Input · StateManagement · WebAppSecurity · NetworkAttacks · SessionAttacks · CodeInjection · PhishingAttacks · DOSAttacks · LargeScaleWebApps · Datacenters · FutureWebAppTech
- Stack: MERN (MongoDB, Express, React, Node). Projects 1 to 8 build up to a full photo-sharing app.
- Bonus: the 2009 John Ousterhout version (Rails era, very good on abstractions): https://crypto.stanford.edu/cs142/lectures/lectureNotes.html, incl. "Designing Abstractions" (abstraction.html).

### 1.9 Stanford: CS193X Web Programming Fundamentals (Spring 2023)
- Lectures: https://web.stanford.edu/class/cs193x/lectures.html. Slides `https://web.stanford.edu/class/cs193x/lectures/NN/NN-slides.pdf` with starter and finished code zips.
- 19 lectures: HTML · JS intro · ADTs/classes/modules · Events & DOM · Forms & styles · CSS & layout · CSS Layouts · CSS odds and ends · async/await, APIs, JSON · REST APIs (x2) · Node servers · Node API backends · MongoDB · App organisation & History API · Authentication · Mobile & CSS tricks · Accessibility · Wrap-up

### 1.10 MIT: 6.1040 Software Design (Fall 2024), 6.4500 Design for the Web, 6.170 Software Studio
**6.1040 Software Design**, https://61040-fa24.github.io (Daniel Jackson's concept-design course; staff not re-checked). This is the best course on *how to decide what software to build*. Notes at `https://61040-fa24.github.io/assets/lecture-notes/`:
- L01 Problems Matter · L02 Ethics and Value Sensitive Design · L03 Divergent Thinking · L04 Towards Concepts · L05 Concept Basics · L06 Concept Design Moves · L07 Data Design · L08 Service Design · L09 Reactive Frameworks · L11 UI Interaction Design · L12 UI Visual Design · L13 User Testing · L15/L16 Design that Matters
- Recitations: static site generators, wireframing, Node/Express, MongoDB, HTML/CSS, Vue 1 & 2
- Process: Needfinding, then Divergent Design, Convergent Design, Backend, Frontend, User Testing
- Core book: *The Essence of Software* (Jackson), https://essenceofsoftware.com

**6.4500 Design for the Web: Languages and User Interfaces** (taught by Lea Verou and David Karger in past years; staff not re-checked), https://designftw.mit.edu/ · schedule: https://designftw.mit.edu/schedule/
- Mixes HCI, visual design and code, one lecture each. Lecture pages at `https://designftw.mit.edu/lectures/<slug>/`:
  introduction · html · learnability · gd (graphic design) · efficiency · css · safety · heuristic-eval · layout · prototyping · javascript · universal · dom-events · patterns · functions · typography · async · color · apis · viz · animation · web-standards · Design for AI (Google Slides)
- Recommended text: Don Norman, *The Design of Everyday Things*.

**6.170 Software Studio, Spring 2013** (Daniel Jackson, OCW): https://ocw.mit.edu/courses/6-170-software-studio-spring-2013/pages/lecture-notes/
- 64 short PDFs: web structure, HTTP, DNS, separation of concerns, MVC, REST, object/data modelling, **design concepts** (identifying concepts, design moves, idioms), JavaScript closures/prototypes, DOM, Ajax, web security (injection, XSS, CSRF), development processes, pitching.

### Also worth knowing
- **Berkeley CS169 Software Engineering** (Armando Fox, David Patterson): agile, BDD/TDD, SaaS architecture, Rails. Book: *Engineering Software as a Service*, https://saasbook.info. Course org: https://github.com/cs169
- **University of Helsinki Full Stack Open**: free, very current (React, Node, TypeScript, GraphQL, CI/CD, containers): https://fullstackopen.com/en/

---

## 2. The common curriculum (what all these courses agree on)

Every course teaches roughly this sequence. Use it as a checklist for your own software:

1. **Structure**: semantic HTML, URLs, HTTP request/response
2. **Presentation**: CSS cascade, box model, Flexbox/Grid layout, responsive design
3. **Behaviour**: JavaScript, DOM, events, async/fetch, JSON APIs
4. **Front-end architecture**: components and reactive state (React or Vue), single-page apps, routing, SSR (Next.js)
5. **Back end**: Node/Express or Python/Django/Flask, REST API design
6. **Data**: SQL schemas, migrations, ORMs, NoSQL; data modelling before code
7. **Users and state**: sessions, cookies, authentication, authorisation, input validation
8. **Security**: same-origin policy, XSS, CSRF, SQL injection, phishing, DoS
9. **Quality**: testing, CI/CD, version control, code review, style guides
10. **Shipping**: deployment, caching, scalability, data centres
11. **People**: accessibility, usability testing, privacy, ethics

---

## 3. Design principles distilled from the courses

Use these as the lens when we critique website designs together.

**Usability (Nielsen's 10 heuristics, taught at Columbia, MIT, Brown)**
1. Visibility of system status 2. Match with the real world 3. User control and freedom (undo) 4. Consistency and standards 5. Error prevention 6. Recognition over recall 7. Flexibility and efficiency 8. Aesthetic, minimalist design 9. Help users recover from errors 10. Help and documentation. Source: https://www.nngroup.com/articles/ten-usability-heuristics/

**MIT 6.4500's three usability lenses**: *Learnability* (can a new user figure it out?), *Efficiency* (is an expert fast?), *Safety* (are errors rare and recoverable?).

**Visual design (Columbia lectures 2, 3, 12, 18; MIT gd/typography/color)**
- Information hierarchy: the most important thing is the most visible
- Grids and alignment; consistent spacing scale
- Gestalt: proximity, similarity, continuity, closure, figure/ground
- Typography: few typefaces, clear scale, line length about 45 to 75 characters
- Colour: limited palette, sufficient contrast, colour never the only signal

**Interaction (Columbia 4 to 8; MIT animation & feedback)**
- Every action gets immediate feedback
- Direct manipulation where possible; visible affordances
- Navigation tells users where they are, where they can go, how to get back

**Concept design (MIT 6.1040 / 6.170, Daniel Jackson)**
- Software is made of *concepts* (e.g. "upvote", "reservation", "folder"), each with a purpose, state and actions
- Design concepts first, keep each independent, then compose them through "synchronisations"
- Most usability problems are concept problems, not pixel problems

**Process (Princeton, Brown, MIT, Columbia all use it)**
Needfinding / user research, then divergent ideas, then converge, then low-fi wireframes, then a technical prototype, then alpha, then user testing, then beta, then launch.

**Accessibility (every course)**: semantic HTML, keyboard navigation, alt text, contrast, screen-reader testing. Standard: WCAG 2.2, https://www.w3.org/TR/WCAG22/

---

## 4. Extra references for building your own software

Design
- Laws of UX: https://lawsofux.com
- Nielsen Norman Group articles: https://www.nngroup.com/articles/
- *Refactoring UI* (Wathan & Schoger), practical visual design for developers: https://www.refactoringui.com
- *The Design of Everyday Things* (Norman); *Don't Make Me Think* (Krug)
- Design systems to study: Material Design 3 https://m3.material.io · Apple Human Interface Guidelines https://developer.apple.com/design/human-interface-guidelines · GOV.UK Design System https://design-system.service.gov.uk

Engineering
- MDN Web Docs: https://developer.mozilla.org
- web.dev (performance, Core Web Vitals): https://web.dev
- OWASP Top 10 (security): https://owasp.org/www-project-top-ten/
- The Twelve-Factor App (deployable services): https://12factor.net
- *Designing Data-Intensive Applications* (Kleppmann), for data and scaling
- *A Philosophy of Software Design* (Ousterhout, who also taught Stanford CS142)
- *The Essence of Software* (Jackson): https://essenceofsoftware.com

---

## 5. Gaps and caveats
- **Yale** and **Dartmouth** run full-stack courses (Yale's software engineering course, Dartmouth COSC 52 Full-Stack Web Development) but their lecture materials are not public. Dartmouth's catalog: https://dartmouth.smartcatalogiq.com/current/orc/departments-programs-undergraduate/computer-science/cosc-computer-science-undergraduate/cosc-52
- Cornell INFO 2300 does not post slides publicly.
- Course pages change each term. Links were checked on 3 Dec 2026; if a link dies, swap the term in the URL (e.g. `fa24` to `fa25`).
- Section 4 and the Berkeley/Helsinki entries are well-known resources added from general knowledge; their pages were not re-fetched for this file.

---

## 7. Downloaded slide PDFs (local copies)

Downloaded 3 Dec 2026 to Carl's computer by the script `download-slides.ps1` (lives in the project files, not in this repo). Root folder: `C:\Users\Carl\Downloads\web-engineering-library\`

| Folder | Course | Files | Size |
|---|---|---|---|
| `columbia-coms4170\` | Columbia COMS 4170 UI Design (section 1.4) | 18 PDFs | 1.6 GB (very large, image-heavy slides) |
| `mit-6.1040\` | MIT 6.1040 Software Design (1.10), lectures L01 to L16 plus recitations R1 to R7 | 21 PDFs | 167 MB |
| `penn-cis1962\` | Penn CIS 1962 JavaScript (1.5), Lec01 to Lec12 | 12 PDFs | 16 MB |
| `stanford-cs142\` | Stanford CS142 (1.8), numbered 01-Intro to 32-FutureWebAppTech in lecture order | 32 PDFs | 9 MB |
| `harvard-cs100\` | Harvard CS100 (1.2), lecture00 to lecture12 | 10 PDFs | 2.3 MB |
| `stanford-cs193x\` | Stanford CS193X (1.9), 01 to 19 | 19 PDFs | 1.4 MB |
| `brown-csci1320\` | Brown CSCI 1320 (1.6), syllabus only | 1 PDF | 0.1 MB |
| `visual-design\` | *Stop Stealing Sheep* (see visual-design.md) | 1 PDF | |

Not downloaded:
- **Brown lecture slides**: they are on Google Drive and need a sign-in, so they are not actually public. Open them in a browser from the course site if needed. Failed attempts are parked in `brown-csci1320\_bad_html\` and can be deleted.
- **Princeton COS 333**: the slide archive returns 403 Forbidden (restricted to Princeton).
- **Harvard CS50 Web, MIT 6.4500**: lectures are web pages and videos, not PDFs; use the links in section 1.
- **MIT 6.170**: OCW resource pages, no direct PDF links collected.
