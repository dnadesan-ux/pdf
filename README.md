# InDesign Infographic Scripts

Two Adobe InDesign ExtendScript (`.jsx`) files that transform raw document content into polished, multi-page infographic layouts — **without requiring any intermediate JSON preprocessing**.

---

## Scripts Overview

| Script | Input | Best For |
|---|---|---|
| `InDesign_Infographic_Script.jsx` | `.docx` file | Direct Word document import |
| `InDesign_Infographic_FromText.jsx` | `.txt` / `.md` file | Pre-converted or manually authored content |

Both scripts produce identical infographic output: coloured section banners, large stat callout boxes, bulleted lists, body text frames, icon placeholders, and page dividers — laid out across as many pages as needed.

---

## Requirements

- **Adobe InDesign CC 2020 or later** (the scripts use `#target indesign`)
- **Windows or macOS** (ExtendScript runs inside InDesign on both platforms)
- For `.docx` import: InDesign's built-in **Microsoft Word importer** (installed by default with InDesign CC)

---

## Installation

1. Download or clone this repository.
2. Copy the `.jsx` file(s) to your InDesign scripts folder:
   - **macOS:** `~/Library/Preferences/Adobe InDesign/[version]/[locale]/Scripts/Scripts Panel/`
   - **Windows:** `%AppData%\Adobe\InDesign\[version]\[locale]\Scripts\Scripts Panel\`
3. In InDesign, open the **Scripts Panel**: `Window > Utilities > Scripts`.
4. The scripts will appear under **User** in the panel.

Alternatively, you can run a script directly via `File > Scripts > Run Script…`.

---

## How to Use

### Script 1 — Direct DOCX Import (`InDesign_Infographic_Script.jsx`)

1. Open Adobe InDesign.  
   *(Optional: have an existing document open; otherwise the script creates a new A4 document.)*
2. In the **Scripts Panel**, double-click **InDesign_Infographic_Script**.
3. A file dialog appears — select your `.docx` file.
4. The script:
   - Places the DOCX into a temporary off-canvas text frame using InDesign's Word importer.
   - Extracts all paragraph text from the placed story.
   - Detects headings, statistics, bullets, and body text automatically.
   - Removes the temporary frame.
   - Generates the full infographic layout on the current (or new) document.
5. Review the result; save as `.indd` or export to PDF/PNG as needed.

### Script 2 — Plain Text / Markdown Import (`InDesign_Infographic_FromText.jsx`)

1. Prepare a `.txt` or `.md` file using the markers described below.
2. Open Adobe InDesign and double-click **InDesign_Infographic_FromText** in the Scripts Panel.
3. Select your `.txt` or `.md` file in the dialog.
4. The script parses the markers and generates the infographic layout.

#### Supported Text Markers

```
# Section Title          → Full-width coloured banner (H1)
## Sub-section Title     → Narrower coloured banner (H2)
STAT: 85% Adoption rate  → Large stat callout box
STAT: $1.2B Revenue      → Large stat callout box (currency)
- Bullet item            → Bulleted list entry
* Bullet item            → Bulleted list entry (alternate)
Plain paragraph text     → Body text frame
```

**Example input file:**

```markdown
# Market Overview

The global market reached record levels in 2024 driven by increased adoption
of digital solutions across all major sectors.

STAT: 85% Adoption rate among Fortune 500 companies
STAT: $1.2B Total market value
STAT: 3.4x Year-over-year growth

## Key Drivers

- Increased remote work adoption
- Cloud infrastructure investment
- Regulatory changes favoring digital compliance

## Challenges

Despite growth, several barriers remain significant:

- Cost of implementation
- Skills shortage in specialist areas

