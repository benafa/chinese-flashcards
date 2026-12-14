/* Topics: every word and pattern grouped by theme across all lessons, pinyin first.
   Data lives in topics.js (built by tools/build_topics.py); sound goes through the same player, voice, Slow and Mute.
   Phrases and words are tiles in columns; the switch turns them into flashcards right on the page,
   and each answer is recorded so the page shows what you know and what you missed */
const TP = window.TOPICS || [];
const TILE_MODES = [["list", "List"], ["py", "Pinyin → English"], ["en", "English → Pinyin"]];
let topicOpen = null, topicCards = null, tileMode = "list";

// Word cards by Chinese, built once the card set is complete
function cardsByZh() {
  if (!topicCards) topicCards = new Map(WORDS.map(c => [c[0], c]));
  return topicCards;
}
const topicWords = t => t.groups.flatMap(g => g.words).map(z => cardsByZh().get(z)).filter(Boolean);
// Phrases are recorded under their own key; a phrase that is also a sentence card shares that card's record
const phraseCard = p => SENTENCES.find(c => c[0] === p.zh) || Object.assign([p.zh], { kind: "p" });

// "right", "missed" or "new", from the latest answer anywhere in the app
function status(prog, c) {
  const r = prog[cardKey(c)];
  if (!r || r.last === undefined) return r && r.right ? "right" : "new";
  return r.last ? "right" : "missed";
}

function tally(prog, cards) {
  const n = { right: 0, missed: 0, new: 0 };
  cards.forEach(c => n[status(prog, c)]++);
  return n;
}

const STATUS_LABEL = { right: "Got it last time", missed: "Missed last time", new: "Not tried yet" };

// One tile: in list mode everything shows; as a flashcard only the front shows until tapped,
// then Got it / Missed record the answer
function tileHTML(x, attrs, st) {
  const py = `<span class="pybig">${esc(x.py)}</span><span class="zhsmall">${esc(x.zh)}</span>`;
  const en = `<span class="note">${esc(x.en)}</span>`;
  const front = tileMode === "en" ? en : py, back = tileMode === "en" ? py : en;
  const marks = tileMode === "list" ? "" :
    `<span class="tilemarks"><button type="button" class="tm miss" data-tilemark="0">Missed</button><button type="button" class="tm got" data-tilemark="1">Got it</button></span>`;
  return `<div class="tile st-${st}${tileMode === "list" ? " open" : ""}" role="button" tabindex="0" ${attrs} aria-label="${esc(x.py)}, ${STATUS_LABEL[st]}">
    <span class="dot" aria-hidden="true"></span>
    <span class="front">${tileMode === "list" ? py + en : front}</span>${tileMode === "list" ? "" : `<span class="back">${back}${marks}</span>`}</div>`;
}

function summaryHTML(n, missedCount) {
  return `<div class="known">
    <span class="kn right"><b>${n.right}</b> got it</span><span class="kn miss"><b>${n.missed}</b> missed</span><span class="kn new"><b>${n.new}</b> not tried</span>
  </div>${missedCount ? `<button class="btn again famgo" type="button" data-practisemissed>Practise the ${missedCount} I missed</button>` : ""}`;
}

function renderTopics() {
  const v = $("view-topics");
  const t = TP[topicOpen];
  const prog = loadProgress();
  if (!t) {
    v.innerHTML = `<p class="famintro">Everything from your lessons, grouped by topic. Each word lives in one place. The colours show what you got right and what you missed.</p><div class="ulist">` +
      TP.map((x, i) => {
        const n = tally(prog, [...topicWords(x), ...x.patterns.map(phraseCard)]);
        return `<button class="ubtn" type="button" data-topic="${i}"><b>${i + 1}</b><span><strong>${esc(x.title)}</strong><small>${topicWords(x).length} words · ${x.patterns.length} phrases</small>
          <span class="minibar" aria-label="${n.right} got it, ${n.missed} missed, ${n.new} not tried"><i class="r" style="flex:${n.right}"></i><i class="m" style="flex:${n.missed}"></i><i class="n" style="flex:${n.new}"></i></span></span></button>`;
      }).join("") + `</div>`;
    return;
  }
  const words = topicWords(t), phrases = t.patterns.map(phraseCard);
  const all = [...words, ...phrases];
  const missed = words.filter(c => status(prog, c) === "missed");
  v.innerHTML = `<button class="linkbtn" type="button" data-topic="">← All topics</button>
    <div class="unit-head"><h2>${esc(t.title)}</h2><p>${inline(t.blurb)}</p></div>
    ${summaryHTML(tally(prog, all), missed.length)}
    <div class="tilebar"><div class="seg" role="group" aria-label="Show as">${TILE_MODES.map(([k, l]) =>
      `<button type="button" data-tilemode="${k}" aria-pressed="${tileMode === k}">${l}</button>`).join("")}</div>
      <p class="hint">${tileMode === "list" ? "Tap any tile to hear it. Switch to a flashcard mode to test yourself." : "Say it, tap the card to check, then mark Got it or Missed."}</p></div>
    ${t.groups.map(g => `<section class="sec"><h3>${esc(g.name)}</h3><div class="tiles">${g.words.map(z => cardsByZh().get(z)).filter(Boolean).map(c =>
      tileHTML({ py: c[1], zh: c[0], en: c[2] }, `data-topicword="${esc(c[0])}"`, status(prog, c))).join("")}</div></section>`).join("")}
    <section class="sec"><h3>Phrases</h3><div class="tiles wide">${t.patterns.map((p, i) => tileHTML(p, `data-phrase="${i}"`, status(prog, phrases[i]))).join("")}</div></section>
    <section class="sec"><h3>Tips</h3>${t.tips.map(h => `<p>${inline(h)}</p>`).join("")}</section>
    <section class="sec"><h3>Quiz</h3><p class="hint testhow">Say each one in Chinese, then check.</p><div class="rows testrows">${t.quiz.map(q =>
      `<div class="rowitem"><button class="reveal" type="button" aria-expanded="false"><span>${esc(q.q)}</span><em>Show</em></button><div hidden><button class="tile open quizans" type="button" data-quiz="${esc(q.a)}" data-quizzh="${esc(q.zh)}"><span class="front"><span class="pybig">${esc(q.py)}</span><span class="zhsmall">${esc(q.zh)}</span></span></button><div class="tmark"><button class="btn again" type="button" data-mark="0" data-zh="${esc(q.zh)}">Again</button><button class="btn got" type="button" data-mark="1" data-zh="${esc(q.zh)}">Got it</button></div></div></div>`).join("")}</div>
      <p class="testscore" hidden></p></section>
    <button class="btn got famgo" type="button" data-topicpractise>Practise all ${words.length} words</button>`;
}

