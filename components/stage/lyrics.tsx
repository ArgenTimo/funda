"use client";

import { useEffect, useRef } from "react";

/** Chords written in brackets ("[Am]") stand out from the words around them. */
function Line({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]\n]{1,12}\])/g);
  return (
    <>
      {parts.map((part, i) =>
        /^\[[^\]]+\]$/.test(part) ? (
          <b key={i} className="text-primary font-semibold">
            {part.slice(1, -1)}
          </b>
        ) : (
          part
        ),
      )}
    </>
  );
}

/**
 * The current song's lyrics and chords, full height. With auto-scroll on, the text moves so that
 * its end arrives when the song's duration runs out; touching the text pauses it.
 */
export function Lyrics({ text, fontSize, autoScroll, remainingSec, onTouch }: { text: string; fontSize: number; autoScroll: boolean; remainingSec: number; onTouch: () => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || !autoScroll) return;
    let frame = 0;
    let last = performance.now();
    let carry = 0;
    const end = performance.now() + Math.max(remainingSec, 5) * 1000;
    const step = (now: number) => {
      const left = el.scrollHeight - el.clientHeight - el.scrollTop;
      const timeLeft = Math.max(end - now, 1);
      carry += (left * (now - last)) / timeLeft;
      const whole = Math.floor(carry);
      if (whole > 0) {
        el.scrollTop += whole;
        carry -= whole;
      }
      last = now;
      if (left > 0) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // remainingSec is read once per start: the end point does not move every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoScroll, text]);

  return (
    <div ref={box} onTouchStart={onTouch} onWheel={onTouch} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
      <pre className="font-mono leading-relaxed whitespace-pre-wrap" style={{ fontSize }}>
        {text.split("\n").map((line, i) => (
          <span key={i} className="block min-h-[1lh]">
            <Line text={line} />
          </span>
        ))}
      </pre>
    </div>
  );
}
