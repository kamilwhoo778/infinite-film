// Compact view: one line per config + control kind + issue kind.
import fs from "node:fs";
const DIR = (process.env.OUT_DIR || "audit-out") + "/";
const files = fs.readdirSync(DIR).filter((f) => /^results-.*\.json$/.test(f));
const g = new Map();
const add = (k, o) => { if (!g.has(k)) g.set(k, { ...o, names: new Set(), states: new Set(), n: 0 }); const v = g.get(k); v.n++; v.names.add(o.name); v.states.add(o.state); if (o.val < v.val) { v.val = o.val; v.ex = o.ex; v.shot = o.shot; } };
const pages = [];
for (const f of files) {
  const r = JSON.parse(fs.readFileSync(DIR + f, "utf8"));
  const touch = !r.cfg.startsWith("d"), min = touch ? 44 : 24;
  for (const s of r.states) {
    const p = s.page;
    pages.push(`${r.cfg} ${s.state} doc ${p.docScrollW}/${p.docClientW} tools=${JSON.stringify(p.toolsBox)} bar=${JSON.stringify(p.barBox)} lowest=${p.lowestControlBottom} vh=${p.vh} textClips=${(p.textClips || []).map((t) => t.el + ":" + t.txt + " " + t.sw + ">" + t.cw).join("; ")}`);
    const modal = s.controls.some((c) => /swipe-delete|loupe-done/.test(c.cls)) || /saved|export|crop|zoom/.test(s.state);
    for (const c of s.controls) {
      if (c.cls.includes("target")) continue;
      const key = `${c.tag}.${(c.cls.split(" ")[0] || c.type)}`;
      const shown = !c.issues.some((i) => i.k === "offscreen") && !(c.scroller && c.inScrollerView === false);
      const base = { cfg: r.cfg, key, name: c.name, state: s.state, shot: s.shot.split("/").pop() };
      if (shown && (c.box.w < min || c.box.h < min)) add(`${r.cfg}|${key}|small`, { ...base, kind: "small", val: Math.min(c.box.w, c.box.h), ex: `${c.box.w}x${c.box.h}` });
      if (shown && c.nearest && c.nearest.v < 8) add(`${r.cfg}|${key}|gap`, { ...base, kind: c.nearest.v < 0 ? "overlap" : "tight", val: c.nearest.v, ex: `${c.nearest.v}px to ${c.nearest.toCls.split(" ")[0]} "${c.nearest.to}"` });
      for (const i of c.issues) { if (i.k === "covered" && modal) continue; add(`${r.cfg}|${key}|${i.k}`, { ...base, kind: i.k, val: -(i.px?.b ?? i.px ?? 0), ex: JSON.stringify(i).slice(0, 110) }); }
    }
  }
}
const out = [...g.values()].sort((a, b) => (a.kind + a.key + a.cfg).localeCompare(b.kind + b.key + b.cfg)).map((v) => `${v.kind}\t${v.cfg}\t${v.key}\t${v.ex}\tn=${v.n}\t${[...v.names].slice(0, 3).join(" | ")}\t{${[...v.states].slice(0, 5).join(",")}}\t${v.shot}`);
fs.writeFileSync(DIR + "reduced.txt", out.join("\n") + "\n\n" + pages.join("\n"));
console.log(out.length, "lines");
