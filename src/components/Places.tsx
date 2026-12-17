"use client";
/**
 * Where we capture: six drawn plates, one per industry, each a pair of hands at a real task. On wide screens the
 * section pins and the row slides sideways as you scroll; on phones it is a plain list. A plate's drawing is plain
 * ink until it reaches the middle of the screen, where its one orange detail comes in.
 */
import { useRef } from "react";
import { asset } from "@/lib/asset";
import { INDUSTRIES } from "@/lib/content";
import { usePin, clamp01, smooth } from "@/v8/progress";

export function Places() {
  const sec = useRef<HTMLElement>(null), track = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLElement | null)[]>([]), lit = useRef<(HTMLImageElement | null)[]>([]);
  const geo = useRef({ wide: true, run: 0, mid: [] as number[] });

  usePin(sec, (p, { vw, vh }) => {
    const g = geo.current;
    const x = g.wide ? -p * g.run : 0;
    if (track.current) track.current.style.transform = g.wide ? `translate3d(${x.toFixed(1)}px,0,0)` : "";
    cards.current.forEach((c, i) => {
      if (!c) return;
      let f: number;
      if (g.wide) f = 1 - clamp01(Math.abs(g.mid[i] + x - vw / 2) / (vw * 0.42));
      else { const r = c.getBoundingClientRect(); f = 1 - clamp01(Math.abs(r.top + r.height / 2 - vh / 2) / (vh * 0.5)); }
      const img = lit.current[i];
      if (img) img.style.opacity = smooth(0.4, 0.85, f).toFixed(3);
    });
  }, () => {
    const s = sec.current, t = track.current;
    if (!s || !t) return;
    const wide = window.innerWidth > 760;
    // pinned: the section is as tall as the sideways run, plus one screen to hold the pin
    const run = Math.max(0, t.scrollWidth - window.innerWidth);
    s.style.height = wide ? `${run + window.innerHeight}px` : "";
    geo.current = { wide, run, mid: cards.current.map((c) => (c ? c.offsetLeft + c.offsetWidth / 2 : 0)) };
  });

  return (
    <section ref={sec} className="plc sheet" aria-labelledby="plc-title">
      <div className="plc-pin">
        <div ref={track} className="plc-track">
          <div className="plc-intro">
            <p className="film-kicker">{INDUSTRIES.kicker}</p>
            <h2 id="plc-title" className="film-h2">{INDUSTRIES.title}</h2>
            <p className="label plc-note">Illustrations</p>
          </div>
          {INDUSTRIES.list.map((it, i) => (
            <article key={it.n} ref={(el) => { cards.current[i] = el; }} className="plc-card">
              <p className="label plc-n">{it.n}</p>
              <div className="plc-art" aria-hidden>
                <img src={asset(`/v8/s5-work-p${i}-ink.webp`)} alt="" loading="lazy" decoding="async" />
                <img ref={(el) => { lit.current[i] = el; }} src={asset(`/v8/s5-work-p${i}.webp`)} alt="" loading="lazy" decoding="async" />
              </div>
              <h3 className="plc-name">{it.name}</h3>
              <p className="plc-line">{it.line}</p>
              <p className="label plc-tasks">{it.tasks.join(" · ")}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
