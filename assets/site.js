// Small touches that make the pages feel live. The site works without this file.
{
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Countdown to the next performance.
  for (const el of $$("[data-countdown]")) {
    const target = Number(el.dataset.countdown);
    const parts = { d: el.querySelector("[data-d]"), h: el.querySelector("[data-h]"), m: el.querySelector("[data-m]"), s: el.querySelector("[data-s]") };
    const tick = () => {
      let t = Math.max(0, target - Date.now()) / 1000;
      if (t <= 0) { el.outerHTML = '<p class="hero-when">The curtain is up. Tickets may still be at the door.</p>'; return; }
      const d = Math.floor(t / 86400); t -= d * 86400;
      const h = Math.floor(t / 3600); t -= h * 3600;
      const m = Math.floor(t / 60); const s = Math.floor(t - m * 60);
      parts.d.textContent = d; parts.h.textContent = h; parts.m.textContent = m; parts.s.textContent = s;
      setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    tick();
  }

  // Mark performances that have ended, and the ones that are tonight or on now.
  const now = Date.now();
  for (const li of $$(".perf[data-start]")) {
    const start = Number(li.dataset.start), end = Number(li.dataset.end);
    const tag = li.querySelector(".tag.live");
    if (end < now) li.classList.add("ended");
    else if (start <= now) { tag.textContent = "On now"; tag.hidden = false; }
    else if (new Date(start).toDateString() === new Date().toDateString()) { tag.textContent = "Tonight"; tag.hidden = false; }
    else if (start - now < 6 * 86400000) { tag.textContent = "This week"; tag.hidden = false; }
  }

  // Share: the phone's share sheet, or copy the link.
  for (const b of $$("[data-share]")) b.addEventListener("click", async () => {
    const data = { title: b.dataset.title, url: b.dataset.share };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); b.textContent = "Link copied"; setTimeout(() => (b.textContent = "Share"), 2000); }
    } catch {}
  });

  // YouTube: load the player only when someone presses play.
  for (const b of $$("button.yt[data-yt]")) b.addEventListener("click", () => {
    const f = document.createElement("iframe");
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.yt)}?autoplay=1`;
    f.title = b.textContent.trim(); f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true;
    b.replaceChildren(f); b.classList.add("playing");
  }, { once: true });

  // Google Calendar: embed only on request (it's heavy).
  for (const b of $$("[data-embed]")) b.addEventListener("click", () => {
    const slot = b.closest(".panel").querySelector(".embed-slot");
    slot.innerHTML = ""; const f = document.createElement("iframe");
    f.src = b.dataset.embed; f.title = "Rehearsal calendar"; f.loading = "lazy"; slot.append(f); b.remove();
  });

  // Close the menu and calendar pop-ups when tapping elsewhere.
  document.addEventListener("click", (e) => {
    for (const d of $$("details.addcal[open], details.menu[open]")) if (!d.contains(e.target)) d.open = false;
  });

  // Photo lightbox: swipe, arrow keys, Escape.
  const dlg = document.querySelector("dialog.lightbox");
  const shots = $$(".gallery .shot");
  if (dlg && shots.length) {
    const track = dlg.querySelector(".lb-track");
    track.innerHTML = shots.map((a) => `<figure><img loading="lazy" decoding="async" src="${a.getAttribute("href")}" alt="${a.querySelector("img,[role=img]")?.getAttribute("alt") || a.querySelector("[aria-label]")?.getAttribute("aria-label") || ""}"></figure>`).join("");
    const go = (i) => track.children[Math.max(0, Math.min(shots.length - 1, i))]?.scrollIntoView({ inline: "center", block: "nearest" });
    const current = () => Math.round(track.scrollLeft / track.clientWidth);
    shots.forEach((a, i) => a.addEventListener("click", (e) => { e.preventDefault(); dlg.showModal(); go(i); }));
    dlg.querySelector(".lb-close").onclick = () => dlg.close();
    dlg.querySelector(".lb-prev").onclick = () => go(current() - 1);
    dlg.querySelector(".lb-next").onclick = () => go(current() + 1);
    dlg.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") go(current() - 1); if (e.key === "ArrowRight") go(current() + 1); });
  }
}
