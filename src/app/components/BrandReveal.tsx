"use client";

import { useEffect, useId, useRef } from "react";
import styles from "./BrandReveal.module.css";

export function BrandReveal() {
  const scene = useRef<HTMLDivElement>(null);
  const sheen = useRef<SVGLinearGradientElement>(null);
  const id = useId();

  useEffect(() => {
    const element = scene.current;
    const light = sheen.current;
    if (!element || !light) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      frame = 0;
      const progress = motion.matches ? 0 : Math.max(0, Math.min(1, window.scrollY / 120));
      element.style.setProperty("--mark-lift", (-10 * progress).toFixed(1) + "px");
      light.setAttribute("gradientTransform", "translate(" + (640 * progress).toFixed(1) + " 0)");
    };
    const queueUpdate = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", queueUpdate, { passive: true });
    motion.addEventListener("change", queueUpdate);
    return () => {
      window.removeEventListener("scroll", queueUpdate);
      motion.removeEventListener("change", queueUpdate);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className={styles.scene} ref={scene}>
      <div className={styles.inner}>
        <p className={styles.eyebrow}>Client scoping workspace</p>
        <h1 className={styles.wordmark}>
          <span className="sr-only">BriefReady</span>
          <svg aria-hidden="true" viewBox="0 0 545 153" fill="none">
            <defs>
              <g id={id + "-letters"} strokeWidth="10" strokeLinejoin="round">
                <path d="M8 144V9h18c13 0 19 9 19 23v18c0 14-7 23-20 23 15 0 22 10 22 26v20c0 15-7 25-22 25H8Zm0-71h17" />
                <path d="M67 148V9h19c13 0 19 9 19 24v21c0 16-7 24-20 24H67m15 0 25 69" />
                <path d="M126 5v143" />
                <path d="M184 9h-37v135h38m-38-71h31" />
                <path d="M239 9h-37v139m0-75h31" />
                <path d="M259 148V9h19c13 0 19 9 19 24v21c0 16-7 24-20 24h-18m15 0 25 69" />
                <path d="M354 9h-37v135h38m-38-71h31" />
                <path d="M371 147 391 9h5l20 138m-40-40h35" />
                <path d="M434 9h16c16 0 24 12 24 31v73c0 19-8 31-24 31h-16z" />
                <path d="M493 8l21 73 21-73m-21 73v67" />
              </g>
              <linearGradient id={id + "-rose"} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="90" y2="153">
                <stop stopColor="#824b58" />
                <stop offset=".52" stopColor="#ac6a79" />
                <stop offset="1" stopColor="#854a59" />
              </linearGradient>
              <linearGradient ref={sheen} id={id + "-light"} gradientUnits="userSpaceOnUse" x1="-140" y1="0" x2="8" y2="60">
                <stop stopColor="#ffe2c9" stopOpacity="0" />
                <stop offset=".46" stopColor="#ffe5d0" stopOpacity=".61" />
                <stop offset="1" stopColor="#ffd8cf" stopOpacity="0" />
              </linearGradient>
            </defs>
            <use href={"#" + id + "-letters"} stroke={"url(#" + id + "-rose)"} />
            <use href={"#" + id + "-letters"} stroke={"url(#" + id + "-light)"} className={styles.sheen} />
          </svg>
        </h1>
      </div>
    </div>
  );
}
