// Wicked stage score
// Color = character. Each character's lane has two layers on one time axis:
//   Visual presence (tall top bar): how much light they get, shown by strength of color
//   Auditory presence (line below): when they make noise, with type shown by shape:
//     wavy = singing, straight = speaking, dotted = mixed or other noise

const CHARACTERS = {
  elphaba: { name: "Elphaba", color: "#2f9e44" }, // green
  ozians: { name: "Ozians", color: "#c99a06" }, // Oz gold
  glinda: { name: "Glinda", color: "#e0569b" }, // pink
  father: { name: "Father", color: "#3b6fd6" }, // blue
  mother: { name: "Mother", color: "#12a1a0" }, // teal
  lover: { name: "Lover", color: "#9b5d2e" }, // brown: identity hidden
  midwife: { name: "Midwife", color: "#8a5cd6" }, // violet
};

// How each category is drawn. "pattern" names a texture defined in addPatterns().
const VISUAL = {
  primary: { label: "Strong", opacity: 1 },
  mixed: { label: "Mixed", opacity: 1, pattern: "mixed" },
  low: { label: "Low", opacity: 0.22 },
};
// "line" names the shape drawn in drawScore(): wavy, straight or dotted
const SOUND = {
  singing: { label: "Singing", line: "wavy" },
  speaking: { label: "Speaking", line: "straight" }, // shouting is drawn as speaking; the tooltip says so
  mixed: { label: "Mixed or other noise", line: "dotted" },
  silence: { label: "Silent" },
};

const CARDS = [
  {
    id: "glinda",
    text: "Holds the spotlight and attention of the crowd as the most vocal and glamorous character of Act 1, Scene 1. Narratively propped up by the Ozian crowd, physically elevated in a bubble apparatus, and dressed in a ballgown.",
  },
  {
    id: "elphaba",
    text: "Insinuated at the start through a tall and menacing green silhouette, then implied during the birth scene. Dramatically revealed but never heard in Act 1, Scene 1.",
  },
];

const SCENE_START = 41; // where the scene begins in the recording (0:41)
const LABEL_WIDTH = 110; // space for character names left of the bars

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; // format seconds as M:SS
// Seconds as "2 min 38 sec" (or just "37 sec" under a minute)
const fmtLong = (s) =>
  s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min ${s % 60} sec`;
const colorOf = (id) => CHARACTERS[id].color;
const nameOf = (id) => CHARACTERS[id].name;
const fill = (id, pattern) =>
  pattern ? `url(#${pattern}-${id})` : colorOf(id);

d3.csv("src/wicked.csv", (d) => ({
  id: d.character_id,
  start: +d.start_sec - SCENE_START, // recording time → scene time
  end: +d.end_sec - SCENE_START,
  visual: d.visual_presence,
  audio: d.auditory_presence === "shouting" ? "speaking" : d.auditory_presence,
  shouting: d.auditory_presence === "shouting",
  note: d.notes,
  // Dot above the bar: rows with highlight = "yes"
  marked: d.highlight === "yes",
})).then((data) => {
  const ids = Object.keys(CHARACTERS).filter((id) =>
    data.some((d) => d.id === id),
  );

  // Seconds per character: in strong focus, and making any sound.
  // Counts each second once, so overlapping rows (like a solo voice inside the crowd) aren't double-counted.
  const total = (id, test) =>
    new Set(
      data
        .filter((d) => d.id === id && test(d))
        .flatMap((d) => d3.range(d.start, d.end)),
    ).size;

  const seen = (id) => total(id, (d) => d.visual === "primary");
  const seenMixed = (id) => total(id, (d) => d.visual === "mixed");
  const seenLow = (id) => total(id, (d) => d.visual === "low");
  const heard = (id) => total(id, (d) => d.audio !== "silence");

  drawMetrics(seen, heard);

  const drawCharts = () => {
    d3.select("#chart").selectAll("svg").remove(); // clear the old drawing
    d3.select("#seen-heard").selectAll("svg").remove();
    drawScore(data, ids);
    drawSeenHeard(ids, seen, seenMixed, seenLow, heard);
  };
  drawCharts();

  // Redraw at the new width once the window stops changing size
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(drawCharts, 150);
  });
});

