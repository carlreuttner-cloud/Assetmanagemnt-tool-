# Design, brand and trust: Ivy League courses for professional software

Part of the web engineering library ([course-library.md](course-library.md), [visual-design.md](visual-design.md)). Compiled 3 Dec 2026.

**Why this file exists:** the other two files cover how to build websites and how to make them look good. This file answers a third question: **what makes business software appealing to the people who buy and use it?** Examples are a bank, a family office or an asset manager. The answer comes from three kinds of Ivy League courses: UX/interaction design, data visualization, and brand/marketing.

Carl's guidance (3 Dec 2026): web design and UX matter more than marketing. Marketing is the supporting lens.

---

## 1. Ivy League courses

### UX and interaction design (most important)

| Course | What it teaches | Public material | Link |
|---|---|---|---|
| **Brown CSCI 1300 Interaction Design** (formerly "User Interfaces and User Experience"), Jeff Huang, Spring 2025 | When to use which interface, modelling user interaction, UX principles, prototyping, evaluating UIs. Studios plus a portfolio instead of an exam. | Syllabus and guides are public Google Docs. Slides are on Canvas (login). | https://cs.brown.edu/courses/csci1300 |
| **Harvard CS 179 Design of Useful and Usable Interactive Systems**, Elena Glassman | Needfinding, design arguments, heuristic evaluation, storyboarding, prototyping, design feedback, pitching. No programming required. | **Slides and handouts are public PDFs**, and there is a podcast. | https://glassmanlab.seas.harvard.edu/cs179.html |
| **Columbia COMS 4170 UI Design**, Lydia Chilton | Information design, grids, colour/type/Gestalt, navigation, graphic design | Slide PDFs | see course-library.md §1.4 |
| **Princeton COS 436 Human-Computer Interaction**, Andrés Monroy-Hernández, Fall 2024 | HCI survey: interactive and social computing, AI+HCI, design tools, accessibility, group project | Page only, no slides | https://www.cs.princeton.edu/courses/archive/fall24/cos436/ |
| **Cornell INFO 4400 Qualitative User Research and Design Methods**, G. Leshed, Spring 2026 | Research, ideation, critique, prototyping and evaluation of interactive technologies | Roster only | https://classes.cornell.edu/browse/roster/SP26/class/INFO/4400 |
| **Cornell COMM/INFO 3450 Human-Computer Interaction Design**, Dan Cosley (2012 syllabus) | Process, communication and trade-offs in designing for people. It runs a "Hall of Fame/Shame" critique exercise. Readings: Norman, Krug *Don't Make Me Think*, Williams *The Non-Designer's Design Book*. | Syllabus | https://www.cs.cornell.edu/~danco/teaching/3450-fa12/syll-mostly.htm |

### Data visualization (key for dashboards like the asset tool)

| Course | What it teaches | Link |
|---|---|---|
| **Harvard CS171 / SCI-6472 Visualization**, Johannes Knittel, Fall 2024 | Design principles for data visualization: visual perception, data and image models, interaction, web-based interactive charts. Materials are on Canvas (login). | https://www.gsd.harvard.edu/course/visualization-at-seas-fall-2024/ |
| **Yale: Edward Tufte** (Professor Emeritus of Political Science, Statistics and Computer Science) | Not a current course, but the standard Ivy source on information design. Key ideas: data-ink ratio, small multiples, sparklines, no chart junk, "above all else show the data". Books: *The Visual Display of Quantitative Information*, *Envisioning Information*. | https://www.edwardtufte.com |

### Brand and marketing (supporting lens)

| Course | What it teaches | Link |
|---|---|---|
| **Columbia Business School: Marketing Aesthetics** (Bernd Schmitt, Pauline Brown); **Managing Brands, Identities and Experiences** (Schmitt, EMBA) | How a brand looks and feels as a strategic asset. Visual identity is one of the touchpoints customers judge. No public syllabus. | https://business.columbia.edu/globalbrands/students |
| **Columbia B8621 Strategic brand management in a digital environment** | Brands are managed at every touchpoint, "from naming and visual identity to packaging, retail, and customer service". Ends with a brand launch pitch. | https://courses.business.columbia.edu/B8621 |
| **Columbia B8681 Brand management** | Segmentation, positioning, distinct benefits, execution | https://courses.business.columbia.edu/B8681 |
| **Wharton MKTG 611 Marketing Management** (Marissa Sharif) | Segmentation, targeting and positioning (STP), brand equity, go-to-market | https://mba-inside.wharton.upenn.edu/wp-content/uploads/2025/05/202530_MKTG6110003.pdf |
| **Wharton MKTG 2390 Visual Marketing**, **MKTG 2780 Strategic Brand Management** | Course titles only on the public list | https://marketing.wharton.upenn.edu/ug-course-list/ |
| **Dartmouth Tuck: Introduction to B2B Marketing; Brand Strategy** | B2B growth, buying centres, value communication. The brand promise must be "relevant, credible, and consistent". | https://faculty.tuck.dartmouth.edu/faculty-research/market/courses |
| **Harvard Extension: Business-to-Business Marketing** (John Teopaco; archived) | Organizational buyers decide in groups and are value-driven, judging on economic and functional criteria | https://pll.harvard.edu/course/business-business-marketing |
| **Harvard Extension: Logo Design and Brand Identity** (archived) | Brand identity as visual communication across web, print and mobile | https://pll.harvard.edu/course/logo-design-and-brand-identity |

Caveat: the business school courses publish descriptions but not slides. The principles below combine those descriptions with standard frameworks (STP, brand promise, Tufte), not with lecture content we could read.

---

## 2. Principles for making B2B software appealing

1. **Position before you paint (Wharton STP).** First decide who each look is for. Then choose colours and fonts that signal that segment's values. A bank wants sober, an investor wants premium, a tech-savvy team wants modern.
2. **The brand promise has to be visible (Columbia, Tuck).** A promise such as "every number with its source" should become a recognisable visual signature, not stay a hidden feature. It must look the same in every touchpoint: app, PDF, Excel, login, e-mail.
3. **B2B buyers decide in groups and on value (Harvard, Tuck).** The person who buys is rarely the only user. Design for the demo moment (first impression, calm, credible), for the daily user (density, speed) and for the report reader (print and PDF).
4. **Aesthetics buys trust and patience (aesthetic-usability effect, taught in the HCI courses).** People judge polished software as more usable and more credible. Small sloppiness, such as misaligned numbers or inconsistent colours, costs credibility fast with finance users.
5. **Show the data (Tufte, Harvard Visualization).** Remove gridlines, borders and fills that do not carry information. Use small multiples instead of spaghetti charts and sparklines for trends, and label directly instead of relying on legends.
6. **Colour carries meaning, not decoration (Columbia 4170, Tufte).** Use one accent per theme. Semantic colours (good, warning, bad) are the same in every theme. Never tint things in different colours just to make them pretty.
7. **Consistency across themes (Nielsen heuristic 4).** Themes may change mood (colour, type, density, radius) but never layout logic, wording or numbers.
8. **Critique by Hall of Fame/Shame (Cornell 3450).** Put screenshots side by side, name what works and what does not, and fix the worst first.
