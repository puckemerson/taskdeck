# Reusable Handbook Template System

## 1) Supported Trim Sizes

- Primary trims: **6x9 in** and **8.5x11 in**
- Recommended bleed for print interiors: **0.125 in (3.2 mm)** on all outer edges when artwork touches edge
- Safe margin target (low-content interiors):
  - Top: 0.5 in
  - Bottom: 0.5 in
  - Outside: 0.5 in
  - Inside (gutter side): 0.625 to 0.75 in

Use the larger inside margin for books over 200 pages.

---

## 2) Master Grid System

Create 3 reusable interior grid presets per trim:

### A. Writing Grid (guided journaling)
- Header band: 12 to 15 percent of page height
- Body area: remaining height minus footer
- Footer band: 6 to 8 percent
- Body line spacing:
  - 6x9: 0.30 to 0.34 in baseline step
  - 8.5x11: 0.33 to 0.38 in baseline step

### B. Checklist / Tracker Grid
- Header row + table body
- Typical columns:
  - Date
  - Task / Habit
  - Status checkboxes (Mon-Sun or numeric count)
  - Notes
- Column widths by ratio example: 15 / 45 / 25 / 15

### C. Dot / Freeform Grid
- Dot spacing:
  - 6x9: 0.20 to 0.24 in
  - 8.5x11: 0.22 to 0.26 in
- Keep first and last dot rows inside safe margin

---

## 3) Reusable Section Blocks

Build each block as a reusable component with variants for both trims.

1. **Section opener**
   - Section title
   - Optional subtitle/instruction line
   - Decorative divider

2. **Prompt block**
   - Prompt text area (1 to 2 lines)
   - Response area (ruled, blank, dotted)

3. **Tracker block**
   - Label row
   - Repeating check cells
   - Weekly or monthly variant

4. **Reflection block**
   - 2-column layout: wins / lessons
   - Optional rating scale row

5. **Notes block**
   - Full-width ruled area or dot grid

6. **Index block**
   - Entry line + page number cell

---

## 4) Page Type Library

Define page templates and map them to a page-type key for assembly:

- `PT-00` Front matter page
- `PT-01` Title page
- `PT-02` How to use page
- `PT-10` Daily entry page (writing grid)
- `PT-11` Weekly review page
- `PT-12` Monthly tracker page
- `PT-20` Notes page
- `PT-30` Section divider page
- `PT-90` Back matter / resources

### Suggested assembly pattern (example 120-page book)
- Front matter: 4 pages
- Core repeating body:
  - 20 x (`PT-10` x5 + `PT-11` x1) = 120 body pages equivalent pattern can be adjusted
- Back matter: 4 pages

---

## 5) Typography + Stroke Standards

- Body font: readable serif or humanist sans
- Minimum text size:
  - Print body: 10 to 11 pt
  - Instructional microcopy: no smaller than 8.5 pt
- Rule line weights:
  - Primary lines: 0.75 pt
  - Secondary lines: 0.5 pt
  - Avoid hairlines below 0.25 pt for POD consistency
- Grayscale only for low-content interiors unless color printing is intentional

---

## 6) Interior Production Rules

- Export interior as PDF/X-1a or print-ready PDF with embedded fonts
- Keep all content in CMYK-safe grayscale (rich black text avoided for small type)
- No live transparency where possible
- Verify odd/even page alignment and mirrored margins
- Test-print 3 pages:
  - a dense writing page
  - a tracker page with thin lines
  - a section opener with larger text

---

## 7) Cover Template Rules

Cover layout includes: back cover + spine + front cover + bleed

### Standard assumptions
- Bleed: 0.125 in on all sides
- Safety from trim edge: 0.25 in minimum for text, 0.375 in preferred
- Keep barcode-safe area on back lower-right (common POD requirement)

### Cover width formula

**Full cover width** = back width + spine width + front width + (2 x bleed)

For symmetric trim:
- back width = trim width
- front width = trim width

So:

**Full cover width** = (2 x trim width) + spine width + 0.25 in

### Cover height formula

**Full cover height** = trim height + (2 x bleed)

So:
- 6x9 cover height = 9.25 in
- 8.5x11 cover height = 11.25 in

---

## 8) Spine Calculation Notes

Spine width depends on page count and paper stock.

General formula:

**Spine width** = page count x paper-caliper-per-page

Common POD approximation factors:
- Black ink on cream/white paper: often around **0.002252 in per page**
- Color or different stocks can vary. Always verify with the printer's calculator.

### Example calculations

1) 120-page 6x9 B&W interior:
- spine ≈ 120 x 0.002252 = 0.270 in
- full cover width ≈ (2 x 6) + 0.270 + 0.25 = 12.520 in

2) 200-page 8.5x11 B&W interior:
- spine ≈ 200 x 0.002252 = 0.450 in
- full cover width ≈ (2 x 8.5) + 0.450 + 0.25 = 17.700 in

Round to 3 decimals and match printer template output exactly when available.

---

## 9) Reusability Packaging Structure

Recommended folder structure:

- `templates/interior/6x9/`
  - `grid-writing`
  - `grid-tracker`
  - `grid-dot`
  - `page-types/`
- `templates/interior/8.5x11/`
  - same structure
- `templates/cover/`
  - `cover-formulas.md`
  - `spine-reference-table.csv`
- `styles/`
  - typography tokens
  - stroke tokens
  - spacing tokens

This enables quick recomposition of multiple low-content products from one system.

---

## 10) QA Checklist (Reusable)

- Margins and safe zones validated for selected trim
- Mirrored inside/outside margins correct
- Page numbers and section flow verified
- Line weights print-safe
- Fonts embedded in final PDF
- Cover dimensions match page count and paper type
- Spine text omitted if spine < 0.08 in (typical readability threshold)
- Final proof against printer-specific template before publish
