# Infographic Builder for Adobe InDesign

An automated infographic generation system for Adobe InDesign. A Node.js pre-processor converts `.docx` source files into structured JSON, and an ExtendScript (`.jsx`) runs inside InDesign to build polished, multi-section infographics from that JSON.

---

## Table of Contents

1. [Overview](#overview)
2. [Prerequisites](#prerequisites)
3. [Installation](#installation)
4. [Usage Workflow](#usage-workflow)
5. [DOCX Formatting Guidelines](#docx-formatting-guidelines)
6. [Customisation](#customisation)
7. [Section Type Reference](#section-type-reference)
8. [Troubleshooting](#troubleshooting)
9. [File Structure](#file-structure)

---

## Overview

The project consists of two scripts that work together:

| Script | Runtime | Purpose |
|--------|---------|---------|
| `scripts/docx-to-json-converter.js` | Node.js | Parses a `.docx` file and outputs structured JSON |
| `scripts/infographic-builder.jsx`   | InDesign ExtendScript | Reads the JSON and renders the infographic |

The reference PDF (`Infographics_Full_Training Data.pdf`) shows examples of finished infographics that inspired the design of this toolchain.

---

## Prerequisites

| Requirement | Minimum Version |
|---|---|
| Adobe InDesign | CC 2020 (v15) or later |
| Node.js | 14.x or later |
| npm | 6.x or later |

---

## Installation

1. **Clone or download** this repository.

2. **Install Node.js dependencies** for the DOCX converter:

   ```bash
   cd scripts
   npm install
   ```

   This installs the single runtime dependency: [`mammoth`](https://github.com/mwilliamson/mammoth.js).

3. No installation is required for the InDesign script — it is run directly from the Scripts panel.

---

## Usage Workflow

### Step 1 — Prepare your DOCX

Author your content in Microsoft Word (or any DOCX-compatible editor) following the [DOCX Formatting Guidelines](#docx-formatting-guidelines) below.

### Step 2 — Convert DOCX → JSON

```bash
cd scripts
node docx-to-json-converter.js path/to/your-document.docx output.json
```

- The first argument is the path to your `.docx` file.
- The second argument (optional) is the output JSON path. Defaults to `infographic-data.json` in the current directory.

To see usage help:

```bash
node docx-to-json-converter.js --help
```

### Step 3 — Open InDesign

Launch Adobe InDesign. No document needs to be open — the script creates a new one.

### Step 4 — Run the InDesign Script

1. Open the Scripts panel: **Window > Utilities > Scripts**
2. Navigate to the `scripts/` folder in the panel.
3. Double-click `infographic-builder.jsx`.
4. A file-chooser dialog will appear — select the JSON file produced in Step 2 (or the provided `sample-data/sample-data.json` for a quick demo).

### Step 5 — Review and Export

The infographic is generated in a new document. Review the layout, make any manual tweaks, then export as PDF or PNG via **File > Export**.

---

## DOCX Formatting Guidelines

The converter detects content types by **heading styles** and **keyword markers** in the text.

### Headings

| Word Style | JSON type | level |
|---|---|---|
| Heading 1 | `header` | 1 |
| Heading 2 | `header` | 2 |
| Heading 3 | `header` | 3 |

The very first **Heading 1** also becomes the document `title`.  
The very first **Heading 2** (if different from the title) becomes the `subtitle`.

### Special Block Markers

Place one of the following keywords at the **start of a normal paragraph** (not a heading). Everything that follows — until the next heading or next marker — is treated as the block's content.

#### `STATS:`

```
STATS:
85% | Customer Satisfaction
1.2M | Users Worldwide
$2.4B | Annual Revenue
128 | Countries Served
```

Each line after the marker must be formatted as `<value> | <label>`.

#### `BAR_CHART:`

```
BAR_CHART:
Revenue by Quarter (USD millions)
Q1 | 520
Q2 | 610
Q3 | 580
Q4 | 690
```

The first line after the marker is the chart title. Subsequent lines are `<label> | <numeric value>`.

#### `PIE_CHART:`

```
PIE_CHART:
Product Line Market Share
Cloud Services | 38
SaaS Platform | 27
Hardware | 18
Other | 17
```

Same format as `BAR_CHART:`. Values do not need to sum to 100 — percentages are calculated automatically.

#### `TIMELINE:`

```
TIMELINE:
Key Events — 2025 Roadmap
Jan 2025 | Platform v4.0 Launch | Released major AI-powered analytics update
Mar 2025 | APAC Expansion | Opened regional offices in Singapore and Tokyo
Jun 2025 | 1 Million Users | Surpassed the enterprise-seat milestone
```

The first line is the timeline title. Each subsequent line is `<date> | <event title> | <description>`.

#### `CALLOUT:`

```
CALLOUT:
star | Award-Winning Platform | Recognised by Gartner as a Leader in Cloud Infrastructure
shield | Enterprise Security | ISO 27001 certified with zero-trust architecture
lightning | 99.99% Uptime | Global network of data centres with guaranteed SLA
```

Each line is `<icon name> | <card title> | <card description>`.  
The icon name is used as the first letter of the icon placeholder circle (e.g. `star` → "S").

### Body Text

Any paragraph that is not a heading and does not start with a marker keyword is treated as plain body text and rendered as a full-width paragraph.

---

## Customisation

### Theme Colours and Fonts

Edit the `theme` block at the bottom of your JSON file:

```json
"theme": {
  "primaryColor":    [0, 120, 200],
  "secondaryColor":  [46, 204, 113],
  "accentColor":     [231, 76, 60],
  "backgroundColor": [255, 255, 255],
  "darkColor":       [44, 62, 80],
  "fontHeading":     "Montserrat",
  "fontBody":        "Open Sans"
}
```

Colours are specified as RGB arrays with values in the range **0 – 255**.  
Font names must match fonts installed on your system. If a font is not found, InDesign falls back to the document default.

### Page Dimensions

Edit the constants near the top of `infographic-builder.jsx`:

```javascript
var PAGE_WIDTH  = 595;   // points (≈ A4 width)
var PAGE_HEIGHT = 2400;  // points — extended automatically if content overflows
var MARGIN_H    = 40;    // left/right margin in points
var MARGIN_TOP  = 40;    // top margin in points
```

72 points = 1 inch. Common widths: A4 = 595 pt, Letter = 612 pt, A3 = 842 pt.

### Chart Colour Palette

The palette array in `infographic-builder.jsx` controls the colours cycled across bar chart bars, pie chart wedges, and stat boxes:

```javascript
var PALETTE = [
  [0,   120, 200],
  [46,  204, 113],
  [231, 76,  60 ],
  // add more entries as needed …
];
```

---

## Section Type Reference

### `header`

```json
{ "type": "header", "level": 1, "text": "Section Title" }
```

- `level` 1 → full-width coloured banner  
- `level` 2 → bold text with a short underline  
- `level` 3 → smaller bold text  

### `statistics`

```json
{
  "type": "statistics",
  "items": [
    { "value": "85%",  "label": "Satisfaction", "color": [0, 120, 200] },
    { "value": "1.2M", "label": "Users",         "color": [46, 204, 113] }
  ]
}
```

Renders a horizontal row of coloured KPI cards. `color` is optional — the palette is used as a fallback.

### `bar_chart`

```json
{
  "type": "bar_chart",
  "title": "Revenue by Quarter",
  "data": [
    { "label": "Q1", "value": 25 },
    { "label": "Q2", "value": 40 }
  ]
}
```

Vertical bars, proportional to values, with grid lines and value annotations.

### `pie_chart`

```json
{
  "type": "pie_chart",
  "title": "Market Share",
  "data": [
    { "label": "Product A", "value": 45 },
    { "label": "Product B", "value": 55 }
  ]
}
```

Pie wedges approximated as polygons, with percentage labels and a colour-coded legend.

### `timeline`

```json
{
  "type": "timeline",
  "title": "Project Milestones",
  "events": [
    { "date": "Jan 2025", "title": "Launch",  "description": "Initial product launch" },
    { "date": "Mar 2025", "title": "Growth",  "description": "Reached 100K users" }
  ]
}
```

Vertical timeline with a connecting line, node circles, date labels, and event descriptions.

### `callout`

```json
{
  "type": "callout",
  "items": [
    { "icon": "star", "title": "Award Winning", "description": "Best product 2025" }
  ]
}
```

Two-column grid of coloured cards with an icon placeholder circle, bold title, and description.

### `text`

```json
{ "type": "text", "content": "Body paragraph text goes here..." }
```

Full-width body text block.

---

## Troubleshooting

### "No file selected. Aborting."

You dismissed the file-chooser dialog. Re-run the script and select a valid `.json` file.

### "Invalid JSON structure."

The JSON file is malformed or missing the required `sections` array. Validate your JSON with a tool such as [jsonlint.com](https://jsonlint.com) or run:

```bash
node -e "JSON.parse(require('fs').readFileSync('output.json','utf8')); console.log('Valid')"
```

### Fonts not applied / wrong font

InDesign silently skips font assignment if the font family is not installed. Install the font or change `fontHeading` / `fontBody` in the theme to a font available on your system.

### "The DOCX file appears to be empty or could not be read."

- Ensure the file path is correct and the file is not password-protected.
- Try resaving the DOCX from Word with **Save As > Word Document (.docx)**.

### Pie chart shows only the first colour

Polygon creation is unavailable in some sandboxed InDesign environments. The script falls back to a single oval — use a newer version of InDesign (CC 2020+) for full pie chart support.

### Page height is too small

The script automatically extends the page height, but if you see content clipping the page, increase `PAGE_HEIGHT` in `infographic-builder.jsx` and re-run.

---

## File Structure

```
/
├── README.md
├── scripts/
│   ├── infographic-builder.jsx       # Main InDesign ExtendScript
│   ├── docx-to-json-converter.js     # Node.js DOCX → JSON converter
│   └── package.json                  # Node.js dependencies (mammoth)
├── sample-data/
│   └── sample-data.json              # Fully worked example JSON
└── Infographics_Full_Training Data.pdf  # Reference infographic examples
```