// -------------------------------------
// ---------- 1. Metric cards ----------
// -------------------------------------

function drawMetrics(seen, heard) {
  const card = d3
    .select("#metrics")
    .selectAll(".card")
    .data(CARDS)
    .join("div")
    .attr("class", "card");

  card
    .append("h3")
    .style("color", (d) => colorOf(d.id))
    .text((d) => nameOf(d.id));

  const stat = card // seconds in strong focus and seconds heard
    .append("div")
    .attr("class", "stats")
    .selectAll(".stat")
    .data((d) => [
      [seen(d.id), "in strong focus"],
      [heard(d.id), "heard"],
    ])
    .join("div")
    .attr("class", "stat");
  stat.append("b").text(([s]) => `${s}s`); // bold number of seconds
  stat.append("small").text(([, label]) => label); // small label

  card.append("p").text((d) => d.text);
}

// Textures in each character's color, shared by both charts
function addPatterns(svg, ids) {
  const defs = svg.append("defs");
  ids.forEach((id) => {
    const c = colorOf(id);
    const pattern = (name, size, angle) =>
      defs
        .append("pattern")
        .attr("id", `${name}-${id}`)
        .attr("width", size)
        .attr("height", size)
        .attr("patternUnits", "userSpaceOnUse")
        .attr("patternTransform", `rotate(${angle})`);
    // Mixed: faint background with a solid stripe on top
    const mixed = pattern("mixed", 5, -45);
    mixed
      .append("rect")
      .attr("width", 5)
      .attr("height", 5)
      .attr("fill", c)
      .attr("fill-opacity", 0.22);
    mixed.append("rect").attr("width", 2.5).attr("height", 5).attr("fill", c);
    pattern("dots", 5, 0)
      .append("circle")
      .attr("cx", 2)
      .attr("cy", 2)
      .attr("r", 1.5)
      .attr("fill", c);
  });
}

// Join back-to-back rows with the same value into one continuous row, so the visual bar and auditory line only break where the value changes.
function runs(rows, key) {
  const out = [];
  [...rows]
    .sort((a, b) => a.start - b.start)
    .forEach((d) => {
      const last = out[out.length - 1];
      if (last && last[key] === d[key] && d.start - last.end <= 1) {
        last.end = Math.max(last.end, d.end);
      } else {
        out.push({ id: d.id, [key]: d[key], start: d.start, end: d.end });
      }
    });
  return out;
}

// Character name at the left of a row
function addLabels(rows, y = 19) {
  rows.append("text").attr("class", "lane-label").attr("y", y).text(nameOf);
}

// -------------------------------------------------
// ---------- 2. Stage time, start to end ----------
// -------------------------------------------------

