# Visual Design Library: making websites look good

Part of the web engineering library ([course-library.md](course-library.md)). Compiled 3 Dec 2026.

**Rule of this project: function comes first, looks come second, but both matter.** A beautiful page that is confusing has failed. A clear page that looks careless loses trust. Good visual design is mostly *clarity made visible*: hierarchy, spacing, alignment and restraint.

---

## 1. Courses with visual design material

| Course | What it is good for | Link |
|---|---|---|
| Columbia COMS 4170 UI Design (Lydia Chilton) | Information design, grids & layout, colour/type/Gestalt, graphic design. Slide PDFs. | https://coms4170.cs.columbia.edu/2025-spring/index.html |
| MIT 6.4500 Design for the Web | One lecture each on graphic design, layout, typography, colour, animation, mixed with code | https://designftw.mit.edu/lectures/gd/ · /typography/ · /color/ · /layout/ · /animation/ |
| MIT 6.1040 Software Design | L12 UI Visual Design, L11 Interaction Design | https://61040-fa24.github.io/assets/lecture-notes/L12-visual-design.pdf |
| RISD Web Type (Rhode Island School of Design) | Typography *for the web*, taught at the top US design school; open syllabus and exercises | https://risd-web.github.io/webtype-spring2020/syllabus2021 |
| Yale School of Art, Intro to Graphic Design | Course description: form, type, image, composition (materials not public) | https://art.yale.edu/s131 |
| Stanford CS193X lecture 17 | Mobile pages and CSS tricks | https://web.stanford.edu/class/cs193x/lectures/17/17-slides.pdf |

---

## 2. The essential reading

Free online:
- **Butterick's Practical Typography**: the single best free guide to type on screen. Start with the "Typography in ten minutes" and "Summary of key rules" pages. https://practicaltypography.com/
- **Stop Stealing Sheep & Find Out How Type Works** (Spiekermann), free PDF hosted by Google Fonts: https://fonts.google.com/knowledge/stop_stealing_sheep.pdf
- **Google Fonts Knowledge**: short lessons on choosing and pairing type: https://fonts.google.com/knowledge
- **Every Layout** (Pickering & Bell): robust CSS layout patterns that look good at every screen size: https://every-layout.dev
- **Laws of UX**: psychology behind good-looking *and* usable interfaces: https://lawsofux.com

Books worth buying:
- **Refactoring UI** (Wathan & Schoger): practical visual design for developers, the best fit for building your own software. https://www.refactoringui.com
- *Thinking with Type* (Ellen Lupton)
- *Grid Systems in Graphic Design* (Josef Müller-Brockmann)
- *The Elements of Typographic Style* (Bringhurst); web version: https://webtypography.net

---

## 3. Practical tools

Type and spacing
- **Utopia**: fluid type and spacing scales that grow smoothly from phone to desktop: https://utopia.fyi
- **Type Scale**: preview a modular scale: https://typescale.com

Colour
- **OKLCH picker** (Evil Martians), for perceptually even colours in modern CSS: https://oklch.com · background: https://evilmartians.com/chronicles/exploring-the-oklch-ecosystem-and-its-tools
- **Radix Colors**: ready-made accessible 12-step scales with dark mode: https://www.radix-ui.com/colors
- **Colorbox** (built for Lyft): generate accessible palettes: https://colorbox.io/accessible-color-palette
- **Contrast check (WCAG)**: https://webaim.org/resources/contrastchecker/

Icons and components
- Lucide icons https://lucide.dev · Heroicons https://heroicons.com
- shadcn/ui (good default component styling for React): https://ui.shadcn.com

---

## 4. Good-looking sites to learn from (inspiration galleries)

- **Godly**: hand-picked, very high bar, modern: https://godly.website
- **Land-book**: landing pages, easy to browse by category: https://land-book.com
- **SiteInspire**: calmer, editorial and typographic sites: https://www.siteinspire.com
- **Awwwards**: award winners; very visual, sometimes style over function, so use critically: https://www.awwwards.com/websites/
- **Mobbin**: real app and web screens from shipped products, good for *functional* patterns (sign-up flows, settings, dashboards): https://mobbin.com
- **Lapa Ninja**: landing page gallery: https://www.lapa.ninja

Products widely praised for function *and* looks, worth studying directly: Linear, Stripe, Vercel, Apple, Notion, GOV.UK (plain but extremely clear).

---

## 5. The "make it pretty" checklist (function first)

Use this when we review a design. Each item serves clarity first, beauty second.

**Hierarchy**
1. One clear focal point per screen: what should the user see first?
2. Emphasise by de-emphasising: make secondary text lighter or smaller rather than making primary text louder.
3. Use size, weight and colour for hierarchy, not just size.

**Spacing and layout**
4. Use a spacing scale (e.g. 4, 8, 12, 16, 24, 32, 48, 64 px) and nothing in between.
5. Start with too much white space, then remove it.
6. Group related things closer together than unrelated things (Gestalt proximity).
7. Align everything to a grid; limit line length to about 45 to 75 characters.

**Typography**
8. One typeface (two at most), a clear type scale, body text at least 16 px.
9. Line height about 1.4 to 1.6 for body text, tighter for headings.

**Colour**
10. One brand colour plus a range of greys; add accent colours only for meaning (success, warning, error).
11. Text contrast of at least 4.5:1 (WCAG AA). Never use colour as the only signal.
12. Plan dark mode from the start (OKLCH or Radix scales make this easy).

**Details that make it feel finished**
13. Consistent corner radius, shadow style and icon set.
14. Every interactive element has hover, focus, active and disabled states.
15. Empty states, loading states and error states are designed, not left blank.
16. Subtle motion (150 to 250 ms) for feedback, never for decoration alone.

**Function checks that override looks**
17. Can a new user tell what the page is for in 5 seconds?
18. Does it work with keyboard only and at 320 px wide?
19. Is the main action obvious and reachable?

---

## Sources
- RISD Web Type syllabus: https://risd-web.github.io/webtype-spring2020/syllabus2021
- Yale Intro to Graphic Design: https://art.yale.edu/s131
- Practical Typography: https://practicaltypography.com/
- Stop Stealing Sheep PDF: https://fonts.google.com/knowledge/stop_stealing_sheep.pdf
- OKLCH ecosystem: https://evilmartians.com/chronicles/exploring-the-oklch-ecosystem-and-its-tools
- Colorbox: https://colorbox.io/accessible-color-palette
- Inspiration roundups: https://www.creativebloq.com/web-design/best-web-design-galleries-3132175 , https://webflow.com/blog/web-design-inspiration
- Tool, gallery and book links not in this list (Utopia, Radix, Every Layout, Godly, Mobbin and others) are well-known resources added from general knowledge and were not re-fetched today.