STAT: 42% Of organisations cite budget as primary barrier
```

---

## Infographic Elements Generated

| Element | Description |
|---|---|
| **Section Banner** | Full-width coloured rectangle with white title text |
| **Stat Callout Box** | Coloured box with large number/percent and descriptive label |
| **Icon Placeholder** | Small circle frame where you can later place an icon graphic |
| **Body Text Frame** | Styled paragraph text block |
| **Bullet List Frame** | Bulleted text block with Unicode bullet characters |
| **Section Divider** | Thin coloured horizontal rule between sections |

---

## Supported DOCX Structures

The DOCX script (`InDesign_Infographic_Script.jsx`) automatically detects:

| DOCX Content | Detected As |
|---|---|
| ALL-CAPS short lines | Section heading / banner |
| Lines containing `85%`, `$1.2B`, `3.4 million` etc. | Stat callout |
| Lines starting with `–`, `-`, `•` | Bullet list item |
| Everything else | Body paragraph |
| Lines using Word Heading styles | Section heading / banner |

> **Tip:** For best results, use Word's built-in **Heading 1 / Heading 2** styles for section titles rather than manually bolding text.

---

## Customisation

All visual options are controlled by the `CONFIG` object at the top of each script. Edit these values before running:

### Page Size

```javascript
pageWidth:  "210mm",   // A4  — change to "8.5in" for US Letter
pageHeight: "297mm",   // A4  — change to "11in"  for US Letter
```

### Colour Palette (CMYK)

```javascript
colors: {
    blue:     [85, 45, 0, 0],
    green:    [60, 0, 75, 0],
    orange:   [0, 55, 95, 0],
    darkGray: [0, 0, 0, 75],
    white:    [0, 0, 0, 0]
}
```

Change values to any CMYK combination (each channel 0–100).

### Banner Colour Cycling

```javascript
bannerColors: ["blue", "green", "orange"]
```

Sections cycle through these colours in order. Add, remove, or reorder colour names to match your brand palette.

### Fonts

```javascript
fontTitle: "Arial-BoldMT",
fontBody:  "ArialMT",
fontStat:  "Arial-BoldMT"
```

Replace with any PostScript font name available on your system (e.g., `"Helvetica-Bold"`, `"MyriadPro-Bold"`).

### Font Sizes (points)

```javascript
sizeBannerTitle: 22,
sizeStatNumber:  48,
sizeStatLabel:   12,
sizeBodyText:    10,
sizeBulletText:  10
```

### Layout Spacing (millimetres)

```javascript
bannerHeight:    18,
statBoxHeight:   45,
bodyFrameHeight: 35,
elementGap:      5,
columnGap:       8
```

---

## Troubleshooting

### ❌ "Invalid JSON structure. Expected an object with a 'sections' array."

**This error comes from an older version of the script** that required a pre-formatted JSON file as input. Both scripts in this repository have **removed the JSON dependency entirely** — they work directly from DOCX or plain text. If you are still seeing this error, ensure you are running the new `.jsx` files from this repository, not a cached older version.

### ❌ "No file selected. Script cancelled."

You dismissed the file picker dialog. Run the script again and choose a file.

### ❌ "Could not extract any text from the selected file."

Possible causes:
- The `.docx` file is password-protected or corrupted.
- InDesign's Word importer is not installed (rare — reinstall InDesign and ensure the Microsoft Word Import/Export filter is selected during installation).
- The file extension is `.docx` but the file is not a valid Word document.

**Workaround:** Open the file in Microsoft Word, save as **Plain Text (*.txt)**, then use `InDesign_Infographic_FromText.jsx` instead.

### ❌ "No content sections could be detected."

The plain-text parser could not find any recognisable structure. Check that:
- Headings use `#` or `##` prefixes (for `FromText` script), or are ALL-CAPS (for `Script`).
- Stats use `STAT:` prefix or contain recognisable numeric patterns (`85%`, `$1.2B`).
- Bullets start with `-` or `*` followed by a space.

### ❌ Fonts are not applied / text appears in wrong font

The font PostScript names in `CONFIG` may differ on your system. In InDesign, open the **Glyphs** panel or use `Type > Find Font` to look up the exact PostScript name and update the `fontTitle`/`fontBody`/`fontStat` values in `CONFIG`.

### ❌ Layout runs off the page / elements overlap

Increase `pageHeight` or reduce content per section. You can also decrease `sizeBodyText` and `sizeBulletText` values to fit more on each page.

---

## Output Examples

After running either script, you will see a multi-page InDesign document similar to this structure:

```
┌──────────────────────────────────────┐
│  [BLUE BANNER]  Section Title        │
├──────────────────────────────────────┤
│ [STAT BOX]  [STAT BOX]  [STAT BOX]  │
│  85%           $1.2B        3.4x    │
│  Adoption      Revenue      Growth  │
├──────────────────────────────────────┤
│ • Bullet item one                    │
│ • Bullet item two                    │
├──────────────────────────────────────┤
│ Body paragraph text goes here,       │
│ flowing across multiple lines...     │
├──────────────────────────────────────┤
│  [GREEN BANNER]  Next Section        │
│  ...                                 │
└──────────────────────────────────────┘
```

Export your finished document via `File > Export` as PDF, PNG, or JPEG for use in presentations or print.

---

## License

These scripts are provided as-is for use with Adobe InDesign. See repository root for full licence details.
