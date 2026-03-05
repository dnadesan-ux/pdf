/**
 * infographic-builder.jsx
 * Adobe InDesign ExtendScript — Infographic Builder
 *
 * Reads a structured JSON file (produced by docx-to-json-converter.js or
 * hand-authored) and generates a polished infographic inside a new InDesign
 * document.
 *
 * Compatible with Adobe InDesign CC 2020+ (ExtendScript / ES3)
 *
 * How to run:
 *   File > Scripts > Script Console — or double-click from the Scripts panel
 *
 * @version 1.0.0
 */

// ---------------------------------------------------------------------------
// JSON polyfill — ExtendScript does not include a native JSON object.
// This minimal implementation supports parse() and stringify().
// ---------------------------------------------------------------------------
if (typeof JSON === "undefined") {
  JSON = {};
}

if (typeof JSON.parse !== "function") {
  /**
   * Minimal JSON.parse for ExtendScript.
   * Uses eval() guarded by a safety regex (RFC 4627 §6).
   * @param {string} text
   * @returns {*}
   */
  JSON.parse = function (text) {
    var t = String(text)
      .replace(/[\u0000\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g, function (ch) {
        return "\\u" + ("0000" + ch.charCodeAt(0).toString(16)).slice(-4);
      });
    if (/^[\],:{}\s]*$/.test(
        t.replace(/\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g, "@")
          .replace(/"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?/g, "]")
          .replace(/(?:^|:|,)(?:\s*\[)+/g, ""))) {
      return eval("(" + t + ")");
    }
    throw new SyntaxError("JSON.parse: invalid JSON");
  };
}

if (typeof JSON.stringify !== "function") {
  /**
   * Minimal JSON.stringify for ExtendScript.
   * @param {*} value
   * @returns {string}
   */
  JSON.stringify = function (value) {
    var type = typeof value;
    if (type === "undefined") return undefined;
    if (value === null) return "null";
    if (type === "boolean") return String(value);
    if (type === "number") return isFinite(value) ? String(value) : "null";
    if (type === "string") {
      return '"' + value.replace(/[\\\"\x00-\x1f\x7f-\x9f]/g, function (ch) {
        var map = { '"': '\\"', "\\": "\\\\", "\b": "\\b", "\f": "\\f", "\n": "\\n", "\r": "\\r", "\t": "\\t" };
        return map[ch] || "\\u" + ("0000" + ch.charCodeAt(0).toString(16)).slice(-4);
      }) + '"';
    }
    if (type === "object") {
      if (value instanceof Array) {
        var arr = [];
        for (var i = 0; i < value.length; i++) arr.push(JSON.stringify(value[i]) || "null");
        return "[" + arr.join(",") + "]";
      }
      var pairs = [];
      for (var k in value) {
        if (value.hasOwnProperty(k)) {
          var v = JSON.stringify(value[k]);
          if (v !== undefined) pairs.push(JSON.stringify(k) + ":" + v);
        }
      }
      return "{" + pairs.join(",") + "}";
    }
    return undefined;
  };
}

// ---------------------------------------------------------------------------
// Math helpers
// ---------------------------------------------------------------------------

/** Convert degrees to radians. */
function toRad(deg) { return deg * Math.PI / 180; }

/**
 * Clamp a value between min and max.
 * @param {number} v
 * @param {number} lo
 * @param {number} hi
 * @returns {number}
 */
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// ---------------------------------------------------------------------------
// Layout constants (all measurements in points)
// ---------------------------------------------------------------------------
var PAGE_WIDTH       = 595;   // A4 width
var PAGE_HEIGHT      = 2400;  // Tall infographic
var MARGIN_H         = 40;    // Left / right margin
var MARGIN_TOP       = 40;    // Top margin
var CONTENT_WIDTH    = PAGE_WIDTH - 2 * MARGIN_H;
var SECTION_GAP      = 24;    // Vertical gap between sections
var INNER_PAD        = 12;    // Padding inside boxes

// Colour palette for chart elements (R, G, B in 0-255 range)
var PALETTE = [
  [0,   120, 200],
  [46,  204, 113],
  [231, 76,  60 ],
  [241, 196, 15 ],
  [155, 89,  182],
  [52,  152, 219],
  [26,  188, 156],
  [230, 126, 34 ],
];

// ---------------------------------------------------------------------------
// Global state
// ---------------------------------------------------------------------------
var doc;          // InDesign document
var mainPage;     // First page reference
var currentY;     // Current vertical drawing position (points from top)
var swatches = {}; // Named colour swatches created from theme

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Main function — validates InDesign state, shows file picker,
 * parses JSON, then builds the infographic.
 */
function main() {
  // Ensure InDesign is available
  if (typeof app === "undefined") {
    alert("This script must be run from inside Adobe InDesign.");
    return;
  }

  // Prompt for the JSON data file
  var jsonFile = File.openDialog("Select the infographic JSON data file", "JSON files:*.json,All files:*.*");
  if (!jsonFile) {
    alert("No file selected. Aborting.");
    return;
  }

  // Read & parse JSON
  var data;
  try {
    jsonFile.open("r");
    var raw = jsonFile.read();
    jsonFile.close();
    data = JSON.parse(raw);
  } catch (e) {
    alert("Failed to read or parse the JSON file:\n" + e.message);
    return;
  }

  // Validate top-level structure
  if (!data || typeof data !== "object" || !(data.sections instanceof Array)) {
    alert("Invalid JSON structure. Expected an object with a 'sections' array.");
    return;
  }

  // Merge theme defaults
  var theme = mergeTheme(data.theme);

  try {
    buildInfographic(data, theme);
    alert("Infographic generated successfully!");
  } catch (e) {
    alert("An error occurred while building the infographic:\n" + e.message);
  }
}

// ---------------------------------------------------------------------------
// Theme helpers
// ---------------------------------------------------------------------------

/**
 * Merge user theme with defaults, returning a complete theme object.
 * @param {object|undefined} t
 * @returns {object}
 */
function mergeTheme(t) {
  var d = {
    primaryColor:    [0, 120, 200],
    secondaryColor:  [46, 204, 113],
    accentColor:     [231, 76, 60],
    backgroundColor: [255, 255, 255],
    darkColor:       [44, 62, 80],
    fontHeading:     "Montserrat",
    fontBody:        "Open Sans",
  };
  if (!t) return d;
  return {
    primaryColor:    validColor(t.primaryColor)    || d.primaryColor,
    secondaryColor:  validColor(t.secondaryColor)  || d.secondaryColor,
    accentColor:     validColor(t.accentColor)     || d.accentColor,
    backgroundColor: validColor(t.backgroundColor) || d.backgroundColor,
    darkColor:       validColor(t.darkColor)       || d.darkColor,
    fontHeading:     t.fontHeading  || d.fontHeading,
    fontBody:        t.fontBody     || d.fontBody,
  };
}

/**
 * Return the colour array if it is a valid [R, G, B] triple, else null.
 * @param {*} c
 * @returns {number[]|null}
 */
function validColor(c) {
  return (c instanceof Array && c.length === 3) ? c : null;
}

// ---------------------------------------------------------------------------
// Document creation
// ---------------------------------------------------------------------------

/**
 * Create and return a new InDesign document configured for infographics.
 * @param {object} theme
 * @returns {Document}
 */
function createDocument(theme) {
  var d = app.documents.add();

  // Document preferences
  d.documentPreferences.pageWidth  = PAGE_WIDTH  + "pt";
  d.documentPreferences.pageHeight = PAGE_HEIGHT + "pt";
  d.documentPreferences.facingPages = false;
  d.documentPreferences.pagesPerDocument = 1;

  // Margins
  d.marginPreferences.top    = MARGIN_TOP + "pt";
  d.marginPreferences.bottom = MARGIN_TOP + "pt";
  d.marginPreferences.left   = MARGIN_H   + "pt";
  d.marginPreferences.right  = MARGIN_H   + "pt";

  return d;
}

// ---------------------------------------------------------------------------
// Colour swatch helpers
// ---------------------------------------------------------------------------

/**
 * Find or create an RGB colour swatch in the document.
 * @param {string}   name   Swatch name
 * @param {number[]} rgb    [R, G, B] in 0-255
 * @returns {Color}
 */
function getOrCreateColor(name, rgb) {
  if (swatches[name]) return swatches[name];

  // Check if swatch already exists
  try {
    var existing = doc.colors.itemByName(name);
    if (existing.isValid) {
      swatches[name] = existing;
      return existing;
    }
  } catch (e) { /* not found */ }

  var c = doc.colors.add({
    name:       name,
    model:      ColorModel.PROCESS,
    space:      ColorSpace.RGB,
    colorValue: [rgb[0], rgb[1], rgb[2]],
  });
  swatches[name] = c;
  return c;
}

/**
 * Create all theme swatches and palette swatches.
 * @param {object} theme
 */
function createSwatches(theme) {
  getOrCreateColor("theme-primary",    theme.primaryColor);
  getOrCreateColor("theme-secondary",  theme.secondaryColor);
  getOrCreateColor("theme-accent",     theme.accentColor);
  getOrCreateColor("theme-background", theme.backgroundColor);
  getOrCreateColor("theme-dark",       theme.darkColor);
  getOrCreateColor("White",            [255, 255, 255]);
  getOrCreateColor("Black",            [0,   0,   0  ]);

  for (var i = 0; i < PALETTE.length; i++) {
    getOrCreateColor("palette-" + i, PALETTE[i]);
  }
}

// ---------------------------------------------------------------------------
// Paragraph style helpers
// ---------------------------------------------------------------------------

/**
 * Find or create a paragraph style.
 * @param {string} name
 * @param {object} props  Style properties object (subset of ParagraphStyle)
 * @returns {ParagraphStyle}
 */
function getOrCreateParaStyle(name, props) {
  var style;
  try {
    style = doc.paragraphStyles.itemByName(name);
    if (style.isValid) return style;
  } catch (e) { /* not found */ }

  style = doc.paragraphStyles.add({ name: name });
  try {
    if (props.pointSize)        style.pointSize        = props.pointSize;
    if (props.leading)          style.leading          = props.leading;
    if (props.fontStyle)        style.fontStyle        = props.fontStyle;
    if (props.appliedFont)      style.appliedFont      = props.appliedFont;
    if (props.fillColor)        style.fillColor        = props.fillColor;
    if (props.justification)    style.justification    = props.justification;
    if (props.spaceBefore)      style.spaceBefore      = props.spaceBefore;
    if (props.spaceAfter)       style.spaceAfter       = props.spaceAfter;
    if (props.tracking)         style.tracking         = props.tracking;
    if (props.capitalization)   style.capitalization   = props.capitalization;
  } catch (e) { /* style property not supported in this InDesign version */ }
  return style;
}

/**
 * Create all paragraph styles used in the infographic.
 * @param {object} theme
 */
function createStyles(theme) {
  var dark  = getOrCreateColor("theme-dark",    theme.darkColor);
  var white = getOrCreateColor("White",         [255, 255, 255]);
  var prime = getOrCreateColor("theme-primary", theme.primaryColor);

  // Attempt to apply heading font; fall back gracefully if not installed
  var hFont = theme.fontHeading;
  var bFont = theme.fontBody;

  getOrCreateParaStyle("Infographic-Title", {
    pointSize: 36, leading: 40, fontStyle: "Bold",
    appliedFont: hFont, fillColor: dark,
    justification: Justification.CENTER_ALIGN,
    spaceBefore: 0, spaceAfter: 8,
  });
  getOrCreateParaStyle("Infographic-Subtitle", {
    pointSize: 16, leading: 22, fontStyle: "Regular",
    appliedFont: bFont, fillColor: dark,
    justification: Justification.CENTER_ALIGN,
    spaceAfter: 12,
  });
  getOrCreateParaStyle("Infographic-H1", {
    pointSize: 28, leading: 34, fontStyle: "Bold",
    appliedFont: hFont, fillColor: dark,
    spaceBefore: 16, spaceAfter: 8,
  });
  getOrCreateParaStyle("Infographic-H2", {
    pointSize: 22, leading: 28, fontStyle: "Bold",
    appliedFont: hFont, fillColor: dark,
    spaceBefore: 14, spaceAfter: 6,
  });
  getOrCreateParaStyle("Infographic-H3", {
    pointSize: 16, leading: 22, fontStyle: "Bold",
    appliedFont: hFont, fillColor: dark,
    spaceBefore: 10, spaceAfter: 4,
  });
  getOrCreateParaStyle("Infographic-Body", {
    pointSize: 10, leading: 16, fontStyle: "Regular",
    appliedFont: bFont, fillColor: dark,
    spaceAfter: 6,
  });
  getOrCreateParaStyle("Infographic-StatValue", {
    pointSize: 32, leading: 36, fontStyle: "Bold",
    appliedFont: hFont, fillColor: white,
    justification: Justification.CENTER_ALIGN,
  });
  getOrCreateParaStyle("Infographic-StatLabel", {
    pointSize: 10, leading: 14, fontStyle: "Regular",
    appliedFont: bFont, fillColor: white,
    justification: Justification.CENTER_ALIGN,
  });
  getOrCreateParaStyle("Infographic-ChartLabel", {
    pointSize: 9, leading: 12, fontStyle: "Regular",
    appliedFont: bFont, fillColor: dark,
  });
  getOrCreateParaStyle("Infographic-TimelineDate", {
    pointSize: 10, leading: 14, fontStyle: "Bold",
    appliedFont: hFont, fillColor: prime,
  });
  getOrCreateParaStyle("Infographic-TimelineTitle", {
    pointSize: 12, leading: 16, fontStyle: "Bold",
    appliedFont: hFont, fillColor: dark,
  });
  getOrCreateParaStyle("Infographic-TimelineDesc", {
    pointSize: 9, leading: 13, fontStyle: "Regular",
    appliedFont: bFont, fillColor: dark,
  });
  getOrCreateParaStyle("Infographic-CalloutTitle", {
    pointSize: 13, leading: 17, fontStyle: "Bold",
    appliedFont: hFont, fillColor: dark,
    spaceBefore: 4,
  });
  getOrCreateParaStyle("Infographic-CalloutDesc", {
    pointSize: 9, leading: 13, fontStyle: "Regular",
    appliedFont: bFont, fillColor: dark,
  });
}

// ---------------------------------------------------------------------------
// Low-level drawing helpers
// ---------------------------------------------------------------------------

/**
 * Create a filled rectangle on the given page.
 * @param {Page}     page
 * @param {number}   x       Left edge (points from left)
 * @param {number}   y       Top edge  (points from top)
 * @param {number}   w       Width in points
 * @param {number}   h       Height in points
 * @param {Color}    fill    InDesign Color object
 * @param {number}   [cornerRadius=0]
 * @returns {Rectangle}
 */
function drawRect(page, x, y, w, h, fill, cornerRadius) {
  var r = page.rectangles.add({
    geometricBounds: [y, x, y + h, x + w],
    fillColor: fill,
    strokeColor: doc.swatches.itemByName("None"),
  });
  if (cornerRadius && cornerRadius > 0) {
    try {
      r.topLeftCornerOption   = CornerOptions.ROUNDED_CORNER;
      r.topRightCornerOption  = CornerOptions.ROUNDED_CORNER;
      r.bottomLeftCornerOption  = CornerOptions.ROUNDED_CORNER;
      r.bottomRightCornerOption = CornerOptions.ROUNDED_CORNER;
      r.topLeftCornerRadius     = cornerRadius;
      r.topRightCornerRadius    = cornerRadius;
      r.bottomLeftCornerRadius  = cornerRadius;
      r.bottomRightCornerRadius = cornerRadius;
    } catch (e) { /* corner radius not supported */ }
  }
  return r;
}

/**
 * Create a text frame on the given page and apply a paragraph style.
 * @param {Page}     page
 * @param {number}   x
 * @param {number}   y
 * @param {number}   w
 * @param {number}   h
 * @param {string}   text
 * @param {string}   styleName   Name of paragraph style to apply
 * @returns {TextFrame}
 */
function drawText(page, x, y, w, h, text, styleName) {
  var tf = page.textFrames.add({
    geometricBounds: [y, x, y + h, x + w],
  });
  tf.contents = String(text);
  try {
    var style = doc.paragraphStyles.itemByName(styleName);
    if (style && style.isValid) {
      tf.paragraphs.everyItem().appliedParagraphStyle = style;
    }
  } catch (e) { /* style not found */ }
  tf.strokeColor = doc.swatches.itemByName("None");
  tf.fillColor   = doc.swatches.itemByName("None");
  return tf;
}

/**
 * Draw a simple horizontal rule line.
 * @param {Page}   page
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {Color}  color
 * @param {number} [weight=2]
 */
function drawLine(page, x, y, w, color, weight) {
  var ln = page.graphicLines.add({
    geometricBounds: [y, x, y, x + w],
    strokeColor: color,
    strokeWeight: weight || 2,
  });
  return ln;
}

/**
 * Draw an oval (ellipse) on the page.
 * @param {Page}   page
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {Color}  fill
 * @returns {Oval}
 */
function drawOval(page, x, y, w, h, fill) {
  var ov = page.ovals.add({
    geometricBounds: [y, x, y + h, x + w],
    fillColor: fill,
    strokeColor: doc.swatches.itemByName("None"),
  });
  return ov;
}

/**
 * Extend the page height if currentY would overflow.
 * @param {number} needed   Extra height required
 */
function ensurePageHeight(needed) {
  var minH = currentY + needed + MARGIN_TOP;
  try {
    var curH = parseFloat(doc.documentPreferences.pageHeight);
    if (minH > curH) {
      doc.documentPreferences.pageHeight = minH + "pt";
    }
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Section renderers
// ---------------------------------------------------------------------------

/**
 * Render a header section.
 * @param {object} section  { type:"header", level:1|2|3, text:"..." }
 * @param {object} theme
 */
function renderHeader(section, theme) {
  var level = section.level || 1;
  var text  = String(section.text || "");
  var heights = { 1: 52, 2: 40, 3: 30 };
  var h = heights[level] || 40;

  ensurePageHeight(h + SECTION_GAP + 4);

  // Background bar for H1
  if (level === 1) {
    var bg = getOrCreateColor("theme-primary", theme.primaryColor);
    drawRect(mainPage, MARGIN_H, currentY, CONTENT_WIDTH, h, bg, 4);
    var white = getOrCreateColor("White", [255, 255, 255]);
    var styleMap = { 1: "Infographic-Title", 2: "Infographic-H2", 3: "Infographic-H3" };
    var tf = drawText(mainPage, MARGIN_H + INNER_PAD, currentY + 8, CONTENT_WIDTH - 2 * INNER_PAD, h - 12, text, styleMap[level]);
    try { tf.paragraphs.everyItem().fillColor = white; } catch (e) {}
  } else {
    var styleMap2 = { 2: "Infographic-H2", 3: "Infographic-H3" };
    drawText(mainPage, MARGIN_H, currentY, CONTENT_WIDTH, h, text, styleMap2[level] || "Infographic-H2");
    // Decorative underline
    var lineColor = getOrCreateColor("theme-secondary", theme.secondaryColor);
    drawLine(mainPage, MARGIN_H, currentY + h - 2, CONTENT_WIDTH * 0.4, lineColor, 3);
  }

  currentY += h + SECTION_GAP;
}

/**
 * Render a statistics / KPI block.
 * @param {object} section  { type:"statistics", items:[{value, label, color}] }
 * @param {object} theme
 */
function renderStatistics(section, theme) {
  var items = section.items || [];
  if (!items.length) return;

  var count   = items.length;
  var boxW    = Math.floor((CONTENT_WIDTH - (count - 1) * INNER_PAD) / count);
  var boxH    = 90;

  ensurePageHeight(boxH + SECTION_GAP);

  for (var i = 0; i < items.length; i++) {
    var item  = items[i];
    var x     = MARGIN_H + i * (boxW + INNER_PAD);
    var rgb   = validColor(item.color) ? item.color : PALETTE[i % PALETTE.length];
    var fill  = getOrCreateColor("stat-" + i, rgb);

    drawRect(mainPage, x, currentY, boxW, boxH, fill, 8);

    // Value text
    drawText(mainPage, x + 4, currentY + 10, boxW - 8, 44, String(item.value || ""), "Infographic-StatValue");
    // Label text
    drawText(mainPage, x + 4, currentY + 54, boxW - 8, 28, String(item.label || ""), "Infographic-StatLabel");
  }

  currentY += boxH + SECTION_GAP;
}

/**
 * Render a vertical bar chart.
 * @param {object} section  { type:"bar_chart", title, data:[{label,value}] }
 * @param {object} theme
 */
function renderBarChart(section, theme) {
  var data   = section.data  || [];
  var title  = section.title || "";
  if (!data.length) return;

  var chartH      = 180;
  var titleH      = 24;
  var axisH       = 16;  // space for labels below bars
  var barAreaH    = chartH - titleH - axisH;
  var totalH      = chartH + SECTION_GAP;

  ensurePageHeight(totalH);

  // Find maximum value
  var maxVal = 0;
  for (var i = 0; i < data.length; i++) {
    if (data[i].value > maxVal) maxVal = data[i].value;
  }
  if (maxVal === 0) maxVal = 1;

  // Background
  var bgColor = getOrCreateColor("theme-background", theme.backgroundColor);
  var borderColor = getOrCreateColor("theme-dark", theme.darkColor);
  drawRect(mainPage, MARGIN_H, currentY, CONTENT_WIDTH, chartH, bgColor, 4);

  // Chart title
  drawText(mainPage, MARGIN_H + INNER_PAD, currentY + 6, CONTENT_WIDTH - 2 * INNER_PAD, titleH, title, "Infographic-H3");

  var barAreaY  = currentY + titleH + 8;
  var barCount  = data.length;
  var barW      = Math.floor((CONTENT_WIDTH - 2 * INNER_PAD - (barCount - 1) * 8) / barCount);

  // Grid lines (3 levels: 25%, 50%, 75%, 100%)
  var gridLevels = [0.25, 0.5, 0.75, 1.0];
  var gridColor  = getOrCreateColor("theme-dark", theme.darkColor);
  for (var g = 0; g < gridLevels.length; g++) {
    var gy = barAreaY + barAreaH - Math.floor(barAreaH * gridLevels[g]);
    try {
      var gline = mainPage.graphicLines.add({
        geometricBounds: [gy, MARGIN_H + INNER_PAD, gy, MARGIN_H + CONTENT_WIDTH - INNER_PAD],
        strokeColor: gridColor,
        strokeWeight: 0.5,
      });
      gline.strokeType = doc.strokeStyles.itemByName("Thin - Thin");
    } catch (e) { /* stroke style not available */ }
  }

  for (var i = 0; i < data.length; i++) {
    var item   = data[i];
    var ratio  = clamp(item.value / maxVal, 0, 1);
    var bH     = Math.max(2, Math.floor(barAreaH * ratio));
    var bx     = MARGIN_H + INNER_PAD + i * (barW + 8);
    var by     = barAreaY + barAreaH - bH;
    var rgb    = PALETTE[i % PALETTE.length];
    var fill   = getOrCreateColor("palette-" + (i % PALETTE.length), rgb);

    drawRect(mainPage, bx, by, barW, bH, fill, 2);

    // Value label above bar
    drawText(mainPage, bx, by - 14, barW, 14, String(item.value), "Infographic-ChartLabel");

    // Category label below bar
    drawText(mainPage, bx, barAreaY + barAreaH + 2, barW, axisH, String(item.label || ""), "Infographic-ChartLabel");
  }

  currentY += chartH + SECTION_GAP;
}

/**
 * Render a pie chart using polygon approximations of arc segments.
 * @param {object} section  { type:"pie_chart", title, data:[{label,value}] }
 * @param {object} theme
 */
function renderPieChart(section, theme) {
  var data  = section.data  || [];
  var title = section.title || "";
  if (!data.length) return;

  var diameter   = 180;
  var radius     = diameter / 2;
  var cx         = MARGIN_H + radius + 10;  // centre X of pie
  var legendX    = cx + radius + 24;
  var legendW    = CONTENT_WIDTH - (legendX - MARGIN_H);
  var titleH     = 24;
  var totalH     = Math.max(diameter + titleH + 20, data.length * 22 + titleH + 20);

  ensurePageHeight(totalH + SECTION_GAP);

  // Chart title
  drawText(mainPage, MARGIN_H, currentY, CONTENT_WIDTH, titleH, title, "Infographic-H3");
  var pieTop = currentY + titleH + 10;

  // Compute total for percentages
  var total = 0;
  for (var i = 0; i < data.length; i++) total += data[i].value || 0;
  if (total === 0) total = 1;

  // Draw pie slices as polygons approximating arcs
  var startAngle = -90; // Start from top
  var STEPS      = 36;  // Line segments per full circle

  for (var i = 0; i < data.length; i++) {
    var slice      = data[i];
    var angle      = (slice.value / total) * 360;
    var endAngle   = startAngle + angle;
    var rgb        = PALETTE[i % PALETTE.length];
    var fill       = getOrCreateColor("palette-" + (i % PALETTE.length), rgb);

    // Build polygon points: centre + arc points
    var points = [];
    var steps  = Math.max(2, Math.round((angle / 360) * STEPS));
    for (var s = 0; s <= steps; s++) {
      var a  = toRad(startAngle + (angle * s / steps));
      var px = cx + radius * Math.cos(a);
      var py = pieTop + radius + radius * Math.sin(a);
      points.push([py, px]); // InDesign uses [y, x]
    }
    // Add centre point to close the wedge
    points.push([pieTop + radius, cx]);

    if (points.length >= 3) {
      try {
        var poly = mainPage.polygons.add({
          fillColor: fill,
          strokeColor: getOrCreateColor("White", [255, 255, 255]),
          strokeWeight: 1,
        });
        poly.paths[0].entirePath = points;
      } catch (e) {
        // Fallback: draw a simple oval for the entire pie if polygons unsupported
        if (i === 0) drawOval(mainPage, cx - radius, pieTop, diameter, diameter, fill);
      }
    }

    // Percentage label near midpoint of slice
    var midA     = toRad(startAngle + angle / 2);
    var labelR   = radius * 0.65;
    var lx       = cx + labelR * Math.cos(midA) - 14;
    var ly       = pieTop + radius + labelR * Math.sin(midA) - 7;
    var pct      = Math.round((slice.value / total) * 100) + "%";
    var white    = getOrCreateColor("White", [255, 255, 255]);
    var ltf      = drawText(mainPage, lx, ly, 28, 14, pct, "Infographic-ChartLabel");
    try { ltf.paragraphs.everyItem().fillColor = white; } catch (e) {}

    startAngle = endAngle;
  }

  // Legend
  for (var i = 0; i < data.length; i++) {
    var ly   = pieTop + i * 22;
    var rgb  = PALETTE[i % PALETTE.length];
    var fill = getOrCreateColor("palette-" + (i % PALETTE.length), rgb);
    drawRect(mainPage, legendX, ly + 3, 12, 12, fill, 2);
    var pct  = Math.round(((data[i].value || 0) / total) * 100);
    var lbl  = String(data[i].label || "") + "  " + pct + "%";
    drawText(mainPage, legendX + 18, ly, legendW - 18, 18, lbl, "Infographic-ChartLabel");
  }

  currentY += totalH + SECTION_GAP;
}

/**
 * Render a vertical timeline.
 * @param {object} section  { type:"timeline", title, events:[{date,title,description}] }
 * @param {object} theme
 */
function renderTimeline(section, theme) {
  var events = section.events || [];
  var title  = section.title  || "";
  if (!events.length) return;

  var titleH    = 28;
  var rowH      = 70;
  var dotR      = 8;
  var lineX     = MARGIN_H + 90; // X centre of timeline vertical line
  var totalH    = titleH + events.length * rowH + SECTION_GAP;

  ensurePageHeight(totalH);

  if (title) {
    drawText(mainPage, MARGIN_H, currentY, CONTENT_WIDTH, titleH, title, "Infographic-H3");
    currentY += titleH;
  }

  // Vertical timeline line
  var lineColor = getOrCreateColor("theme-primary", theme.primaryColor);
  var lineTop   = currentY + dotR;
  var lineBot   = currentY + events.length * rowH - dotR;
  try {
    mainPage.graphicLines.add({
      geometricBounds: [lineTop, lineX, lineBot, lineX],
      strokeColor: lineColor,
      strokeWeight: 2,
    });
  } catch (e) { /* ignore */ }

  for (var i = 0; i < events.length; i++) {
    var ev  = events[i];
    var ey  = currentY + i * rowH;

    // Node circle
    drawOval(mainPage, lineX - dotR, ey + dotR * 0.5, dotR * 2, dotR * 2, lineColor);

    // Date label (left of line)
    drawText(mainPage, MARGIN_H, ey, 78, 16, String(ev.date || ""), "Infographic-TimelineDate");

    // Event title (right of line)
    drawText(mainPage, lineX + dotR * 2 + 8, ey, CONTENT_WIDTH - (lineX - MARGIN_H) - dotR * 2 - 8, 18, String(ev.title || ""), "Infographic-TimelineTitle");

    // Description
    drawText(mainPage, lineX + dotR * 2 + 8, ey + 20, CONTENT_WIDTH - (lineX - MARGIN_H) - dotR * 2 - 8, 40, String(ev.description || ""), "Infographic-TimelineDesc");
  }

  currentY += events.length * rowH + SECTION_GAP;
}

/**
 * Render callout / icon cards in a horizontal row (up to 2 per row).
 * @param {object} section  { type:"callout", items:[{icon,title,description}] }
 * @param {object} theme
 */
function renderCallout(section, theme) {
  var items = section.items || [];
  if (!items.length) return;

  var COLS   = 2;
  var cardW  = Math.floor((CONTENT_WIDTH - INNER_PAD * (COLS - 1)) / COLS);
  var cardH  = 80;
  var iconS  = 32; // icon circle size
  var rows   = Math.ceil(items.length / COLS);
  var totalH = rows * (cardH + INNER_PAD);

  ensurePageHeight(totalH + SECTION_GAP);

  var bgColor   = getOrCreateColor("theme-background", theme.backgroundColor);
  var primColor = getOrCreateColor("theme-primary", theme.primaryColor);
  var darkColor = getOrCreateColor("theme-dark", theme.darkColor);

  for (var i = 0; i < items.length; i++) {
    var item  = items[i];
    var col   = i % COLS;
    var row   = Math.floor(i / COLS);
    var cx    = MARGIN_H + col * (cardW + INNER_PAD);
    var cy    = currentY + row * (cardH + INNER_PAD);

    // Card background
    drawRect(mainPage, cx, cy, cardW, cardH, primColor, 6);

    // Icon circle
    var iconColor = getOrCreateColor("theme-accent", theme.accentColor);
    drawOval(mainPage, cx + INNER_PAD, cy + (cardH - iconS) / 2, iconS, iconS, iconColor);

    // Icon first letter
    var iconLetter = String(item.icon || item.title || "?").charAt(0).toUpperCase();
    var ltf = drawText(mainPage, cx + INNER_PAD, cy + (cardH - iconS) / 2 + 6, iconS, iconS - 6, iconLetter, "Infographic-StatValue");
    try {
      ltf.paragraphs.everyItem().pointSize = 14;
    } catch (e) {}

    // Title
    var textX = cx + INNER_PAD + iconS + INNER_PAD;
    var textW = cardW - iconS - 3 * INNER_PAD;
    var titleTf = drawText(mainPage, textX, cy + 10, textW, 20, String(item.title || ""), "Infographic-CalloutTitle");
    try {
      titleTf.paragraphs.everyItem().fillColor = getOrCreateColor("White", [255, 255, 255]);
    } catch (e) {}

    // Description
    var descTf = drawText(mainPage, textX, cy + 30, textW, 40, String(item.description || ""), "Infographic-CalloutDesc");
    try {
      descTf.paragraphs.everyItem().fillColor = getOrCreateColor("White", [255, 255, 255]);
    } catch (e) {}
  }

  currentY += totalH + SECTION_GAP;
}

/**
 * Render a plain text / body paragraph block.
 * @param {object} section  { type:"text", content:"..." }
 * @param {object} theme
 */
function renderText(section, theme) {
  var content = String(section.content || "");
  if (!content) return;

  // Estimate height: ~14 chars per line at 10pt / CONTENT_WIDTH
  var charsPerLine = Math.floor(CONTENT_WIDTH / 6);
  var lines        = Math.ceil(content.length / charsPerLine) + 1;
  var h            = lines * 16 + 10;

  ensurePageHeight(h + SECTION_GAP);

  drawText(mainPage, MARGIN_H, currentY, CONTENT_WIDTH, h, content, "Infographic-Body");
  currentY += h + SECTION_GAP;
}

/**
 * Render the document title and subtitle at the very top.
 * @param {string} title
 * @param {string} subtitle
 * @param {object} theme
 */
function renderDocumentTitle(title, subtitle, theme) {
  var bg = getOrCreateColor("theme-dark", theme.darkColor);
  var h  = subtitle ? 100 : 70;

  ensurePageHeight(h + SECTION_GAP);

  drawRect(mainPage, 0, 0, PAGE_WIDTH, h, bg, 0);

  var white = getOrCreateColor("White", [255, 255, 255]);
  var titleTf = drawText(mainPage, MARGIN_H, 14, CONTENT_WIDTH, 44, String(title || "Infographic"), "Infographic-Title");
  try { titleTf.paragraphs.everyItem().fillColor = white; } catch (e) {}

  if (subtitle) {
    var subTf = drawText(mainPage, MARGIN_H, 54, CONTENT_WIDTH, 28, String(subtitle), "Infographic-Subtitle");
    try { subTf.paragraphs.everyItem().fillColor = white; } catch (e) {}
  }

  currentY = h + SECTION_GAP;
}

/**
 * Add a footer bar at the bottom of the current content.
 * @param {object} theme
 */
function renderFooter(theme) {
  var footerH = 30;
  ensurePageHeight(footerH + 4);

  var bg = getOrCreateColor("theme-dark", theme.darkColor);
  drawRect(mainPage, 0, currentY, PAGE_WIDTH, footerH, bg, 0);

  var white = getOrCreateColor("White", [255, 255, 255]);
  var today = new Date();
  var dateStr = today.getFullYear() + "-" + ("0" + (today.getMonth() + 1)).slice(-2) + "-" + ("0" + today.getDate()).slice(-2);
  var footTf = drawText(mainPage, MARGIN_H, currentY + 8, CONTENT_WIDTH, 16, "Generated " + dateStr, "Infographic-Body");
  try { footTf.paragraphs.everyItem().fillColor = white; } catch (e) {}

  currentY += footerH + 4;
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

/**
 * Dispatch a section to the correct renderer.
 * @param {object} section
 * @param {object} theme
 */
function renderSection(section, theme) {
  if (!section || !section.type) return;
  switch (section.type) {
    case "header":     renderHeader(section, theme);     break;
    case "statistics": renderStatistics(section, theme); break;
    case "bar_chart":  renderBarChart(section, theme);   break;
    case "pie_chart":  renderPieChart(section, theme);   break;
    case "timeline":   renderTimeline(section, theme);   break;
    case "callout":    renderCallout(section, theme);    break;
    case "text":       renderText(section, theme);       break;
    default:
      // Unknown type — render as plain text if there is a content or text field
      var fallback = section.content || section.text || "";
      if (fallback) renderText({ type: "text", content: String(fallback) }, theme);
  }
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

/**
 * Build the complete infographic from the parsed data object.
 * @param {object} data   Parsed JSON data
 * @param {object} theme  Merged theme
 */
function buildInfographic(data, theme) {
  // Create document
  doc      = createDocument(theme);
  mainPage = doc.pages[0];
  currentY = 0;

  // Create colour swatches and paragraph styles
  createSwatches(theme);
  createStyles(theme);

  // Render title block
  renderDocumentTitle(data.title || "", data.subtitle || "", theme);

  // Render each section
  var sections = data.sections || [];
  for (var i = 0; i < sections.length; i++) {
    try {
      renderSection(sections[i], theme);
    } catch (e) {
      // Log but continue — one broken section should not abort the whole job
      $.writeln("Warning: error rendering section " + i + " (" + sections[i].type + "): " + e.message);
    }
  }

  // Footer
  renderFooter(theme);

  // Trim page height to actual content
  try {
    doc.documentPreferences.pageHeight = (currentY + MARGIN_TOP) + "pt";
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
main();
