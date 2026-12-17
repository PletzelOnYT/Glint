import { useEffect, useRef, useState } from "react";

import classes from "./ResultFavicon.module.css";

type FaviconCache = {
  get: (url: string) => Promise<string | null>;
  ensure?: (url: string) => Promise<string | null>;
  originOf: (url: string) => string | null;
};

function cacheHost(): (Window & { glintFavicons?: FaviconCache }) | null {
  try {
    return window.parent as Window & { glintFavicons?: FaviconCache };
  } catch {
    return null;
  }
}

/** Loads visible result icons and reuses Glint's browser-profile cache. */
export default function ResultFavicon({ url }: { url: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const element = useRef<HTMLSpanElement>(null);
  let initial = "?";
  try { initial = new URL(url).hostname.replace(/^www\./, "").charAt(0).toUpperCase() || "?"; } catch { /* Invalid result URL. */ }

  useEffect(() => {
    let active = true;
    const host = cacheHost();
    const cache = host?.glintFavicons;
    const origin = cache?.originOf(url);
    setSrc(null);
    if (!host || !cache || !origin) return;

    const refresh = () => {
      void cache.get(url).then(value => {
        if (active) setSrc(value);
      }).catch(() => {
        if (active) setSrc(null);
      });
    };
    const updated = (event: Event) => {
      if ((event as CustomEvent<{ origin: string }>).detail?.origin === origin) refresh();
    };
    host.addEventListener("glint:favicon-updated", updated);
    host.addEventListener("glint:favicons-ready", refresh);
    refresh();
    const load = () => {
      if (cache.ensure) void cache.ensure(url).then(value => {
        if (active && value) setSrc(value);
      }).catch(() => {});
    };
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined" && element.current) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          load();
          observer?.disconnect();
        }
      }, { rootMargin: "200px" });
      observer.observe(element.current);
    } else load();
    return () => {
      active = false;
      observer?.disconnect();
      host.removeEventListener("glint:favicon-updated", updated);
      host.removeEventListener("glint:favicons-ready", refresh);
    };
  }, [url]);

  return (
    <span ref={element} className={classes.root} data-testid="result-favicon" aria-hidden="true">
      {src ? (
        <img src={src} alt="" width="20" height="20" onError={() => setSrc(null)} />
      ) : (
        <span className={classes.fallback}>{initial}</span>
      )}
    </span>
  );
}
