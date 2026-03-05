#!/usr/bin/env node
/**
 * docx-to-json-converter.js
 * Node.js pre-processor that converts a DOCX file into structured JSON
 * suitable for the InDesign infographic-builder.jsx script.
 *
 * Usage:
 *   node docx-to-json-converter.js <input.docx> [output.json]
 *
 * DOCX formatting guidelines:
 *   - Use Heading 1  → top-level section titles  (type: "header", level: 1)
 *   - Use Heading 2  → sub-section titles         (type: "header", level: 2)
 *   - Use Heading 3  → minor headings             (type: "header", level: 3)
 *   - Start a paragraph with "STATS:"  to define a statistics block
 *       Each stat on its own line: "<value> | <label>"
 *       e.g.  "85% | Customer Satisfaction"
 *   - Start a paragraph with "BAR_CHART:" to define a bar chart block
 *       Next line: title of the chart
 *       Subsequent lines: "<label> | <value>"
 *   - Start a paragraph with "PIE_CHART:" to define a pie chart block
 *       Same structure as BAR_CHART
 *   - Start a paragraph with "TIMELINE:" to define a timeline block
 *       Next line: title of the timeline
 *       Subsequent lines: "<date> | <event title> | <description>"
 *   - Start a paragraph with "CALLOUT:" to define callout/icon cards
 *       Each card on its own line: "<icon> | <title> | <description>"
 *   - All other paragraphs are treated as body text
 *
 * Requires:
 *   npm install mammoth
 */

"use strict";

const fs = require("fs");
const path = require("path");
const mammoth = require("mammoth");

// ---------------------------------------------------------------------------
// Default theme applied when no explicit theme is found in the document
// ---------------------------------------------------------------------------
const DEFAULT_THEME = {
  primaryColor: [0, 120, 200],
  secondaryColor: [46, 204, 113],
  accentColor: [231, 76, 60],
  backgroundColor: [255, 255, 255],
  darkColor: [44, 62, 80],
  fontHeading: "Montserrat",
  fontBody: "Open Sans",
};

// Colour palette cycled for chart slices / bars
const PALETTE = [
  [0, 120, 200],
  [46, 204, 113],
  [231, 76, 60],
  [241, 196, 15],
  [155, 89, 182],
  [52, 152, 219],
  [26, 188, 156],
  [230, 126, 34],
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Trim and collapse internal whitespace in a string.
 * @param {string} str
 * @returns {string}
 */
function clean(str) {
  return (str || "").replace(/\s+/g, " ").trim();
}

/**
 * Split a pipe-separated line into trimmed parts.
 * @param {string} line
 * @returns {string[]}
 */
function splitPipe(line) {
  return line.split("|").map((p) => p.trim());
}

/**
 * Parse a numeric value from a string, ignoring non-numeric suffixes/prefixes.
 * Returns NaN when the string cannot be parsed.
 * @param {string} str
 * @returns {number}
 */
function parseNumeric(str) {
  const match = String(str).match(/[-+]?\d+(\.\d+)?/);
  return match ? parseFloat(match[0]) : NaN;
}

// ---------------------------------------------------------------------------
// Block parsers — each receives the lines of the block (after the marker line)
// and returns a section object or null.
// ---------------------------------------------------------------------------

/**
 * Parse a STATS block.
 * Each line:  "<value> | <label>"
 */
function parseStats(lines) {
  const items = [];
  lines.forEach((line, idx) => {
    const parts = splitPipe(line);
    if (parts.length >= 2 && parts[0]) {
      items.push({
        value: parts[0],
        label: parts[1] || "",
        color: PALETTE[idx % PALETTE.length],
      });
    }
  });
  return items.length ? { type: "statistics", items } : null;
}

/**
 * Parse a BAR_CHART or PIE_CHART block.
 * First line after marker: chart title
 * Subsequent lines: "<label> | <value>"
 */
function parseChart(type, lines) {
  if (!lines.length) return null;
  const title = clean(lines[0]);
  const data = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = splitPipe(lines[i]);
    if (parts.length >= 2) {
      const num = parseNumeric(parts[1]);
      if (!isNaN(num)) {
        data.push({ label: parts[0], value: num });
      }
    }
  }
  return data.length ? { type, title, data } : null;
}

/**
 * Parse a TIMELINE block.
 * First line after marker: timeline title
 * Subsequent lines: "<date> | <event title> | <description>"
 */
function parseTimeline(lines) {
  if (!lines.length) return null;
  const title = clean(lines[0]);
  const events = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = splitPipe(lines[i]);
    if (parts.length >= 2 && parts[0]) {
      events.push({
        date: parts[0],
        title: parts[1] || "",
        description: parts[2] || "",
      });
    }
  }
  return events.length ? { type: "timeline", title, events } : null;
}

/**
 * Parse a CALLOUT block.
 * Each line: "<icon> | <title> | <description>"
 */
function parseCallout(lines) {
  const items = [];
  lines.forEach((line) => {
    const parts = splitPipe(line);
    if (parts.length >= 2 && parts[0]) {
      items.push({
        icon: parts[0],
        title: parts[1] || "",
        description: parts[2] || "",
      });
    }
  });
  return items.length ? { type: "callout", items } : null;
}

// ---------------------------------------------------------------------------
// Main parser — converts extracted text lines into section objects
// ---------------------------------------------------------------------------

/**
 * Map of block marker keywords to their parser functions.
 * Keys are upper-cased and stripped of the trailing colon.
 */
const BLOCK_PARSERS = {
  STATS: parseStats,
  BAR_CHART: (lines) => parseChart("bar_chart", lines),
  PIE_CHART: (lines) => parseChart("pie_chart", lines),
  TIMELINE: parseTimeline,
  CALLOUT: parseCallout,
};