function openTopic(i) {
  stopAudio();
  topicOpen = i;
  try { localStorage.setItem("topic", i === null ? "" : i); } catch (e) {}
  renderTopics();
  window.scrollTo(0, 0);
}

// The card a tile stands for: a word card, or a phrase's record
function tileCard(el) {
  if (el.dataset.topicword) return cardsByZh().get(el.dataset.topicword);
  return phraseCard(TP[topicOpen].patterns[Number(el.dataset.phrase)]);
}

// Update one tile and the counts after an answer, without moving the page
function refreshAfterMark(el) {
  const prog = loadProgress(), st = status(prog, tileCard(el));
  el.classList.remove("st-right", "st-missed", "st-new", "open");
  el.classList.add("st-" + st);
  const t = TP[topicOpen], words = topicWords(t);
  const box = $("view-topics").querySelector(".known");
  const missed = words.filter(c => status(prog, c) === "missed").length;
  const old = box.nextElementSibling && box.nextElementSibling.hasAttribute("data-practisemissed") ? box.nextElementSibling : null;
  if (old) old.remove();
  box.outerHTML = summaryHTML(tally(prog, [...words, ...t.patterns.map(phraseCard)]), missed);
}

$("view-topics").addEventListener("click", e => {
  const el = e.target.closest("[data-topic],[data-tilemode],[data-tilemark],[data-phrase],[data-topicword],[data-quiz],[data-topicpractise],[data-practisemissed]");
  if (!el) return;
  if (el.dataset.topic !== undefined) return openTopic(el.dataset.topic === "" ? null : Number(el.dataset.topic));
  if (el.dataset.tilemode) {
    tileMode = el.dataset.tilemode;
    try { localStorage.setItem("tileMode", tileMode); } catch (e) {}
    return renderTopics();
  }
  const t = TP[topicOpen];
  if (el.hasAttribute("data-topicpractise")) { start(topicWords(t)); setTab("cards"); return; }
  if (el.hasAttribute("data-practisemissed")) {
    const prog = loadProgress();
    start(topicWords(t).filter(c => status(prog, c) === "missed"));
    setTab("cards");
    return;
  }
  if (el.dataset.tilemark !== undefined) {
    const tile = el.closest(".tile");
    record(tileCard(tile), el.dataset.tilemark === "1");
    return refreshAfterMark(tile);
  }
  // A flashcard tile turns over on tap and back again on the next tap; it plays its sound as it opens
  if (el.classList.contains("tile") && tileMode !== "list" && !el.classList.contains("quizans")) {
    if (el.classList.toggle("open") === false) return;
  }
  if (state.muted) return nudgeMute();
  if (el.dataset.phrase !== undefined) { const p = t.patterns[Number(el.dataset.phrase)]; return playClip(p.a, p.zh, el); }
  if (el.dataset.quiz) return playClip(el.dataset.quiz, el.dataset.quizzh, el);
  playCard(cardsByZh().get(el.dataset.topicword));
});
// Tiles are not buttons (they hold the Got it / Missed buttons), so Enter and Space work them by hand
$("view-topics").addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("tile")) { e.preventDefault(); e.target.click(); }
});
// Answers given elsewhere (Cards, the quiz) show up when you come back to Topics
$("tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.tab === "topics") renderTopics(); });

window.addEventListener("DOMContentLoaded", () => {
  try {
    const t = localStorage.getItem("topic");
    topicOpen = t === null || t === "" ? null : Number(t);
    const m = localStorage.getItem("tileMode");
    if (TILE_MODES.some(x => x[0] === m)) tileMode = m;
  } catch (e) {}
  if (!TP[topicOpen]) topicOpen = null;
  renderTopics();
});