function drawScore(data, ids) {
  const width = document.getElementById("chart").clientWidth;
  const margin = { top: 6, right: 24, bottom: 40 };
  const laneH = 72; // row height
  const barY = 20; // top of the visual bar; the other marks are placed relative to it
  const barH = 28; // visual bar thickness
  const soundY = barY + barH + 7; // center line of the auditory line, just under the visual bar
  const height = margin.top + ids.length * laneH + margin.bottom;

  const svg = d3
    .select("#chart")
    .append("svg")
    .attr("width", width)
    .attr("height", height);
  addPatterns(svg, ids);

  const x = d3.scaleLinear(
    [0, 480], // 0:00 to 8:00
    [LABEL_WIDTH, width - margin.right],
  );
  const segWidth = (d) => Math.max(1.5, x(d.end) - x(d.start) - 1);

  svg
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0, ${height - margin.bottom})`)
    .call(
      d3
        .axisBottom(x)
        .tickValues(d3.range(0, 481, 30)) // a mark every 30 seconds, 0:00 to 8:00
        .tickFormat(fmt)
        .tickSize(-(height - margin.top - margin.bottom))
        .tickPadding(12), // space between the chart and the time labels
    );

  const lanes = svg
    .selectAll(".lane")
    .data(ids)
    .join("g")
    .attr("transform", (id, i) => `translate(0, ${margin.top + i * laneH})`);

  // Character name, centered on the visual bar
  addLabels(lanes, barY + barH / 2 + 5);

  // Lines along the top and bottom edge of each lane
  [0, laneH].forEach((y) =>
    lanes
      .append("line")
      .attr("class", "baseline")
      .attr("x1", LABEL_WIDTH)
      .attr("x2", width - margin.right)
      .attr("y1", y)
      .attr("y2", y),
  );

  // Visual presence: the tall bar. Back-to-back rows with the same presence are joined
  // into one continuous bar, so a bar only breaks where the visual presence changes.
  lanes
    .selectAll(".visual")
    .data((id) =>
      runs(
        data.filter((d) => d.id === id),
        "visual",
      ),
    )
    .join("rect")
    .attr("x", (d) => x(d.start))
    .attr("width", segWidth)
    .attr("y", barY)
    .attr("height", barH)
    .attr("rx", 2)
    .attr("fill", (d) => fill(d.id, VISUAL[d.visual].pattern))
    .attr("fill-opacity", (d) => VISUAL[d.visual].opacity);

  // Auditory presence: a line under the visual bar; its shape shows the kind of sound.
  // Back-to-back rows with the same sound are joined into one continuous line.
  const wavy = (x0, x1) => {
    // a sine wave from x0 to x1
    const height = 2; // how far the wave rises and falls from the center line
    const length = 8; // px per wave
    const pts = d3
      .range(x0, x1 + 0.5, 1)
      .map((px) => [
        px,
        soundY + height * Math.sin(((px - x0) / length) * 2 * Math.PI),
      ]);
    return d3.line().curve(d3.curveBasis)(pts); // smooth curve instead of straight segments
  };
  lanes
    .selectAll(".sound")
    .data((id) =>
      runs(
        data.filter((d) => d.id === id && d.audio !== "silence"),
        "audio",
      ),
    )
    .join("path")
    .attr("class", (d) => `sound-line ${SOUND[d.audio].line}`)
    .attr("stroke", (d) => colorOf(d.id))
    .attr("d", (d) => {
      const x0 = x(d.start);
      const x1 = x0 + segWidth(d);
      return SOUND[d.audio].line === "wavy"
        ? wavy(x0, x1)
        : `M${x0},${soundY}H${x1}`;
    });

  // Hover areas: one invisible strip per data row, covering the bar and the line,
  // so every row still has its own tooltip and note
  lanes
    .selectAll(".hit")
    .data((id) => data.filter((d) => d.id === id))
    .join("rect")
    .attr("class", "segment hit")
    .attr("x", (d) => x(d.start))
    .attr("width", (d) => Math.max(1.5, x(d.end) - x(d.start)))
    .attr("y", barY)
    .attr("height", soundY + 6 - barY);

  // Key-moment dot, just above the visual bar
  lanes
    .selectAll(".marker")
    .data((id) => data.filter((d) => d.id === id && d.marked))
    .join("circle")
    .attr("class", "marker")
    .attr("cx", (d) => x(d.start) + segWidth(d) / 2)
    .attr("cy", barY - 8)
    .attr("r", 5)
    .attr("fill", (d) => colorOf(d.id));

  // Tooltip: who, when, and the note
  const tooltip = d3.select("#tooltip");
  svg
    .selectAll(".segment")
    .on("mousemove", (event, d) => {
      const flip = event.clientX > window.innerWidth - 300;
      tooltip
        .style("opacity", 1)
        .style("left", `${event.clientX + (flip ? -294 : 14)}px`)
        .style("top", `${event.clientY + 14}px`)
        .html("");
      tooltip.append("strong").style("color", colorOf(d.id)).text(nameOf(d.id));
      tooltip
        .append("div")
        .text(`${fmt(d.start)} to ${fmt(d.end)} (${d.end - d.start}s)`);
      if (d.shouting)
        tooltip.append("div").attr("class", "note").text("Shouting");
      if (d.note) tooltip.append("div").attr("class", "note").text(d.note);
    })
    .on("mouseleave", () => tooltip.style("opacity", 0));
}

// ------------------------------------------------------------------------
// --------- 3. Seen versus heard: horizontal bars with grid lines --------
// ------------------------------------------------------------------------

function drawSeenHeard(ids, seen, seenMixed, seenLow, heard) {
  const width = document.getElementById("seen-heard").clientWidth;
  const rowH = 66; // height of each character's row
  const barH = 20; // thickness of each bar
  const margin = { top: 6, right: 24, bottom: 40 };
  const height = margin.top + ids.length * rowH + margin.bottom;
  const order = ids; // same order as the stage score above

  const svg = d3
    .select("#seen-heard")
    .append("svg")
    .attr("width", width)
    .attr("height", height);

  const x = d3.scaleLinear([0, 540], [LABEL_WIDTH, width - margin.right]); // 9 min, room for labels

  // Seconds axis with faint grid lines running up through every row
  svg
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0, ${height - margin.bottom})`)
    .call(
      d3
        .axisBottom(x)
        .tickValues(d3.range(0, 541, 30)) // a mark every 30 seconds, 0 to 540
        .tickFormat((s) => `${s}s`)
        .tickSize(-(height - margin.top - margin.bottom))
        .tickPadding(12),
    );

  const rows = svg
    .selectAll(".row")
    .data(order)
    .join("g")
    .attr("transform", (id, i) => `translate(0, ${margin.top + i * rowH})`);

  // Horizontal grid lines along the top and bottom edge of each row
  [0, rowH].forEach((y) =>
    rows
      .append("line")
      .attr("class", "baseline")
      .attr("x1", LABEL_WIDTH)
      .attr("x2", width - margin.right)
      .attr("y1", y)
      .attr("y2", y),
  );

  // Character name, centered on the pair of bars
  addLabels(rows, rowH / 2 + 5);

  const barsTop = (rowH - (barH * 2 + 3)) / 2; // center the two bars in the row
  const seenY = barsTop;
  const heardY = barsTop + barH + 3;

  // Seen: a stacked bar. Solid = strong, striped = mixed, faint = low
  const seenAll = (id) => seen(id) + seenMixed(id) + seenLow(id);
  const bar = (y, from, to, pattern, opacity = 1) =>
    rows
      .append("rect")
      .attr("x", (id) => x(from(id)))
      .attr("y", y)
      .attr("height", barH)
      .attr("width", (id) => Math.max(0, x(to(id)) - x(from(id))))
      .attr("rx", 2) // same rounding as chart 1
      .attr("fill", (id) => fill(id, pattern))
      .attr("fill-opacity", opacity);

  bar(seenY, () => 0, seen, null); // strong
  bar(seenY, seen, (id) => seen(id) + seenMixed(id), "mixed"); // mixed, after strong
  bar(seenY, (id) => seen(id) + seenMixed(id), seenAll, null, 0.22); // low, after mixed
  bar(heardY, () => 0, heard, "dots"); // heard

  // Value labels at the end of each bar
  const label = (y, end, text) =>
    rows
      .append("text")
      .attr("class", "bar-value")
      .attr("x", (id) => x(end(id)) + 6)
      .attr("y", y + barH / 2) // middle of the bar
      .attr("dominant-baseline", "central")
      .text(text);

  label(seenY, seenAll, (id) => fmtLong(seenAll(id)));
  label(heardY, heard, (id) => fmtLong(heard(id)));
}
