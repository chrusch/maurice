/* F. D. Maurice — small enhancements. The site works without any of this. */
(function () {
  "use strict";
  var doc = document.documentElement;

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) { return null; }
  }

  /* ---- light / dark ---- */
  document.querySelectorAll('[data-action="theme"]').forEach(function (btn) {
    btn.addEventListener("click", function () {
      var dark = doc.dataset.theme
        ? doc.dataset.theme === "dark"
        : matchMedia("(prefers-color-scheme: dark)").matches;
      doc.dataset.theme = dark ? "light" : "dark";
      store("fdm-theme", doc.dataset.theme);
    });
  });

  /* ---- text size: steps 0-6 (see site.css); unset means the default ---- */
  var MAX_SIZE = 6;
  var sizeButtons = document.querySelectorAll('[data-action="size"]');
  function currentSize() {
    var n = parseInt(doc.dataset.size, 10);
    if (n >= 0 && n <= MAX_SIZE) return n;
    return matchMedia("(max-width: 40rem)").matches ? 1 : 2;
  }
  function markSizeLimits() {
    var n = currentSize();
    sizeButtons.forEach(function (b) {
      b.disabled = Number(b.dataset.step) < 0 ? n === 0 : n === MAX_SIZE;
    });
  }
  sizeButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      doc.dataset.size = String(Math.max(0, Math.min(MAX_SIZE, currentSize() + Number(btn.dataset.step))));
      store("fdm-size", doc.dataset.size);
      markSizeLimits();
    });
  });
  markSizeLimits();

  /* ---- home: rotating quotation ---- */
  var quote = document.querySelector(".quote[data-quotes]");
  if (quote) {
    var quotes = JSON.parse(quote.dataset.quotes);
    var qi = Math.floor(Math.random() * quotes.length);
    var showQuote = function (q) {
      quote.querySelector("blockquote p").textContent = q.text;
      var a = quote.querySelector("cite a");
      a.textContent = q.book;
      a.href = q.href;
    };
    // Only change the quotation while it is on screen: quotations differ in
    // length, and a change out of sight would shift the page under the reader.
    var onScreen = function () {
      var r = quote.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight;
    };
    // Where the system asks for reduced motion the quotation still changes,
    // on the same schedule, but without the fade.
    var still = matchMedia("(prefers-reduced-motion: reduce)");
    var next = function () {
      qi = (qi + 1) % quotes.length;
      showQuote(quotes[qi]);
    };
    if (quotes.length > 1) {
      showQuote(quotes[qi]);
      setInterval(function () {
        if (!onScreen() || document.hidden) return;
        if (still.matches) return next();
        quote.classList.add("is-changing");
        setTimeout(function () {
          next();
          quote.classList.remove("is-changing");
        }, 500);
      }, 42000);
    }
  }

  /* ---- book page: "continue where you left off" ---- */
  var resume = document.querySelector("[data-resume]");
  if (resume) {
    try {
      var last = JSON.parse(store("fdm-last:" + resume.dataset.resume) || "null");
      if (last && last.href) {
        var a = resume.querySelector("a");
        a.href = last.href;
        a.textContent = last.title;
        resume.hidden = false;
      }
    } catch (e) {}
  }

  /* ---- Index of Quotations: a verse's words from its number; one group of
     books only (?in=sermons); every verse shown; a search of the verses (?q=) ---- */
  var qMenu = document.getElementById("q-in");
  if (qMenu) {
    var qFind = document.getElementById("q-find"), qAll = document.getElementById("q-all");
    var qCount = document.getElementById("q-count");
    var fold = function (s) {
      return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’‘]/g, "'");
    };
    var reEsc = function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };
    var rows = Array.prototype.map.call(document.querySelectorAll(".text-row"), function (r) {
      var verse = r.querySelector(".verse");
      return { el: r, verse: verse, html: verse.innerHTML, button: r.querySelector(".vref"), open: false,
               words: fold(r.closest(".text-book").querySelector("h2").textContent + " " +
                           r.querySelector("dt").textContent + " " + verse.textContent) };
    });
    var marked = function (el, re) {             // the words searched for, marked in the verse
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(function (node) {
        if (!re.test(node.nodeValue)) return;
        re.lastIndex = 0;
        var frag = document.createDocumentFragment();
        node.nodeValue.split(re).forEach(function (part, i) {
          if (i % 2) { var m = document.createElement("mark"); m.textContent = part; frag.appendChild(m); }
          else if (part) frag.appendChild(document.createTextNode(part));
        });
        node.parentNode.replaceChild(frag, node);
      });
    };
    var showQuotations = function () {
      var kind = qMenu.value, q = qFind.value.trim(), shown = 0;
      var terms = (q.match(/"[^"]+"|[^\s"]+/g) || []).map(function (t) { return fold(t.replace(/"/g, "")); })
        .filter(Boolean);
      var tests = terms.map(function (t) { return new RegExp("(^|[^a-z0-9])" + reEsc(t)); });
      var mark = terms.length && new RegExp("(" + terms.map(reEsc).join("|") + ")", "gi");
      rows.forEach(function (r) {
        r.el.querySelectorAll(".q").forEach(function (p) { p.hidden = !!kind && p.dataset.kind !== kind; });
        r.el.hidden = !r.el.querySelector(".q:not([hidden])") || !tests.every(function (t) { return t.test(r.words); });
        var open = !r.el.hidden && (qAll.checked || terms.length > 0 || r.open);
        r.verse.innerHTML = r.html;
        if (open && mark) marked(r.verse, mark);
        r.verse.hidden = !open;
        r.button.setAttribute("aria-expanded", open);
        if (!r.el.hidden) shown++;
      });
      document.querySelectorAll(".text-book").forEach(function (b) {
        b.hidden = !b.querySelector(".text-row:not([hidden])");
        var link = document.querySelector('.brief-toc a[href="#' + b.id + '"]');
        if (link) link.hidden = b.hidden;
      });
      qCount.hidden = !(kind || terms.length);
      qCount.textContent = shown ? shown + (shown === 1 ? " passage" : " passages") : "Nothing found.";
      var params = new URLSearchParams();
      if (q) params.set("q", q);
      if (kind) params.set("in", kind);
      history.replaceState(null, "", (params.toString() ? "?" + params : location.pathname) + location.hash);
    };
    rows.forEach(function (r) {
      r.button.addEventListener("click", function () {
        r.open = r.verse.hidden;
        r.verse.hidden = !r.open;
        r.button.setAttribute("aria-expanded", r.open);
      });
    });
    var given = new URLSearchParams(location.search);
    if (given.get("in") && qMenu.querySelector('option[value="' + given.get("in") + '"]')) qMenu.value = given.get("in");
    if (given.get("q")) qFind.value = given.get("q");
    var typing;
    qFind.addEventListener("input", function () { clearTimeout(typing); typing = setTimeout(showQuotations, 250); });
    qMenu.addEventListener("change", showQuotations);
    qAll.addEventListener("change", showQuotations);
    qFind.form.addEventListener("submit", function (ev) { ev.preventDefault(); showQuotations(); });
    if (qMenu.value || qFind.value) showQuotations();
  }

  /* ---- Index of Texts: a text's words from its reference; all of them (#t-all) ---- */
  var allTexts = document.getElementById("t-all");
  if (allTexts) {
    var refs = document.querySelectorAll(".vref");
    var showText = function (b, open) {
      document.getElementById(b.getAttribute("aria-controls")).hidden = !open;
      b.setAttribute("aria-expanded", open);
    };
    refs.forEach(function (b) {
      b.addEventListener("click", function () { showText(b, b.getAttribute("aria-expanded") !== "true"); });
    });
    allTexts.addEventListener("change", function () {
      refs.forEach(function (b) { showText(b, allTexts.checked); });
    });
  }

  var reader = document.querySelector("main.reader");
  if (!reader) return;

  /* ---- remember the page being read ---- */
  store("fdm-last:" + reader.dataset.book, JSON.stringify({
    href: reader.dataset.page,
    title: reader.dataset.title + (reader.classList.contains("is-modern") ? " (modern English)" : "")
  }));

  /* ---- contents drawer ---- */
  var drawer = document.getElementById("drawer");
  var scrim = document.querySelector(".scrim");
  var opener = document.querySelector('[data-action="drawer"]');
  function setDrawer(open) {
    if (open) {
      drawer.hidden = false;
      scrim.hidden = false;
      requestAnimationFrame(function () { drawer.classList.add("open"); });
      var cur = drawer.querySelector(".current");
      if (cur) cur.scrollIntoView({ block: "center" });
      drawer.querySelector("a, button").focus({ preventScroll: true });
    } else {
      drawer.classList.remove("open");
      scrim.hidden = true;
      setTimeout(function () { if (!drawer.classList.contains("open")) drawer.hidden = true; }, 250);
    }
    opener.setAttribute("aria-expanded", String(open));
  }
  opener.addEventListener("click", function () { setDrawer(!drawer.classList.contains("open")); });
  document.querySelectorAll('[data-action="drawer-close"]').forEach(function (el) {
    el.addEventListener("click", function () { setDrawer(false); opener.focus(); });
  });

  /* ---- reading progress ---- */
  var bar = document.querySelector(".progress span");
  var ticking = false;
  function progress() {
    var max = doc.scrollHeight - doc.clientHeight;
    bar.style.transform = "scaleX(" + (max > 0 ? Math.min(1, doc.scrollTop / max) : 1) + ")";
    ticking = false;
  }
  addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(progress); }
  }, { passive: true });
  progress();

  /* ---- keyboard: ← → between pages, Esc closes things ---- */
  addEventListener("keydown", function (ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
    if (ev.target.closest && ev.target.closest("input, textarea, select, [contenteditable]")) return;
    if (ev.key === "Escape") { setDrawer(false); closeNote(); return; }
    if (paged && pvKey(ev)) return;
    var rel = ev.key === "ArrowLeft" ? "prev" : ev.key === "ArrowRight" ? "next" : null;
    var link = rel && document.querySelector('.pager a[rel="' + rel + '"]');
    if (link) location.href = link.href;
  });

  /* ---- "Report a mistake": bring along the words the reader selected ---- */
  var report = document.querySelector(".report-link");
  if (report) {
    report.addEventListener("click", function () {
      var sel = window.getSelection();
      var text = sel ? String(sel).trim().replace(/\s+/g, " ").slice(0, 600) : "";
      if (!text) return;
      var node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
      var para = node && node.closest && node.closest(".text p[id], .text li[id]");
      var url = new URL(report.href, location.href);
      url.searchParams.set("quote", text);
      if (para) url.searchParams.set("url", url.searchParams.get("url").split("#")[0] + "#" + para.id);
      report.href = url.toString();
    });
  }

  /* ---- paragraph links (¶ in the margin) ---- */
  document.querySelectorAll(".text > p[id]").forEach(function (p) {
    var a = document.createElement("a");
    a.className = "pl";
    a.href = "#" + p.id;
    a.textContent = "¶";
    a.setAttribute("aria-label", "Link to this paragraph");
    p.insertBefore(a, p.firstChild);
  });

  /* ---- footnotes as pop-ups; and the translations (text.translations):
     a foreign word with a dotted underline shows its gloss, a † its note ---- */
  var pop = null;
  function closeNote() { if (pop) { pop.remove(); pop = null; } }
  function showPop(anchor, html, extra) {
    closeNote();
    pop = document.createElement("div");
    pop.className = "note-pop" + (extra ? " " + extra : "");
    pop.setAttribute("role", "note");
    pop.innerHTML = html;
    pop.querySelectorAll(".footnote-back, .tr-back").forEach(function (b) { b.remove(); });
    document.body.appendChild(pop);
    var r = anchor.getBoundingClientRect();
    var w = pop.offsetWidth;
    var left = Math.max(16, Math.min(r.left + scrollX - w / 2, scrollX + doc.clientWidth - w - 16));
    pop.style.left = left + "px";
    var top = r.bottom + scrollY + 8;            // in page view, above the word when there is no room below it
    if (paged && r.bottom + 8 + pop.offsetHeight > innerHeight - 40 && r.top - 8 - pop.offsetHeight > 0)
      top = r.top + scrollY - 8 - pop.offsetHeight;
    pop.style.top = top + "px";
  }
  function esc(t) { var d = document.createElement("div"); d.textContent = t; return d.innerHTML; }
  document.querySelectorAll(".text .tr[title]").forEach(function (t) {
    t.removeAttribute("title");               // the pop-up says it instead (the title is for readers without script)
    t.setAttribute("role", "button");
  });
  function openGloss(tr) {
    var g = tr.querySelector(".gloss");
    var html = g ? g.innerHTML.trim().replace(/^\[/, "").replace(/\]$/, "") : esc(tr.getAttribute("data-gloss"));
    showPop(tr, '<p><span class="pop-label">Translation</span> ' + html + "</p>", "gloss-pop");
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest(".text .tr");
    if (t) {
      if (pop && pop.classList.contains("gloss-pop") && pop.dataset.for === t.dataset.gloss) { closeNote(); return; }
      openGloss(t);
      pop.dataset.for = t.dataset.gloss;
      return;
    }
    var ref = ev.target.closest && ev.target.closest("a.footnote-ref, a.tr-ref");
    if (!ref) {
      if (pop && !pop.contains(ev.target)) closeNote();
      return;
    }
    var note = document.getElementById(ref.getAttribute("href").slice(1));
    if (!note) return;
    ev.preventDefault();
    showPop(ref, note.innerHTML);
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") { closeNote(); return; }
    var t = document.activeElement;
    if ((ev.key === "Enter" || ev.key === " ") && t && t.classList && t.classList.contains("tr")) {
      ev.preventDefault();
      openGloss(t);
    }
  });

  /* ---- mark the words quoted from the Bible (?quote=…, from the Index of
     Quotations) in the linked paragraph. Words are reckoned as
     tools/quotations.py reckons them, SPELLING and all. ---- */
  var quote = new URLSearchParams(location.search).get("quote");
  var quoted = location.hash && document.getElementById(location.hash.slice(1));
  if (quote && quoted) {
    var SPELLING = { neighbor: "neighbour", neighbors: "neighbours", honor: "honour", labor: "labour",
      labored: "laboured", savior: "saviour", favor: "favour", color: "colour", shew: "show", shewed: "showed",
      shewn: "shown", shewing: "showing", sheweth: "showeth", oh: "o" };
    var walker = document.createTreeWalker(quoted, NodeFilter.SHOW_TEXT, {   // not the editor's glosses
      acceptNode: function (n) { return n.parentNode.closest(".gloss") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }
    }), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    var folded = "", from = [];                 // the paragraph folded, and where each of its letters came from
    nodes.forEach(function (node, n) {
      for (var i = 0; i < node.nodeValue.length; i++) {
        var f = node.nodeValue[i].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
          .replace("æ", "ae").replace("œ", "oe").replace(/[’‘]/, "'");
        for (var j = 0; j < f.length; j++) { folded += f[j]; from.push([n, i]); }
      }
    });
    var words = [], m, wordRe = /[a-z]+(?:'[a-z]+)?/g;
    while ((m = wordRe.exec(folded))) {
      var w = m[0].replace(/'s/g, "s");
      words.push({ w: SPELLING[w] || w, start: m.index, end: m.index + m[0].length });
    }
    var spans = nodes.map(function () { return []; });
    quote.split("|").forEach(function (part) {
      var want = part.trim().split(/\s+/).filter(Boolean);
      for (var i = 0; want.length && i + want.length <= words.length; i++) {
        if (!want.every(function (w, k) { return words[i + k].w === w; })) continue;
        var a = from[words[i].start], b = from[words[i + want.length - 1].end - 1];
        for (var n = a[0]; n <= b[0]; n++) {       // (not the spaces that only lay out the lines between)
          var t = nodes[n].nodeValue;
          var lo = n === a[0] ? a[1] : t.length - t.replace(/^\s+/, "").length;
          var hi = n === b[0] ? b[1] + 1 : t.replace(/\s+$/, "").length;
          if (lo < hi) spans[n].push([lo, hi]);
        }
      }
    });
    nodes.forEach(function (node, n) {
      if (!spans[n].length) return;
      var text = node.nodeValue, frag = document.createDocumentFragment(), pos = 0;
      spans[n].sort(function (x, y) { return x[0] - y[0]; }).forEach(function (sp) {
        var start = Math.max(sp[0], pos);
        if (start >= sp[1]) return;
        if (start > pos) frag.appendChild(document.createTextNode(text.slice(pos, start)));
        var mk = document.createElement("mark");
        mk.className = "quoted";
        mk.textContent = text.slice(start, sp[1]);
        frag.appendChild(mk);
        pos = sp[1];
      });
      if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
      node.parentNode.replaceChild(frag, node);
    });
  }

  /* ---- highlight search terms (?hl=…) in the linked paragraph ---- */
  var hl = new URLSearchParams(location.search).get("hl");
  var target = location.hash && document.getElementById(location.hash.slice(1));
  if (hl && target) {
    var terms = (hl.match(/"[^"]+"|\S+/g) || []).map(function (t) { return t.replace(/"/g, ""); }).filter(Boolean);
    if (terms.length) {
      var re = new RegExp("(" + terms.map(function (t) {
        return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }).join("|") + ")", "gi");
      var walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(function (node) {
        if (!re.test(node.nodeValue)) return;
        re.lastIndex = 0;
        var frag = document.createDocumentFragment();
        node.nodeValue.split(re).forEach(function (part, i) {
          if (i % 2) {
            var m = document.createElement("mark");
            m.textContent = part;
            frag.appendChild(m);
          } else if (part) {
            frag.appendChild(document.createTextNode(part));
          }
        });
        node.parentNode.replaceChild(frag, node);
      });
    }
  }

  /* ---- page view (the book button in the bar): the page set in pages that
     turn, as in an e-book reader. The text is laid out in columns exactly
     one window wide, in a box that does not scroll; a swipe, a tap at either
     side, or an arrow key moves the columns along by one window. Past the
     last page is the next chapter; before the first, the previous one,
     opened at its end. The place is kept as a block of text and a letter in
     it, so it survives turning the phone or changing the text size, and the
     last place in each book is remembered (fdm-pv:<book>). ---- */
  var pvBtn = document.querySelector('[data-action="pages"]');
  var paged = false;
  if (!pvBtn || !window.CSS || !CSS.supports("column-width", "1px")) return;
  var PV_BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, pre, td, th, dt, dd, figcaption, img, .line-block";
  var PV_KEY = "fdm-pv:" + reader.dataset.book;
  var PV_END = "fdm-pv-end";
  var pvStill = matchMedia("(prefers-reduced-motion: reduce)");
  var pvNotes = reader.classList.contains("has-margin-notes");
  var flow = null, pvFoot, pvCount, pvEnd;
  var pvPage = 0, pvPages = 1, pvStep = 1, pvAt = null, pvLeft0 = null, pvSaving, pvSwiped = 0, pvPointer = "", pvTimer;

  function pvBuild() {
    flow = document.createElement("div");
    flow.className = "flow";
    while (reader.firstChild) flow.appendChild(reader.firstChild);
    pvEnd = document.createElement("div");
    pvEnd.className = "pv-end";
    flow.appendChild(pvEnd);
    reader.appendChild(flow);
    pvFoot = document.createElement("div");
    pvFoot.className = "pv-foot";
    pvFoot.hidden = true;
    pvFoot.innerHTML = '<span class="pv-title"></span><span class="pv-count"></span>';
    pvFoot.firstChild.textContent = reader.dataset.title;
    pvCount = pvFoot.lastChild;
    document.body.appendChild(pvFoot);
  }

  /* Where things are. A page is one window's width of the flow; which page
     a box is on is reckoned from its middle, so that a hanging indent or a
     letter just outside the column still counts as on its page. */
  function pvLeft() { return flow.getBoundingClientRect().left; }
  function pvPageOf(r, left) { return Math.floor(((r.left + r.right) / 2 - left) / pvStep); }
  function pvText(block) {                 // the text nodes that are read, not the ¶ links or hidden glosses
    var walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) { return n.parentNode.closest(".pl, .gloss") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }
    }), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }
  function pvLetter(nodes, k) {            // the box of the k-th letter of these nodes (or the next one that has a box)
    var range = document.createRange();
    for (var i = 0; i < nodes.length; i++) {
      var len = nodes[i].nodeValue.length;
      if (k >= len) { k -= len; continue; }
      for (; k < len; k++) {
        range.setStart(nodes[i], k);
        range.setEnd(nodes[i], k + 1);
        var rs = range.getClientRects();
        if (rs.length && rs[0].width + rs[0].height > 0) return rs[0];
      }
      k = 0;
    }
    return null;
  }
  /* The first letter at or past a place: the block (its number among the
     page's blocks) and the letter in it. `past(box)` says whether a box is
     at or past the place. */
  function pvFirst(past) {
    var blocks = reader.querySelectorAll(PV_BLOCKS), range = document.createRange();
    for (var i = 0; i < blocks.length; i++) {
      var whole = blocks[i].getBoundingClientRect();   // a block wholly before the place, passed over cheaply
      if (!past({ left: whole.right - 1, right: whole.right - 1, top: whole.bottom, bottom: whole.bottom })) continue;
      range.selectNodeContents(blocks[i]);
      var rs = Array.prototype.slice.call(range.getClientRects()).filter(function (r) { return r.width + r.height > 0; });
      if (!rs.length) rs = [blocks[i].getBoundingClientRect()];
      if (!rs.some(past)) continue;
      if (rs.every(past)) return { n: i, off: 0 };
      var nodes = pvText(blocks[i]), total = 0;
      nodes.forEach(function (n) { total += n.nodeValue.length; });
      var lo = 0, hi = total;              // the first letter past the place, by halves
      while (lo < hi) {
        var mid = (lo + hi) >> 1, box = pvLetter(nodes, mid);
        if (!box || past(box)) hi = mid; else lo = mid + 1;
      }
      return { n: i, off: lo };
    }
    return null;
  }
  function pvBox(at) {                     // the box of a place pvFirst found
    var block = at && reader.querySelectorAll(PV_BLOCKS)[at.n];
    if (!block) return null;
    return (at.off && pvLetter(pvText(block), at.off)) || block.getClientRects()[0] || block.getBoundingClientRect();
  }
  function pvHere() {                      // the first letter on the page shown
    var left = pvLeft(), n = pvPage;
    return pvFirst(function (r) { return pvPageOf(r, left) >= n; });
  }
  function pvPageAt(at) {
    var box = pvBox(at);
    return box ? pvPageOf(box, pvLeft()) : 0;
  }

  /* The columns: as wide as the measure allows, one to a window, with the
     rest of the window's width for the margins and the gap between. */
  function pvLayout() {
    reader.style.top = document.querySelector(".reader-bar").getBoundingClientRect().bottom + "px";
    var rem = parseFloat(getComputedStyle(doc).fontSize);
    var cw = reader.clientWidth, ch = reader.clientHeight;
    var w = Math.floor(Math.min(cw - 2 * Math.round(rem * (cw < 560 ? 1.1 : 2)), rem * 43.75));
    var top = Math.round(rem * 1.2), bottom = Math.round(rem * .4);
    flow.style.width = flow.style.columnWidth = w + "px";
    flow.style.columnGap = (cw - w) + "px";
    flow.style.height = (ch - top - bottom) + "px";
    flow.style.margin = top + "px 0 0 " + Math.floor((cw - w) / 2) + "px";
    flow.style.setProperty("--pv-h", (ch - top - bottom) + "px");
    pvStep = cw;
    pvPages = Math.max(1, pvPageOf(pvEnd.getBoundingClientRect(), pvLeft()) + 1);
  }
  /* Show page n. The place (pvAt) is the first letter on it, unless the
     same place is being shown again after a new layout. */
  function pvShow(n, animate, at) {
    pvPage = Math.max(0, Math.min(pvPages - 1, n));
    flow.classList.toggle("pv-anim", !!animate && !pvStill.matches);
    flow.style.transform = "translateX(" + (-pvPage * pvStep) + "px)";
    pvCount.textContent = (pvPage + 1) + " of " + pvPages;
    bar.style.transform = "scaleX(" + (pvPages > 1 ? pvPage / (pvPages - 1) : 1) + ")";
    closeNote();
    pvAt = at || pvHere();
    clearTimeout(pvSaving);
    pvSaving = setTimeout(function () {
      if (paged && pvAt) store(PV_KEY, JSON.stringify({ page: reader.dataset.page, n: pvAt.n, off: pvAt.off }));
    }, 400);
  }
  /* A new layout (text size, window size, fonts arriving): the same place,
     wherever it now falls. By now the text has already moved, so the place
     is the one kept when the page was shown, not one read off the page. */
  function pvRelayout() {
    if (!paged) return;
    var atEnd = pvPages > 1 && pvPage === pvPages - 1;     // the end stays the end
    pvLayout();
    pvShow(atEnd ? pvPages - 1 : pvPageAt(pvAt), false, atEnd ? null : pvAt);
  }
  function pvTurn(d) {
    var n = pvPage + d;
    if (n >= 0 && n < pvPages) return pvShow(n, true);
    var link = document.querySelector('.pager a[rel="' + (d < 0 ? "prev" : "next") + '"]');
    if (!link) return pvShow(pvPage, true);
    if (d < 0) try { sessionStorage.setItem(PV_END, link.href); } catch (e) {}
    location.href = link.href;
  }
  function pvTarget() {                    // the page of the paragraph (or note, or printed page) in the address
    var t = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!t || !flow.contains(t)) return null;
    var r = t.getClientRects()[0] || t.getBoundingClientRect();
    return pvPageOf(r, pvLeft());
  }

  function pvEnter(onLoad) {
    var bar0 = document.querySelector(".reader-bar").getBoundingClientRect().bottom;
    var at = onLoad ? null                 // the first whole line; or, straight back, the place left
      : pvLeft0 && Math.abs(scrollY - pvLeft0.y) < 2 ? pvLeft0.at : pvFirst(function (r) { return r.top > bar0 - 4; });
    if (!flow) pvBuild();
    paged = true;
    scrollTo(0, 0);
    document.body.classList.add("pv");
    reader.classList.add("is-paged");
    if (pvNotes) reader.classList.remove("has-margin-notes");   // in page view the shoulder notes run in
    pvFoot.hidden = false;
    pvBtn.setAttribute("aria-pressed", "true");
    pvLayout();
    var n = 0, keep = null;
    if (onLoad) {
      var end = null, last = null;
      try { end = sessionStorage.getItem(PV_END); sessionStorage.removeItem(PV_END); } catch (e) {}
      try { last = JSON.parse(store(PV_KEY) || "null"); } catch (e) {}
      var t = pvTarget();
      if (t !== null) n = t;
      else if (end && end === location.href.split("#")[0]) n = pvPages - 1;
      else if (last && last.page === reader.dataset.page) n = pvPageAt(keep = { n: last.n, off: last.off });
    } else {
      n = pvPageAt(keep = at);
    }
    pvShow(n, false, keep);
  }
  function pvExit() {
    var at = pvAt;
    paged = false;
    clearTimeout(pvSaving);
    document.body.classList.remove("pv");
    reader.classList.remove("is-paged");
    if (pvNotes) reader.classList.add("has-margin-notes");
    reader.style.top = "";
    flow.style.cssText = "";
    flow.classList.remove("pv-anim");
    pvFoot.hidden = true;
    pvBtn.setAttribute("aria-pressed", "false");
    closeNote();
    var box = pvBox(at);
    if (box) scrollTo(0, scrollY + box.top - document.querySelector(".reader-bar").getBoundingClientRect().bottom - 16);
    pvLeft0 = { y: scrollY, at: at };
    progress();
  }

  pvBtn.hidden = false;
  pvBtn.addEventListener("click", function () {
    if (paged) { pvExit(); delete doc.dataset.view; store("fdm-view", ""); }
    else { doc.dataset.view = "pages"; store("fdm-view", "pages"); pvEnter(false); }
    document.dispatchEvent(new CustomEvent("fdm:view", { detail: { paged: paged } }));   // listen.js sets its tint again
  });

  /* Turning: a swipe that follows the finger; a tap, on the left third back
     and elsewhere on; a mouse's click only in the margins, so that clicking
     into the text to select it never turns the page. Taps on links, notes,
     glossed words and buttons are theirs; a tap while a note is open closes it. */
  var tx = null;
  reader.addEventListener("pointerdown", function (ev) { pvPointer = ev.pointerType; });
  reader.addEventListener("touchstart", function (ev) {
    tx = null;
    if (!paged || ev.touches.length > 1 || pop) return;
    if (window.visualViewport && visualViewport.scale > 1.01) return;   // zoomed in: the finger moves the view
    var sel = getSelection();
    if (sel && !sel.isCollapsed) return;
    tx = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: Date.now(), dx: 0, moving: false };
  }, { passive: true });
  reader.addEventListener("touchmove", function (ev) {
    if (!tx) return;
    if (ev.touches.length > 1) { tx = null; return pvShow(pvPage, true); }
    var dx = ev.touches[0].clientX - tx.x, dy = ev.touches[0].clientY - tx.y;
    if (!tx.moving) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      // up and down is not a turn; nor is a drag begun by a long press (selecting words)
      if (Date.now() - tx.t > 450) { tx = null; return; }
      if (Math.abs(dy) > Math.abs(dx)) tx.still = true;      // the page stays put, and nothing else moves either
      tx.moving = true;
      flow.classList.remove("pv-anim");
    }
    ev.preventDefault();
    if (tx.still) return;
    tx.dx = dx;
    var edge = (dx > 0 && pvPage === 0) || (dx < 0 && pvPage === pvPages - 1);
    flow.style.transform = "translateX(" + (-pvPage * pvStep + (edge ? dx / 3 : dx)) + "px)";
  }, { passive: false });
  function pvRelease() {
    if (!tx || !tx.moving) { tx = null; return; }
    var dx = tx.dx, flick = Math.abs(dx) > 30 && Date.now() - tx.t < 300;
    tx = null;
    pvSwiped = Date.now();
    if (Math.abs(dx) > pvStep / 5 || flick) pvTurn(dx < 0 ? 1 : -1);
    else pvShow(pvPage, true);
  }
  reader.addEventListener("touchend", pvRelease);
  reader.addEventListener("touchcancel", pvRelease);
  reader.addEventListener("click", function (ev) {
    if (!paged || ev.defaultPrevented || Date.now() - pvSwiped < 500 || pop) return;
    if (ev.target.closest("a, button, input, select, textarea, label, summary, audio, video, [role=button], [tabindex], .tr, .sc")) return;
    var sel = getSelection();
    if (sel && !sel.isCollapsed) return;
    var x = ev.clientX, margin = (pvStep - flow.offsetWidth) / 2;
    if (pvPointer === "mouse" && x > margin && x < pvStep - margin) return;
    pvTurn(x < pvStep / 3 ? -1 : 1);
  });
  function pvKey(ev) {
    var d = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1, " ": 1 }[ev.key];
    if (!d) return false;
    ev.preventDefault();
    pvTurn(d);
    return true;
  }

  /* Anything else that moves the box (the browser finding words, a link
     taking the focus) is taken back and made a turn to the page it showed. */
  reader.addEventListener("scroll", function () {
    if (!paged || !(reader.scrollLeft || reader.scrollTop)) return;
    var x = reader.scrollLeft;
    reader.scrollLeft = 0;
    reader.scrollTop = 0;
    pvShow(pvPage + Math.round(x / pvStep), false);
  });
  addEventListener("hashchange", function () {
    var t = paged && pvTarget();
    if (t !== null && t !== false) pvShow(t, false);
  });
  addEventListener("resize", function () { clearTimeout(pvTimer); pvTimer = setTimeout(pvRelayout, 150); });
  new MutationObserver(pvRelayout).observe(doc, { attributes: true, attributeFilter: ["data-size"] });
  reader.addEventListener("toggle", pvRelayout, true);       // a list of videos or recordings opened
  if (document.fonts) document.fonts.addEventListener("loadingdone", pvRelayout);

  /* For the read-along (listen.js): whether pages are shown, which, the
     page a box of the text is on, a turn to one, and a new layout when the
     player takes room at the foot of the window. */
  window.fdmPages = {
    on: function () { return paged; },
    page: function () { return pvPage; },
    pageOf: function (box) { return pvPageOf(box, pvLeft()); },
    show: function (n) { if (paged && n !== pvPage) pvShow(n, true); },
    relayout: pvRelayout
  };

  if (doc.dataset.view === "pages") pvEnter(true);
})();
