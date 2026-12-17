"use client";
/**
 * After the hall: the two ways in, on the same drafting sheet. It is the last stretch of the page's film
 * (src/v8/flow.ts): this screen lies on a sheet above the hall's dome, and is seen first through the oculus as the
 * hall's camera rises up the shaft of light, then whole as the camera comes through, turning, and settles looking
 * straight up at it. Pinned while it does. On a phone the second way in follows below the pinned screen.
 */
import { useRef } from "react";
import { LINKS, PARTNERS } from "@/lib/content";
import { usePin } from "@/v8/progress";
import { chain, endSheet, handIn, m3d, sheet, simM } from "@/v8/flow";
import { Arrow } from "./Nav";

function Teams() {
  return (
    <div>
      <p className="film-kicker">{PARTNERS.teams.label}</p>
      <h2 className="film-h2">{PARTNERS.teams.title}</h2>
      <p className="film-lede">{PARTNERS.teams.body}</p>
      <a href={LINKS.founder} target="_blank" rel="noreferrer" className="film-btn" data-cta>{PARTNERS.teams.cta} <Arrow /></a>
    </div>
  );
}
function Sites() {
  return (
    <div>
      <p className="film-kicker">{PARTNERS.sites.label}</p>
      <h2 className="film-h2">{PARTNERS.sites.title}</h2>
      <p className="film-lede">{PARTNERS.sites.body}</p>
      <a href={LINKS.partner} target="_blank" rel="noreferrer" className="film-link">{PARTNERS.sites.cta}</a>
    </div>
  );
}

export function End() {
  const sec = useRef<HTMLElement>(null), pin = useRef<HTMLDivElement>(null), lens = useRef<HTMLDivElement>(null);
  const last = useRef({ tf: "", clip: "" });
  usePin(sec, (_p, { vw, vh, still }) => {
    const el = sec.current, pn = pin.current, ln = lens.current;
    if (!el || !pn || !ln) return;
    const e = still ? 1 : handIn(el);
    // coming in: where the hall's camera sees this screen (its layout at rest to the screen now), through the oculus
    const M = e < 1 ? chain.endM : null;
    const tf = M ? m3d(M) : "none", clip = M ? chain.endClip ?? "none" : "none";
    if (tf !== last.current.tf) { last.current.tf = tf; ln.style.transform = tf; }
    if (clip !== last.current.clip) { last.current.clip = clip; pn.style.clipPath = clip; }
    ln.style.visibility = e < 1 && !M ? "hidden" : "visible";
    // the sheet, once the camera has settled: centred, and once the screen lets go, carried up with the page
    if (e >= 1) {
      const E = endSheet(vw, vh), at = pn.getBoundingClientRect().top;
      sheet.h = simM({ ...E, y: E.y + Math.min(0, at) });
    }
  });
  return (
    <>
      <section ref={sec} className="film-end">
        <div ref={pin} className="end-pin">
          <div ref={lens} className="end-lens">
            <div className="wrap film-end-grid">
              <Teams />
              <div className="end-wide"><Sites /></div>
            </div>
          </div>
        </div>
      </section>
      <div className="wrap end-narrow"><Sites /></div>
    </>
  );
}
