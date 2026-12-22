// Shared presentation for the Kanji page and the document written by the
// Vocabulary loader. Keep the original controls, nodes and event listeners.
(() => {
  "use strict";
  const find = selector => document.querySelector(selector);
  const root = document.documentElement;
  const tools = find(".toolbar");
  const parts = find(".part-nav");
  const guide = find(".study-guide");
  const theme = find("#themeToggle");
  if (!tools || !parts || !guide || !theme) return;

  // The builder emits tl for search engines. The picker queries the app
  // locale fil. Reuse the exact alternate URL, including the practice route.
  const tagalog = find('link[rel~="alternate"][hreflang="tl"]');
  if (tagalog && !find('link[rel~="alternate"][hreflang="fil"]')) {
    const filipino = tagalog.cloneNode(false);
    filipino.hreflang = "fil";
    tagalog.after(filipino);
  }

  find(".app-top-actions").append(theme);
  const height = () => root.style.setProperty("--tool-height", Math.ceil(tools.getBoundingClientRect().height) + "px");
  height();
  if ("ResizeObserver" in window) new ResizeObserver(height).observe(tools);
  else window.addEventListener("resize", height);

  // Allow the vocabulary sidecar to translate complete source strings first.
  function enhance() {
    const disclosure = document.createElement("details");
    const summary = document.createElement("summary");
    const heading = guide.querySelector("h2");
    summary.append(...heading.childNodes);
    heading.remove();
    const intro = find(".hero-copy");
    guide.prepend(intro);
    const glyphs = find(".hero-art");
    if (glyphs) guide.append(glyphs);
    // document.write() can finish the practice script after this defer
    // script. Watch just the stats container until the one-shot injection.
    if (document.body.classList.contains("n3-vocabulary")) {
      const collect = () => {
        const note = find(".n3-part-label");
        const extra = find("#n3ExampleStat");
        if (note) guide.append(note);
        if (extra) intro.after(extra);
        return Boolean(extra);
      };
      if (!collect()) {
        const observer = new MutationObserver(() => {
          if (collect()) observer.disconnect();
        });
        observer.observe(find(".hero-stats"), {childList: true});
      }
    }
    disclosure.className = "guide";
    guide.before(disclosure);
    disclosure.append(summary, guide);

    for (const control of tools.querySelectorAll(".tool-btn:not(#furiganaToggle)")) {
      control.title = control.textContent.trim();
    }
    theme.title = theme.getAttribute("aria-label");

    // Narrow views use numbered buttons. The original accessible names stay
    // attached, and the list control restores every full label in place.
    const expand = document.createElement("button");
    expand.type = "button";
    expand.className = "part-view";
    parts.id = "study-parts";
    expand.setAttribute("aria-controls", parts.id);
    expand.setAttribute("aria-expanded", "false");
    expand.title = parts.getAttribute("aria-label");
    expand.setAttribute("aria-label", expand.title);
    parts.after(expand);
    expand.addEventListener("click", () => {
      const open = parts.classList.toggle("expanded");
      expand.setAttribute("aria-expanded", String(open));
    });
    for (const button of parts.querySelectorAll(".part-btn")) {
      button.title = button.textContent.trim();
      if (button.dataset.week === "all") continue;
      if (!button.querySelector("bdi")) {
        const fields = button.textContent.split(" · ");
        if (fields.length > 1) {
          const number = document.createElement("bdi");
          number.textContent = fields.shift() + " · ";
          const name = document.createElement("span");
          name.textContent = fields.join(" · ");
          button.replaceChildren(number, name);
        }
      }
    }
    // Search and filter results always begin below the pinned controls,
    // including after editing a query from deep inside a long lesson.
    function revealResults() {
      if (find(".study-layout").getBoundingClientRect().top < tools.offsetHeight) {
        find(".study-layout").scrollIntoView({block: "start"});
      }
    }
    find("#search").addEventListener("input", revealResults);
    find("#unfinishedToggle")?.addEventListener("click", revealResults);
    root.classList.add("study-ready");
    height();
  }
  if (document.readyState === "loading" || document.readyState === "interactive") {
    window.addEventListener("DOMContentLoaded", enhance, {once: true});
  } else enhance();
})();
