// Small touches that make the pages feel live (design-forward version). The site works without this file.
{
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Countdown to the next performance.
  for (const el of $$("[data-countdown]")) {
    const target = Number(el.dataset.countdown);
    const parts = { d: el.querySelector("[data-d]"), h: el.querySelector("[data-h]"), m: el.querySelector("[data-m]"), s: el.querySelector("[data-s]") };
    const tick = () => {
      let t = Math.max(0, target - Date.now()) / 1000;
      if (t <= 0) { el.outerHTML = '<p class="when"><span>The curtain is up. Tickets may still be at the door.</span></p>'; return; }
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
  for (const li of $$(".stub[data-start]")) {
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

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Header pill: "opens in 43 days", "Tonight 7 PM", "On now".
  for (const el of $$("[data-status]")) {
    const start = Number(el.dataset.status), text = el.querySelector(".status-text");
    const days = Math.ceil((start - Date.now()) / 86400000);
    const at = new Date(start).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Anchorage" }).replace(":00", "");
    if (start <= Date.now()) text.textContent = `${el.dataset.title} · on now`;
    else if (new Date(start).toDateString() === new Date().toDateString()) text.textContent = `${el.dataset.title} · tonight ${at}`;
    else text.textContent = `${el.dataset.title} · opens in ${days} day${days === 1 ? "" : "s"}`;
  }

  // Ticket bar on show pages: slides up once the big ticket button scrolls away, and steps aside for the dates list.
  const bar = document.querySelector(".ticketbar");
  const heroBtn = document.querySelector(".show-hero .actions");
  const dates = document.getElementById("dates");
  if (bar && heroBtn && "IntersectionObserver" in window) {
    bar.hidden = false; bar.dataset.off = "";
    const seen = new Map();
    const io = new IntersectionObserver((es) => {
      for (const e of es) seen.set(e.target, e.isIntersecting);
      const show = !seen.get(heroBtn) && !(dates && seen.get(dates));
      if (show) delete bar.dataset.off; else bar.dataset.off = "";
    });
    io.observe(heroBtn); if (dates) io.observe(dates);
  }

  // Posters lean toward the pointer (not on touch, not with reduced motion).
  if (!still && matchMedia("(hover: hover)").matches) for (const t of $$(".tilt")) {
    const box = t.parentElement;
    box.addEventListener("pointermove", (e) => {
      const r = box.getBoundingClientRect();
      t.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - .5) * 16}deg`);
      t.style.setProperty("--rx", `${(.5 - (e.clientY - r.top) / r.height) * 12}deg`);
    });
    box.addEventListener("pointerleave", () => { t.style.removeProperty("--ry"); t.style.removeProperty("--rx"); });
  }
}
