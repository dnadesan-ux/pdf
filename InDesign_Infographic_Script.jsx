// InDesign_Infographic_Script.jsx
// Creates polished infographic layouts directly from a .docx file.
// Compatible with Adobe InDesign CC 2020+
//
// Usage:
//   1. Open an InDesign document (or let the script create one).
//   2. Run this script from File > Scripts > Script Panel.
//   3. Select a .docx file in the dialog that appears.
//   4. The script places the DOCX, extracts text, then generates infographic elements.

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

    // Section banner cycling order
    bannerColors: ["blue", "green", "orange"],

    // Fonts – fallback chain used when adding text frames
    fontTitle:  "Arial-BoldMT",
    fontBody:   "ArialMT",
    fontStat:   "Arial-BoldMT",

    // Font sizes (points)
    sizeBannerTitle: 22,
    sizeStatNumber:  48,
    sizeStatLabel:   12,
    sizeBodyText:    10,
    sizeBulletText:  10,

    // Layout metrics (in mm – converted to points at runtime)
    bannerHeight:     18,
    statBoxWidth:     55,
    statBoxHeight:    45,
    iconCircleDiam:   20,
    bodyFrameHeight:  35,
    dividerHeight:    1,
    elementGap:       5,
    columnGap:        8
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
        // 2. Ask the user to select a .docx file
        // ------------------------------------------------------------------
        var docxFile = File.openDialog("Select a DOCX file to import", "DOCX Files:*.docx,All Files:*.*");
        if (!docxFile) {
            alert("No file selected. Script cancelled.");
            return;
        }
        if (!docxFile.exists) {
            alert("The selected file does not exist:\n" + docxFile.fsName);
            return;
        }

        // ------------------------------------------------------------------
        // 3. Place the DOCX onto a temporary off-canvas frame and extract text
        // ------------------------------------------------------------------
        alert("Importing DOCX content…\nThis may take a moment.");

        var rawText = extractTextFromDocx(doc, docxFile);
        if (!rawText || rawText.length === 0) {
            alert("Could not extract any text from the selected file.\nPlease verify the file is a valid .docx document.");
            return;
        }

        // ------------------------------------------------------------------
        // 4. Parse raw text into a structured sections array
        // ------------------------------------------------------------------
        var sections = parseTextIntoSections(rawText);
        if (!sections || sections.length === 0) {
            alert("No content sections could be detected in the document.\nCheck that the file contains readable text.");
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
    var docPreset = app.documentPresets.item("[Default]");
    var doc = app.documents.add(true, docPreset);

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
// Text extraction via InDesign Place (most reliable DOCX method)
// ---------------------------------------------------------------------------
function extractTextFromDocx(doc, docxFile) {
    var tempFrame = null;
    var extractedText = "";

    try {
        // Place off-canvas so it is never visible in the final output
        var placeBounds = [-500, -500, -100, -100]; // [y1, x1, y2, x2] in current units

        var page = doc.pages.item(0);
        tempFrame = page.textFrames.add();
        tempFrame.geometricBounds = placeBounds;

        // Import Word document using InDesign's built-in Word filter
        var importPrefs = app.wordRTFImportPreferences;
        importPrefs.importUnusedStyles   = false;
        importPrefs.preserveGraphics     = false;
        importPrefs.removeFormatting     = false;
        importPrefs.convertPageBreaks    = ConvertPageBreaks.NONE;

        tempFrame.place(docxFile);

        // Walk all story characters to collect text
        var story = tempFrame.parentStory;
        extractedText = collectStoryText(story);

    } catch (e) {
        // If Place fails (e.g., no Word importer), fall back to binary read
        try {
            extractedText = readDocxAsBinaryFallback(docxFile);
        } catch (e2) {
            // Nothing more we can do
        }
    } finally {
        // Remove temporary frame regardless of outcome
        if (tempFrame && tempFrame.isValid) {
            try { tempFrame.remove(); } catch (ignore) {}
        }
    }

    return extractedText;
}

function collectStoryText(story) {
    var lines = [];
    try {
        for (var p = 0; p < story.paragraphs.length; p++) {
            var para = story.paragraphs.item(p);
            var text = para.contents;
            if (typeof text === "string") {
                // Strip non-printing special characters except newline/tab
                text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
                lines.push(text);
            }
        }
    } catch (e) { /* partial collection is fine */ }
    return lines.join("\n");
}

// Minimal fallback: read raw bytes and extract printable ASCII runs
function readDocxAsBinaryFallback(docxFile) {
    var result = "";
    try {
        docxFile.encoding = "binary";
        if (!docxFile.open("r")) return "";
        var content = docxFile.read();
        docxFile.close();

        // Pull printable ASCII sequences of 4+ characters
        var printable = "";
        for (var i = 0; i < content.length; i++) {
            var code = content.charCodeAt(i);
            if (code >= 32 && code <= 126) {
                printable += content.charAt(i);
            } else if (printable.length >= 4) {
                result += printable + "\n";
                printable = "";
            } else {
                printable = "";
            }
        }
        if (printable.length >= 4) result += printable;
    } catch (e) { /* ignore */ }
    return result;
}

// ---------------------------------------------------------------------------
// Text parsing – build sections array
// ---------------------------------------------------------------------------
function parseTextIntoSections(rawText) {
    var lines = rawText.split(/\r?\n/);
    var sections = [];
    var currentSection = null;

    for (var i = 0; i < lines.length; i++) {
        var line = trim(lines[i]);
        if (line === "") continue;

        var lineType = classifyLine(line);

        if (lineType === "heading") {
            // Save previous section
            if (currentSection) sections.push(currentSection);
            currentSection = {
                title:   line,
                stats:   [],
                bullets: [],
                body:    []
            };

        } else if (lineType === "stat") {
            if (!currentSection) {
                currentSection = { title: "Key Statistics", stats: [], bullets: [], body: [] };
            }
            currentSection.stats.push(parseStat(line));

        } else if (lineType === "bullet") {
            if (!currentSection) {
                currentSection = { title: "", stats: [], bullets: [], body: [] };
            }
            currentSection.bullets.push(line.replace(/^[\-\*\u2022]\s*/, ""));

        } else {
            // Plain body text
            if (!currentSection) {
                currentSection = { title: "", stats: [], bullets: [], body: [] };
            }
            currentSection.body.push(line);
        }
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

function classifyLine(line) {
    // Heading: ALL-CAPS, 4–80 chars, no sentence-ending punctuation mid-line
    if (/^[A-Z][A-Z\s\-\:\/]{3,79}$/.test(line) && line.length <= 80) {
        return "heading";
    }
    // Word styles sometimes give us "Heading 1" style markers
    if (/^(#{1,3}\s|Heading\s*[123]:\s)/i.test(line)) {
        return "heading";
    }
    // Stat: contains a number followed by % or $ prefix or "million/billion/thousand"
    if (/\d+\.?\d*\s*%/.test(line) ||
        /\$\s*[\d,]+/.test(line) ||
        /\b\d[\d,]*\s*(million|billion|thousand|M\b|B\b|K\b)/i.test(line) ||
        /\bSTAT:/i.test(line)) {
        return "stat";
    }
    // Bullet
    if (/^[\-\*\u2022]\s/.test(line)) {
        return "bullet";
    }
    return "body";
}

function parseStat(line) {
    var value = "";
    var label = line;

    // Extract leading number/percent/dollar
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
    } catch (e) { /* fall through to create */ }

    var color = doc.colors.add();
    color.name  = name;
    color.model = ColorModel.PROCESS;
    color.space = ColorSpace.CMYK;
    color.colorValue = cmyk;
    return color;
}

// ---------------------------------------------------------------------------
// Paragraph styles
// ---------------------------------------------------------------------------
function ensureParagraphStyles(doc) {
    ensureStyle(doc, "IG_BannerTitle",  CONFIG.fontTitle, CONFIG.sizeBannerTitle, "white",   true);
    ensureStyle(doc, "IG_StatNumber",   CONFIG.fontStat,  CONFIG.sizeStatNumber,  "blue",    false);
    ensureStyle(doc, "IG_StatLabel",    CONFIG.fontBody,  CONFIG.sizeStatLabel,   "darkGray",false);
    ensureStyle(doc, "IG_BodyText",     CONFIG.fontBody,  CONFIG.sizeBodyText,    "darkGray",false);
    ensureStyle(doc, "IG_BulletText",   CONFIG.fontBody,  CONFIG.sizeBulletText,  "darkGray",false);
}

function ensureStyle(doc, styleName, fontName, size, colorName, isBold) {
    var style;
    try {
        style = doc.paragraphStyles.itemByName(styleName);
        if (style.isValid) return style;
    } catch (e) { /* create new */ }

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

    var mm  = 1; // we're working in mm
    var gap = CONFIG.elementGap;

    // Usable page area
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

        // ---- Ensure we have enough room; add page if needed ----
        if (yPos + CONFIG.bannerHeight > bottom - 10) {
            currentPage = doc.pages.add(LocationOptions.AT_END);
            yPos = top;
        }

        // ---- Banner (section title) ----
        if (section.title) {
            var bannerFrame = addColorFrame(doc, currentPage,
                [yPos, left, yPos + CONFIG.bannerHeight, right],
                colorKey);
            addTextToFrame(doc, currentPage, section.title, "IG_BannerTitle",
                [yPos + 2, left + 4, yPos + CONFIG.bannerHeight - 1, right - 4]);
            yPos += CONFIG.bannerHeight + gap;
        }

        // ---- Stat boxes (up to 3 per row) ----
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
                    [yPos, sx, yPos + CONFIG.statBoxHeight, sx + statW],
                    "blue");
                // Lighten by overlaying white with transparency (simulate tint)
                statBg.transparencySettings.blendingSettings.opacity = 15;

                // Number
                addTextToFrame(doc, currentPage, section.stats[st].value, "IG_StatNumber",
                    [yPos + 4, sx + 2, yPos + CONFIG.statBoxHeight - 12, sx + statW - 2]);
                // Label
                addTextToFrame(doc, currentPage, section.stats[st].label, "IG_StatLabel",
                    [yPos + CONFIG.statBoxHeight - 12, sx + 2, yPos + CONFIG.statBoxHeight - 2, sx + statW - 2]);

                // Icon placeholder circle
                addIconPlaceholder(doc, currentPage,
                    yPos + 2, sx + statW - CONFIG.iconCircleDiam - 2,
                    CONFIG.iconCircleDiam);
            }
            yPos += CONFIG.statBoxHeight + gap;
        }

        // ---- Bullet list ----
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

        // ---- Body paragraphs ----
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
    // bounds: [top, left, bottom, right] in mm
    var frame = page.rectangles.add();
    frame.geometricBounds = bounds;
    try {
        frame.fillColor  = doc.colors.itemByName(colorKey);
        frame.strokeColor = doc.colors.itemByName("white");
        frame.strokeWeight = 0;
    } catch (e) {}
    return frame;
}

function addTextToFrame(doc, page, textContent, styleName, bounds) {
    // bounds: [top, left, bottom, right] in mm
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
    var line = page.rectangles.add();
    line.geometricBounds = [y, x1, y + CONFIG.dividerHeight, x2];
    try {
        line.fillColor   = doc.colors.itemByName(colorKey);
        line.strokeWeight = 0;
    } catch (e) {}
    return line;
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
