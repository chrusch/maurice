/* F. D. Maurice — read-along: the narration played with the text following it.
   A page that has a recording carries data-listen, the address of its file
   from listen.py: the recordings it draws on, and each sentence's times and
   opening letters. Listen opens a small player; the sentence being read is
   tinted (the CSS Custom Highlight API, which leaves the page's text alone),
   and the text keeps up with the reading: page view turns its pages, and a
   scrolling page scrolls. Moving away by hand stops the following until
   "Back to the reading" or "Read from here". At the end of the page's text
   the next page is opened and the reading carries on there (a browser may
   want a tap first: a page may not start sound by itself). */
(function () {
  "use strict";
  var reader = document.querySelector("main.reader[data-listen]");
  var btn = document.querySelector('[data-action="listen"]');
  if (!reader || !btn || !window.fetch || !window.Audio) return;

  var RESUME = "fdm-listen", RATE = "fdm-rate";
  var RATES = [1, 1.25, 1.5, 1.75, 2, 0.75];
  var PREFIX = 40, WINDOW = 4000, NEAR = 300;   // as listen.py
  var SKIP = ".footnotes, .footnote-ref, .pl, .gloss, .margin-note, .tr-note, .tr-ref, .gl-refs, .chapter-summary";
  var HL = !!(window.CSS && CSS.highlights && window.Highlight);
  var ICON = {
    play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>',
    pause: '<path d="M8 5.5v13M16 5.5v13" stroke-width="2.4"/>',
    prev: '<path d="M6 6v12M18 6l-9 6 9 6z"/>',
    next: '<path d="M18 6v12M6 6l9 6-9 6z"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>'
  };
  function svg(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" ' +
      'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ICON[name] + "</svg>";
  }
  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) { return null; }
  }

  var data = null, loading = null, audio = null, bar = null, playBtn, rateBtn, msg, backBtn, hereBtn;
  var text = null;                         // the page's letters: {s, node[], off[], len[]}
  var cues = [];                           // {file, start, end, a, b, range} in order
  var file = -1, cur = -1, open = false, following = true, waiting = false;
  var shownPage = -1, quietUntil = 0, lastFollow = 0, leaving = false;

  /* ---- the page's text, as listen.py reads it ---- */
  function fold(ch) {
    return ch.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  }
  function readText() {
    var t = { s: "", node: [], off: [], len: [] };
    [reader.querySelector(".chapter-head h1"), reader.querySelector("article.text")].forEach(function (root) {
      if (!root) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: function (n) { return n.parentNode.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }
      });
      while (walker.nextNode()) {
        var node = walker.currentNode, v = node.nodeValue;
        for (var i = 0; i < v.length; i++) {
          var c = v[i], size = 1;
          var code = v.charCodeAt(i);
          if (code >= 0xd800 && code < 0xdc00 && i + 1 < v.length) { c = v.slice(i, i + 2); size = 2; }
          var f = fold(c);
          for (var k = 0; k < f.length; k++) {
            t.s += f[k]; t.node.push(node); t.off.push(i); t.len.push(size);
          }
          i += size - 1;
        }
      }
    });
    return t;
  }
  function rangeOf(a, b) {                  // letters a..b-1 of the page's text
    var r = document.createRange();
    r.setStart(text.node[a], text.off[a]);
    r.setEnd(text.node[b - 1], text.off[b - 1] + text.len[b - 1]);
    return r;
  }
  function boxOf(k) {                       // the box of the k-th letter
    var r = rangeOf(k, k + 1), rs = r.getClientRects();
    return rs.length ? rs[0] : r.getBoundingClientRect();
  }

  /* Each sentence found again, in order, as listen.py found it. */
  function place() {
    text = readText();
    var pos = 0, last = -1;
    cues = [];
    data.cues.forEach(function (c, n) {
      var key = c[3], i;
      if (c[0] !== last) {                 // where the next sentence follows it
        var nx = data.cues[n + 1], first;
        i = first = text.s.indexOf(key, pos);
        while (i >= 0 && nx && nx[0] === c[0]) {
          var j = text.s.indexOf(nx[3], i + key.length);
          if (j >= 0 && j <= i + c[4] + NEAR) break;
          i = text.s.indexOf(key, i + 1);
        }
        if (i < 0) i = first;
        last = c[0];
      }
      else {
        i = text.s.indexOf(key, pos);
        if (i > pos + WINDOW) i = -1;
      }
      var cue = { file: c[0], start: c[1], end: c[2], a: -1, b: -1 };
      if (i >= 0) {
        cue.a = i;
        cue.b = Math.min(text.s.length, i + c[4]);
        pos = i + c[5];
      }
      cues.push(cue);
    });
    reader.dataset.listenFound = cues.filter(function (c) { return c.a >= 0; }).length + " of " + cues.length;
    // a sentence ends where the next found one begins, at the latest
    var next = text.s.length;
    for (var j = cues.length - 1; j >= 0; j--) {
      if (cues[j].a < 0) continue;
      cues[j].b = Math.min(cues[j].b, next);
      next = cues[j].a;
    }
  }

  /* ---- the player ---- */
  function build() {
    bar = document.createElement("div");
    bar.className = "ra-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Listening");
    bar.innerHTML =
      '<button type="button" data-ra="prev" aria-label="Previous sentence">' + svg("prev") + "</button>" +
      '<button type="button" class="ra-play" data-ra="play" aria-label="Play">' + svg("play") + "</button>" +
      '<button type="button" data-ra="next" aria-label="Next sentence">' + svg("next") + "</button>" +
      '<button type="button" class="ra-rate" data-ra="rate" aria-label="Reading speed">1×</button>' +
      '<button type="button" class="ra-word" data-ra="back" hidden>Back to reading</button>' +
      '<button type="button" class="ra-word" data-ra="here" hidden>Read from here</button>' +
      '<span class="ra-msg" aria-live="polite" hidden></span>' +
      '<button type="button" data-ra="close" aria-label="Stop listening">' + svg("close") + "</button>";
    document.body.appendChild(bar);
    playBtn = bar.querySelector('[data-ra="play"]');
    rateBtn = bar.querySelector('[data-ra="rate"]');
    backBtn = bar.querySelector('[data-ra="back"]');
    hereBtn = bar.querySelector('[data-ra="here"]');
    msg = bar.querySelector(".ra-msg");
    bar.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-ra]");
      if (!b) return;
      var what = b.dataset.ra;
      if (what === "play") toggle();
      else if (what === "prev") step(-1);
      else if (what === "next") step(1);
      else if (what === "rate") setRate(RATES[(RATES.indexOf(audio.playbackRate) + 1) % RATES.length] || 1, true);
      else if (what === "back") follow(true);
      else if (what === "here") fromHere();
      else if (what === "close") close();
    });

    audio = new Audio();
    audio.preload = "auto";
    audio.addEventListener("play", paint);
    audio.addEventListener("pause", paint);
    audio.addEventListener("timeupdate", tick);
    audio.addEventListener("seeked", tick);
    audio.addEventListener("ended", ended);
    audio.addEventListener("error", function () {
      if (audio.getAttribute("src")) say("The recording could not be loaded.");
    });
    setRate(parseFloat(store(RATE)) || 1, false);

    if (navigator.mediaSession) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: data.title || reader.dataset.title, artist: "F. D. Maurice", album: data.book || "" });
      } catch (e) {}
      var on = function (action, fn) { try { navigator.mediaSession.setActionHandler(action, fn); } catch (e) {} };
      on("play", function () { play(); });
      on("pause", function () { audio.pause(); });
      on("previoustrack", function () { step(-1); });
      on("nexttrack", function () { step(1); });
      on("seekbackward", function () { seek(file, Math.max(0, audio.currentTime - 10)); });
      on("seekforward", function () { seek(file, audio.currentTime + 10); });
    }
  }
  function paint() {
    var playing = !audio.paused;
    playBtn.innerHTML = svg(playing ? "pause" : "play");
    playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
    playBtn.classList.toggle("ra-wait", waiting && !playing);
    if (playing) { waiting = false; say(""); loop(); }
  }
  function say(s) { msg.textContent = s; msg.hidden = !s; }
  function setRate(r, keep) {
    audio.playbackRate = r;
    audio.defaultPlaybackRate = r;
    rateBtn.textContent = String(r).replace(/^0\./, ".") + "×";
    if (keep) store(RATE, String(r));
  }
  function play() {
    var p = audio.play();
    if (p && p.catch) p.catch(function (e) {
      if (e && e.name === "NotAllowedError") { waiting = true; paint(); say("Tap ▶ to go on"); }
    });
  }
  function toggle() { if (audio.paused) play(); else audio.pause(); }

  /* Go to a time in one of the page's recordings. */
  function seek(f, t) {
    if (f !== file) {
      file = f;
      audio.src = data.files[f];
      var once = function () {
        audio.removeEventListener("loadedmetadata", once);
        audio.currentTime = t;
      };
      audio.addEventListener("loadedmetadata", once);
    } else {
      audio.currentTime = t;
    }
  }
  function seekCue(i, andPlay) {
    if (i < 0 || i >= cues.length) return;
    seek(cues[i].file, cues[i].start);
    show(i);
    if (andPlay) play();
  }
  function step(d) {
    var i = cur < 0 ? cueAt(audio.currentTime) : cur;
    if (d < 0 && cur >= 0 && audio.currentTime - cues[cur].start > 1.5) d = 0;   // first back to its start
    var j = i + d;
    while (j >= 0 && j < cues.length && cues[j].a < 0) j += d || 1;
    seekCue(Math.max(0, Math.min(cues.length - 1, j)), !audio.paused);
  }

  /* The sentence being read at time t of the current recording. */
  function cueAt(t) {
    var best = -1;
    for (var i = 0; i < cues.length; i++) {
      if (cues[i].file !== file) continue;
      if (cues[i].start <= t + 0.02) best = i; else break;
    }
    return best;
  }
  function show(i) {
    cur = i;
    if (!HL) return;
    var c = cues[i];
    if (c && c.a >= 0) CSS.highlights.set("fdm-reading", new Highlight(widen(rangeOf(c.a, c.b))));
    else CSS.highlights.delete("fdm-reading");
  }
  function widen(r) {                       // with the marks that open and close the sentence: “…”.
    var mark = /[^\s\p{L}\p{N}]/u, n = r.startContainer, k = r.startOffset;
    while (k > 0 && mark.test(n.nodeValue[k - 1])) k--;
    r.setStart(n, k);
    n = r.endContainer; k = r.endOffset;
    while (k < n.nodeValue.length && mark.test(n.nodeValue[k])) k++;
    r.setEnd(n, k);
    return r;
  }

  var raf = 0;
  function loop() {
    if (raf) return;
    var frame = function () {
      raf = 0;
      if (!open || audio.paused) return;
      tick();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  function tick() {
    if (!open || file < 0) return;
    var t = audio.currentTime, i = cueAt(t);
    if (i !== cur) show(i);
    var now = Date.now();
    if (following && now - lastFollow > 250) { lastFollow = now; keepUp(t); }
    // the page's text read to its end: on to the next page
    var lastCue = cues[cues.length - 1];
    if (!audio.paused && lastCue && file === lastCue.file && t > lastCue.end + 0.4) nextPage();
  }
  function ended() {
    if (file + 1 < data.files.length) {
      var first = -1;
      for (var i = 0; i < cues.length; i++) if (cues[i].file === file + 1) { first = i; break; }
      seek(file + 1, first >= 0 ? Math.max(0, cues[first].start - 0.05) : 0);
      play();
    } else nextPage();
  }

  /* ---- keeping the text up with the reading ---- */
  function readingBox(t) {                 // where the voice is: a letter of the sentence, by time
    var c = cues[cur];
    if (!c || c.a < 0) return null;
    var f = c.end > c.start ? Math.max(0, Math.min(1, (t - c.start) / (c.end - c.start))) : 0;
    return boxOf(Math.min(c.b - 1, c.a + Math.floor(f * (c.b - c.a))));
  }
  function pages() { return window.fdmPages && window.fdmPages.on() ? window.fdmPages : null; }
  function keepUp(t) {
    var box = readingBox(t);
    if (!box) return;
    var pv = pages();
    if (pv) {
      var n = pv.pageOf(box);
      if (n !== pv.page()) pv.show(n);
      shownPage = pv.page();
    } else {
      var top = document.querySelector(".reader-bar").getBoundingClientRect().bottom;
      var bottom = (bar ? bar.getBoundingClientRect().top : innerHeight) - 24;
      if (box.top < top + 8 || box.bottom > bottom) {
        quietUntil = Date.now() + 1200;
        scrollTo({ top: scrollY + box.top - top - (bottom - top) * 0.3, behavior: "smooth" });
      }
    }
  }
  function follow(on) {
    following = on;
    backBtn.hidden = on;
    hereBtn.hidden = on;
    bar.classList.toggle("ra-away", !on);
    if (on) { lastFollow = 0; keepUp(audio.currentTime); }
  }
  function moved() {                       // the reader moved the text by hand
    if (open && following && !audio.paused) follow(false);
  }
  addEventListener("scroll", function () { if (!pages() && Date.now() > quietUntil) moved(); }, { passive: true });
  addEventListener("wheel", moved, { passive: true });
  addEventListener("keydown", function (ev) {
    if (/^(Arrow|Page|Home|End| )/.test(ev.key) && !(ev.target.closest && ev.target.closest(".ra-bar"))) setTimeout(function () {
      var pv = pages();
      if (!pv || pv.page() !== shownPage) moved();
    }, 50);
  });
  reader.addEventListener("touchend", function () {
    setTimeout(function () {
      var pv = pages();
      if (pv && pv.page() !== shownPage) moved();
    }, 50);
  });
  reader.addEventListener("click", function () {
    setTimeout(function () {
      var pv = pages();
      if (pv && pv.page() !== shownPage) moved();
    }, 50);
  });

  /* The first sentence at or past the top of what is shown. */
  function firstShown() {
    var pv = pages(), top = document.querySelector(".reader-bar").getBoundingClientRect().bottom;
    for (var i = 0; i < cues.length; i++) {
      if (cues[i].a < 0) continue;
      var box = boxOf(cues[i].a);
      if (pv ? pv.pageOf(box) >= pv.page() : box.bottom > top) return i;
    }
    return 0;
  }
  function fromHere() {
    var i = firstShown();
    seekCue(i, true);
    follow(true);
  }

  /* ---- the next page ---- */
  function nextPage() {
    if (leaving) return;
    leaving = true;
    var link = document.querySelector('.pager a[rel="next"]');
    if (!link) { audio.pause(); leaving = false; return; }
    try {
      sessionStorage.setItem(RESUME, JSON.stringify({
        href: link.href.split("#")[0], file: data.files[file], t: audio.currentTime, at: Date.now()
      }));
    } catch (e) {}
    location.href = link.href;
  }

  /* ---- opening and closing ---- */
  function load() {
    if (!loading) loading = fetch(reader.dataset.listen).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (d) { data = d; place(); build(); });
    return loading;
  }
  function start(resume) {
    load().then(function () {
      open = true;
      bar.hidden = false;
      document.body.classList.add("ra");
      btn.setAttribute("aria-pressed", "true");
      if (window.fdmPages) window.fdmPages.relayout();
      follow(true);
      var f = resume ? data.files.indexOf(resume.file) : -1;
      if (f >= 0) {
        seek(f, resume.t);
        file = f;
        show(cueAt(resume.t));
      } else {
        seekCue(resume ? 0 : firstShown(), false);
      }
      play();
    }).catch(function () {
      btn.disabled = true;
      btn.title = "The reading could not be loaded";
    });
  }
  function close() {
    open = false;
    audio.pause();
    if (HL) CSS.highlights.delete("fdm-reading");
    bar.hidden = true;
    document.body.classList.remove("ra");
    btn.setAttribute("aria-pressed", "false");
    if (window.fdmPages) window.fdmPages.relayout();
  }
  btn.addEventListener("click", function () {
    if (open) close(); else start(null);
  });

  // Carried on from the page before.
  var resume = null;
  try {
    resume = JSON.parse(sessionStorage.getItem(RESUME) || "null");
    sessionStorage.removeItem(RESUME);
  } catch (e) {}
  if (resume && resume.href === location.href.split("#")[0] && Date.now() - resume.at < 60000) {
    // after page view has laid out the pages
    setTimeout(function () { start(resume); }, 60);
  }
})();