/**
 * Detect whether a line starts with one of the known block markers.
 * Returns the marker key (e.g. "STATS") or null.
 * @param {string} line
 * @returns {string|null}
 */
function detectMarker(line) {
  const upper = line.toUpperCase().trim();
  for (const key of Object.keys(BLOCK_PARSERS)) {
    if (upper === key + ":" || upper.startsWith(key + ":")) {
      return key;
    }
  }
  return null;
}

/**
 * Convert the raw text output from mammoth into an array of section objects.
 *
 * @param {string} rawText
 * @param {{ headings: Array<{level: number, text: string}> }} meta
 * @returns {{ title: string, subtitle: string, sections: object[] }}
 */
function parseTextToSections(rawText, meta) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const sections = [];
  let title = "";
  let subtitle = "";
  let i = 0;

  // Try to extract a document-level title from the first H1 heading
  if (meta.headings.length) {
    const h1 = meta.headings.find((h) => h.level === 1);
    if (h1) title = h1.text;
    const h2 = meta.headings.find((h) => h.level === 2 && h.text !== title);
    if (h2) subtitle = h2.text;
  }

  while (i < lines.length) {
    const line = lines[i];

    // ---- Heading detection ----
    // mammoth renders headings inline; detect them via the meta.headings list.
    const headingMeta = meta.headings.find((h) => h.text === line);
    if (headingMeta) {
      sections.push({
        type: "header",
        level: headingMeta.level,
        text: line,
      });
      i++;
      continue;
    }

    // ---- Block marker detection ----
    const marker = detectMarker(line);
    if (marker) {
      // Collect subsequent lines until the next marker or heading
      const blockLines = [];
      i++;
      while (i < lines.length) {
        const next = lines[i];
        if (detectMarker(next) || meta.headings.find((h) => h.text === next)) {
          break;
        }
        if (next) blockLines.push(next);
        i++;
      }
      const section = BLOCK_PARSERS[marker](blockLines);
      if (section) sections.push(section);
      continue;
    }

    // ---- Plain body text ----
    // Merge consecutive non-special lines into a single text block
    const textLines = [];
    while (
      i < lines.length &&
      !detectMarker(lines[i]) &&
      !meta.headings.find((h) => h.text === lines[i])
    ) {
      textLines.push(lines[i]);
      i++;
    }
    const content = textLines.join(" ").trim();
    if (content) {
      sections.push({ type: "text", content });
    }
  }

  return { title, subtitle, sections };
}

// ---------------------------------------------------------------------------
// DOCX → JSON conversion entry point
// ---------------------------------------------------------------------------

/**
 * Extract heading metadata from a mammoth messages/document structure.
 * We re-process the document with a custom style map to tag headings.
 *
 * @param {string} docxPath
 * @returns {Promise<Array<{level: number, text: string}>>}
 */
async function extractHeadings(docxPath) {
  const result = await mammoth.convertToHtml({ path: docxPath });
  const html = result.value;

  const headings = [];
  // Match h1-h3 tags and their text content
  const re = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    const level = parseInt(match[1], 10);
    // Strip inner HTML tags to get plain text.
    // Use a loop to handle nested or malformed tags (prevents incomplete sanitisation).
    let inner = match[2];
    let prev;
    do {
      prev = inner;
      inner = inner.replace(/<[^>]*>/g, "");
    } while (inner !== prev);
    const text = clean(inner);
    if (text) headings.push({ level, text });
  }
  return headings;
}

/**
 * Convert a DOCX file to an infographic JSON structure.
 *
 * @param {string} docxPath  Absolute or relative path to the .docx file
 * @param {string} outPath   Path for the output .json file
 * @returns {Promise<void>}
 */
async function convert(docxPath, outPath) {
  console.log(`Reading DOCX: ${docxPath}`);

  if (!fs.existsSync(docxPath)) {
    throw new Error(`Input file not found: ${docxPath}`);
  }

  // Extract plain text
  const textResult = await mammoth.extractRawText({ path: docxPath });
  const rawText = textResult.value;

  if (!rawText.trim()) {
    throw new Error("The DOCX file appears to be empty or could not be read.");
  }

  // Extract headings from HTML output
  const headings = await extractHeadings(docxPath);

  // Parse sections
  const { title, subtitle, sections } = parseTextToSections(rawText, {
    headings,
  });

  // Assemble final JSON
  const output = {
    title: title || "Untitled Infographic",
    subtitle: subtitle || "",
    sections,
    theme: { ...DEFAULT_THEME },
  };

  const json = JSON.stringify(output, null, 2);
  fs.writeFileSync(outPath, json, "utf8");
  console.log(`Output written to: ${outPath}`);
  console.log(
    `Parsed ${sections.length} section(s) from ${headings.length} heading(s).`
  );
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

(async () => {
  const args = process.argv.slice(2);
  if (!args.length || args[0] === "--help" || args[0] === "-h") {
    console.log(
      [
        "",
        "Usage: node docx-to-json-converter.js <input.docx> [output.json]",
        "",
        "  input.docx   Path to the source DOCX file",
        "  output.json  Path for the generated JSON (default: infographic-data.json)",
        "",
        "Example:",
        "  node docx-to-json-converter.js my-report.docx my-infographic.json",
        "",
      ].join("\n")
    );
    process.exit(0);
  }

  const docxPath = path.resolve(args[0]);
  const outPath = path.resolve(args[1] || "infographic-data.json");

  try {
    await convert(docxPath, outPath);
  } catch (err) {
    console.error("Error:", err.message);
    process.exit(1);
  }
})();
