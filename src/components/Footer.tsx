import { LogoMark } from "./Logo";
import { POSITIONING } from "@/lib/content";

/** The small print. */
export function Footer() {
  return (
    <footer className="site-foot border-t border-[var(--line)] bg-[#050505]">
      <div className="wrap flex flex-col gap-5 py-8 sm:flex-row sm:items-center sm:justify-between">
        <LogoMark size={26} className="text-[var(--fg)]" />
        <p className="label">O’WOW · {POSITIONING}</p>
        <p className="label">© 2026 O’WOW</p>
      </div>
    </footer>
  );
}
