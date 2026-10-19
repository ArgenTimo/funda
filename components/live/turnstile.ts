"use client";

// Cloudflare Turnstile, loaded only when a listener first acts (mobile-first-public-pages skill): the
// page itself ships no third-party script. Each token is good for one request.

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

let loading: Promise<TurnstileApi> | null = null;

function load(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (api) resolve(api);
      else reject(new Error("turnstile missing"));
    };
    script.onerror = () => {
      loading = null;
      reject(new Error("turnstile failed to load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Start loading early, on the first tap, so the token is ready by "I sent it". */
export function warmTurnstile() {
  void load().catch(() => {});
}

/** A fresh token. The widget shows itself only if Cloudflare wants an interaction. */
export async function turnstileToken(siteKey: string): Promise<string> {
  const api = await load();
  return new Promise((resolve, reject) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset-inline:0;bottom:0;display:flex;justify-content:center;z-index:50";
    document.body.appendChild(box);
    let id = "";
    let settled = false;
    const done = () => {
      settled = true;
      clearTimeout(timer);
      setTimeout(() => {
        api.remove(id);
        box.remove();
      }, 0);
    };
    const fail = () => {
      if (settled) return;
      done();
      reject(new Error("turnstile did not answer"));
    };
    // A challenge left open must not hold the buttons for good.
    const timer = setTimeout(fail, 30_000);
    id = api.render(box, {
      sitekey: siteKey,
      appearance: "interaction-only",
      callback: (token: string) => {
        if (settled) return;
        done();
        resolve(token);
      },
      "error-callback": fail,
      "expired-callback": fail,
      "timeout-callback": fail,
    });
  });
}
