// InDesign_Infographic_FromText.jsx
// Creates polished infographic layouts from a plain-text or Markdown file.
// This is an alternative/fallback script for users who pre-convert their
// DOCX to .txt or .md before running the script.
//
// Supported text markers:
//   # Title           → section banner (H1)
//   ## Subtitle       → section banner (H2, slightly smaller)
//   STAT: 85% label   → stat callout box
//   - bullet item     → bulleted list entry
//   * bullet item     → bulleted list entry (alternate syntax)
//   Plain lines       → body paragraph text
//
// Compatible with Adobe InDesign CC 2020+

#target indesign

// ---------------------------------------------------------------------------
// Configuration – edit these values to customise the output
// ---------------------------------------------------------------------------
var CONFIG = {
    pageWidth:  "210mm",   // A4 width  (change to "8.5in" for US Letter)
    pageHeight: "297mm",   // A4 height (change to "11in"  for US Letter)
    marginTop:    "15mm",
    marginBottom: "15mm",
    marginLeft:   "15mm",
    marginRight:  "15mm",

    // Primary colour palette (CMYK)
    colors: {
        blue:    [85, 45, 0, 0],
        green:   [60, 0, 75, 0],
        orange:  [0, 55, 95, 0],
        darkGray:[0, 0, 0, 75],
        white:   [0, 0, 0, 0]
    },

    bannerColors: ["blue", "green", "orange"],

    fontTitle: "Arial-BoldMT",
    fontBody:  "ArialMT",
    fontStat:  "Arial-BoldMT",

    sizeBannerTitle: 22,
    sizeBannerH2:    16,
    sizeStatNumber:  48,
    sizeStatLabel:   12,
    sizeBodyText:    10,
    sizeBulletText:  10,

    bannerHeight:    18,
    bannerH2Height:  14,
    statBoxWidth:    55,
    statBoxHeight:   45,
    iconCircleDiam:  20,
    bodyFrameHeight: 35,
    dividerHeight:   1,
    elementGap:      5,
    columnGap:       8
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
main();

function main() {
    try {
        // ------------------------------------------------------------------
        // 1. Ensure an InDesign document is available
        // ------------------------------------------------------------------
        var doc;
        if (app.documents.length === 0) {
            doc = createNewDocument();
        } else {
            doc = app.activeDocument;
        }

        // ------------------------------------------------------------------
        // 2. Ask the user to select a .txt or .md file
        // ------------------------------------------------------------------
        var textFile = File.openDialog(
            "Select a plain-text or Markdown file",
            "Text Files:*.txt;*.md;*.markdown,All Files:*.*"
        );
        if (!textFile) {
            alert("No file selected. Script cancelled.");
            return;
        }
        if (!textFile.exists) {
            alert("The selected file does not exist:\n" + textFile.fsName);
            return;
        }

        // ------------------------------------------------------------------
        // 3. Read the file
        // ------------------------------------------------------------------
        textFile.encoding = "UTF-8";
        if (!textFile.open("r")) {
            alert("Could not open the file for reading:\n" + textFile.fsName);
            return;
        }
        var rawText = textFile.read();
        textFile.close();

        if (!rawText || trim(rawText).length === 0) {
            alert("The selected file appears to be empty.");
            return;
        }

        // ------------------------------------------------------------------
        // 4. Parse content into structured sections
        // ------------------------------------------------------------------
        var sections = parseTextIntoSections(rawText);
        if (!sections || sections.length === 0) {
            alert("No content sections could be detected.\n" +
                  "Make sure the file uses the expected markers:\n" +
                  "  # Heading\n  ## Sub-heading\n  STAT: 85% label\n  - bullet");
            return;
        }

        // ------------------------------------------------------------------
        // 5. Build colour swatches and paragraph styles
        // ------------------------------------------------------------------
        ensureColorSwatches(doc);
        ensureParagraphStyles(doc);

        // ------------------------------------------------------------------
        // 6. Generate the infographic layout
        // ------------------------------------------------------------------
        alert("Generating infographic layout for " + sections.length + " section(s)…");
        generateInfographic(doc, sections);

        alert("Infographic generated successfully!\n" + sections.length + " section(s) laid out.");

    } catch (e) {
        alert("An unexpected error occurred:\n" + e.message + "\n\nLine: " + e.line);
    }
}

// ---------------------------------------------------------------------------
// Document creation
// ---------------------------------------------------------------------------
function createNewDocument() {
    var doc = app.documents.add(true);

    app.scriptPreferences.measurementUnit = MeasurementUnits.MILLIMETERS;

    doc.documentPreferences.pageWidth  = CONFIG.pageWidth;
    doc.documentPreferences.pageHeight = CONFIG.pageHeight;
    doc.documentPreferences.pagesPerDocument = 1;

    var margins = doc.pages.item(0).marginPreferences;
    margins.top    = CONFIG.marginTop;
    margins.bottom = CONFIG.marginBottom;
    margins.left   = CONFIG.marginLeft;
    margins.right  = CONFIG.marginRight;

    return doc;
}

// ---------------------------------------------------------------------------
// Text parsing
// ---------------------------------------------------------------------------
function parseTextIntoSections(rawText) {
    var lines    = rawText.split(/\r?\n/);
    var sections = [];
    var currentSection = null;

    for (var i = 0; i < lines.length; i++) {
        var line = trim(lines[i]);
        if (line === "") continue;

        // H1 heading
        if (/^#\s+/.test(line)) {
            if (currentSection) sections.push(currentSection);
            currentSection = {
                title:    line.replace(/^#+\s*/, ""),
                level:    1,
                stats:    [],
                bullets:  [],
                body:     []
            };
            continue;
        }

        // H2/H3 heading
        if (/^#{2,3}\s+/.test(line)) {
            if (currentSection) sections.push(currentSection);
            currentSection = {
                title:    line.replace(/^#+\s*/, ""),
                level:    2,
                stats:    [],
                bullets:  [],
                body:     []
            };
            continue;
        }

        // STAT marker: "STAT: 85% Adoption rate" or "STAT: $1.2B Revenue"
        if (/^STAT:/i.test(line)) {
            if (!currentSection) {
                currentSection = { title: "Key Statistics", level: 1, stats: [], bullets: [], body: [] };
            }
            var statContent = trim(line.replace(/^STAT:/i, ""));
            currentSection.stats.push(parseStat(statContent));
            continue;
        }

        // Auto-detect stats even without explicit STAT: prefix
        if (isStatLine(line)) {
            if (!currentSection) {
                currentSection = { title: "Key Statistics", level: 1, stats: [], bullets: [], body: [] };
            }
            currentSection.stats.push(parseStat(line));
            continue;
        }

        // Bullet
        if (/^[\-\*\u2022]\s/.test(line)) {
            if (!currentSection) {
                currentSection = { title: "", level: 1, stats: [], bullets: [], body: [] };
            }
            currentSection.bullets.push(line.replace(/^[\-\*\u2022]\s*/, ""));
            continue;
        }

        // Body text
        if (!currentSection) {
            currentSection = { title: "", level: 1, stats: [], bullets: [], body: [] };
        }
        currentSection.body.push(line);
    }

    if (currentSection) sections.push(currentSection);

    // Remove empty phantom sections
    var filtered = [];
    for (var s = 0; s < sections.length; s++) {
        var sec = sections[s];
        if (sec.title || sec.stats.length || sec.bullets.length || sec.body.length) {
            filtered.push(sec);
        }
    }

    return filtered;
}

function isStatLine(line) {
    return (/\d+\.?\d*\s*%/.test(line) ||
            /\$\s*[\d,]+/.test(line) ||
            /\b\d[\d,]*\s*(million|billion|thousand|M\b|B\b|K\b)/i.test(line));
}

function parseStat(line) {
    var value = "";
    var label = line;
    var m = line.match(/^([\$]?\d[\d,\.]*\s*(%|M\b|B\b|K\b|million|billion|thousand)?)/i);
    if (m) {
        value = trim(m[1]);
        label = trim(line.slice(m[1].length));
    }
    return { value: value || line.slice(0, 12), label: label || "" };
}

// ---------------------------------------------------------------------------
// Colour swatches
// ---------------------------------------------------------------------------
function ensureColorSwatches(doc) {
    for (var name in CONFIG.colors) {
        if (!CONFIG.colors.hasOwnProperty(name)) continue;
        getOrCreateSwatch(doc, name, CONFIG.colors[name]);
    }
}

function getOrCreateSwatch(doc, name, cmyk) {
    try {
        var swatch = doc.colors.itemByName(name);
        if (swatch.isValid) return swatch;
    } catch (e) {}

    var color = doc.colors.add();
    color.name = name;
    color.model = ColorModel.PROCESS;
    color.space = ColorSpace.CMYK;
    color.colorValue = cmyk;
    return color;
}

// ---------------------------------------------------------------------------
// Paragraph styles
// ---------------------------------------------------------------------------
function ensureParagraphStyles(doc) {
    ensureStyle(doc, "IG_BannerTitle",  CONFIG.fontTitle, CONFIG.sizeBannerTitle, "white");
    ensureStyle(doc, "IG_BannerH2",     CONFIG.fontTitle, CONFIG.sizeBannerH2,    "white");
    ensureStyle(doc, "IG_StatNumber",   CONFIG.fontStat,  CONFIG.sizeStatNumber,  "blue");
    ensureStyle(doc, "IG_StatLabel",    CONFIG.fontBody,  CONFIG.sizeStatLabel,   "darkGray");
    ensureStyle(doc, "IG_BodyText",     CONFIG.fontBody,  CONFIG.sizeBodyText,    "darkGray");
    ensureStyle(doc, "IG_BulletText",   CONFIG.fontBody,  CONFIG.sizeBulletText,  "darkGray");
}

function ensureStyle(doc, styleName, fontName, size, colorName) {
    var style;
    try {
        style = doc.paragraphStyles.itemByName(styleName);
        if (style.isValid) return style;
    } catch (e) {}

    style = doc.paragraphStyles.add({ name: styleName });
    try { style.pointSize = size; } catch (e) {}
    try {
        style.fillColor = doc.colors.itemByName(colorName);
    } catch (e) {}
    try {
        var ff = app.fonts.itemByName(fontName);
        if (ff.isValid) style.appliedFont = ff;
    } catch (e) {}
    return style;
}

// ---------------------------------------------------------------------------
// Infographic layout engine
// ---------------------------------------------------------------------------
function generateInfographic(doc, sections) {
    app.scriptPreferences.measurementUnit = MeasurementUnits.MILLIMETERS;

    var gap   = CONFIG.elementGap;
    var pageW = toMM(doc.documentPreferences.pageWidth);
    var pageH = toMM(doc.documentPreferences.pageHeight);
    var left  = toMM(CONFIG.marginLeft);
    var top   = toMM(CONFIG.marginTop);
    var right = pageW - toMM(CONFIG.marginRight);
    var bottom= pageH - toMM(CONFIG.marginBottom);
    var usableW = right - left;

    var currentPage = doc.pages.item(0);
    var yPos = top;

    for (var s = 0; s < sections.length; s++) {
        var section  = sections[s];
        var colorKey = CONFIG.bannerColors[s % CONFIG.bannerColors.length];
        var isH2     = (section.level === 2);
        var bHeight  = isH2 ? CONFIG.bannerH2Height : CONFIG.bannerHeight;
        var bStyle   = isH2 ? "IG_BannerH2" : "IG_BannerTitle";

        // Page break check
        if (yPos + bHeight > bottom - 10) {
            currentPage = doc.pages.add(LocationOptions.AT_END);
            yPos = top;
        }

        // ---- Banner ----
        if (section.title) {
            addColorFrame(doc, currentPage,
                [yPos, left, yPos + bHeight, right], colorKey);
            addTextToFrame(doc, currentPage, section.title, bStyle,
                [yPos + 2, left + 4, yPos + bHeight - 1, right - 4]);
            yPos += bHeight + gap;
        }

        // ---- Stats ----
        if (section.stats.length > 0) {
            if (yPos + CONFIG.statBoxHeight > bottom) {
                currentPage = doc.pages.add(LocationOptions.AT_END);
                yPos = top;
            }
            var statsPerRow = Math.min(section.stats.length, 3);
            var statW = (usableW - (statsPerRow - 1) * CONFIG.columnGap) / statsPerRow;

            for (var st = 0; st < section.stats.length; st++) {
                var col = st % 3;
                if (col === 0 && st > 0) {
                    yPos += CONFIG.statBoxHeight + gap;
                    if (yPos + CONFIG.statBoxHeight > bottom) {
                        currentPage = doc.pages.add(LocationOptions.AT_END);
                        yPos = top;
                    }
                }
                var sx = left + col * (statW + CONFIG.columnGap);
                var statBg = addColorFrame(doc, currentPage,
                    [yPos, sx, yPos + CONFIG.statBoxHeight, sx + statW], "blue");
                statBg.transparencySettings.blendingSettings.opacity = 15;

                addTextToFrame(doc, currentPage, section.stats[st].value, "IG_StatNumber",
                    [yPos + 4, sx + 2, yPos + CONFIG.statBoxHeight - 12, sx + statW - 2]);
                addTextToFrame(doc, currentPage, section.stats[st].label, "IG_StatLabel",
                    [yPos + CONFIG.statBoxHeight - 12, sx + 2,
                     yPos + CONFIG.statBoxHeight - 2,  sx + statW - 2]);
                addIconPlaceholder(doc, currentPage,
                    yPos + 2, sx + statW - CONFIG.iconCircleDiam - 2,
                    CONFIG.iconCircleDiam);
            }
            yPos += CONFIG.statBoxHeight + gap;
        }

        // ---- Bullets ----
        if (section.bullets.length > 0) {
            var bulletHeight = section.bullets.length * (CONFIG.sizeBulletText + 3) + 6;
            if (yPos + bulletHeight > bottom) {
                currentPage = doc.pages.add(LocationOptions.AT_END);
                yPos = top;
            }
            var bulletText = "";
            for (var b = 0; b < section.bullets.length; b++) {
                bulletText += "\u2022  " + section.bullets[b] + "\n";
            }
            addTextToFrame(doc, currentPage, bulletText, "IG_BulletText",
                [yPos, left, yPos + bulletHeight, right]);
            yPos += bulletHeight + gap;
        }

        // ---- Body ----
        if (section.body.length > 0) {
            var bodyText = section.body.join("\n");
            var estimatedH = Math.max(CONFIG.bodyFrameHeight,
                Math.ceil(bodyText.length / 80) * (CONFIG.sizeBodyText + 3) + 6);
            if (yPos + estimatedH > bottom) {
                currentPage = doc.pages.add(LocationOptions.AT_END);
                yPos = top;
            }
            addTextToFrame(doc, currentPage, bodyText, "IG_BodyText",
                [yPos, left, yPos + estimatedH, right]);
            yPos += estimatedH + gap;
        }

        // ---- Divider ----
        if (s < sections.length - 1) {
            if (yPos + CONFIG.dividerHeight > bottom) {
                currentPage = doc.pages.add(LocationOptions.AT_END);
                yPos = top;
            }
            addDivider(doc, currentPage, yPos, left, right, colorKey);
            yPos += CONFIG.dividerHeight + gap * 2;
        }
    }
}

// ---------------------------------------------------------------------------
// Layout helpers
// ---------------------------------------------------------------------------
function addColorFrame(doc, page, bounds, colorKey) {
    var frame = page.rectangles.add();
    frame.geometricBounds = bounds;
    try {
        frame.fillColor   = doc.colors.itemByName(colorKey);
        frame.strokeWeight = 0;
        frame.strokeColor  = doc.swatches.itemByName("None");
    } catch (e) {}
    return frame;
}

function addTextToFrame(doc, page, textContent, styleName, bounds) {
    var frame = page.textFrames.add();
    frame.geometricBounds = bounds;
    frame.contents = textContent;
    try {
        var style = doc.paragraphStyles.itemByName(styleName);
        if (style.isValid) {
            frame.parentStory.paragraphs.everyItem().appliedParagraphStyle = style;
        }
    } catch (e) {}
    frame.textFramePreferences.insetSpacing = [1, 2, 1, 2];
    frame.strokeWeight = 0;
    try { frame.strokeColor = doc.swatches.itemByName("None"); } catch (e) {}
    return frame;
}

function addIconPlaceholder(doc, page, y, x, diameter) {
    var oval = page.ovals.add();
    oval.geometricBounds = [y, x, y + diameter, x + diameter];
    try {
        oval.fillColor   = doc.colors.itemByName("white");
        oval.strokeColor = doc.colors.itemByName("darkGray");
        oval.strokeWeight = 0.5;
    } catch (e) {}
    return oval;
}

function addDivider(doc, page, y, x1, x2, colorKey) {
    var rect = page.rectangles.add();
    rect.geometricBounds = [y, x1, y + CONFIG.dividerHeight, x2];
    try {
        rect.fillColor   = doc.colors.itemByName(colorKey);
        rect.strokeWeight = 0;
    } catch (e) {}
    return rect;
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
function trim(str) {
    return str.replace(/^\s+|\s+$/g, "");
}

function toMM(value) {
    if (typeof value === "number") return value;
    var s = String(value);
    if (/mm$/.test(s)) return parseFloat(s);
    if (/in$/.test(s)) return parseFloat(s) * 25.4;
    if (/pt$/.test(s)) return parseFloat(s) * 0.352778;
    return parseFloat(s);
}
