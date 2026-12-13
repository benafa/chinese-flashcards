/* Topics: every word and pattern grouped by theme across all lessons, pinyin first.
   Data lives in topics.js (built by tools/build_topics.py); sound goes through the same player, voice, Slow and Mute.
   Phrases and words are tiles in columns; the switch turns them into flashcards right on the page */
const TP = window.TOPICS || [];
const TILE_MODES = [["list", "List"], ["py", "Pinyin → English"], ["en", "English → Pinyin"]];
let topicOpen = null, topicCards = null, tileMode = "list";

// Word cards by Chinese, built once the card set is complete
function cardsByZh() {
  if (!topicCards) topicCards = new Map(WORDS.map(c => [c[0], c]));
  return topicCards;
}
const topicWords = t => t.groups.flatMap(g => g.words).map(z => cardsByZh().get(z)).filter(Boolean);

// One tile: in list mode everything shows; as a flashcard only the front shows until tapped
function tileHTML(x, attrs) {
  const py = `<span class="pybig">${esc(x.py)}</span><span class="zhsmall">${esc(x.zh)}</span>`;
  const en = `<span class="note">${esc(x.en)}</span>`;
  const front = tileMode === "en" ? en : py, back = tileMode === "en" ? py : en;
  return `<button class="tile${tileMode === "list" ? " open" : ""}" type="button" ${attrs} aria-label="${esc(x.py)}">
    <span class="front">${tileMode === "list" ? py + en : front}</span>${tileMode === "list" ? "" : `<span class="back">${back}</span>`}</button>`;
}

function renderTopics() {
  const v = $("view-topics");
  const t = TP[topicOpen];
  if (!t) {
    v.innerHTML = `<p class="famintro">Everything from your lessons, grouped by topic. Each word lives in one place.</p><div class="ulist">` +
      TP.map((x, i) => `<button class="ubtn" type="button" data-topic="${i}"><b>${i + 1}</b><span><strong>${esc(x.title)}</strong><small>${topicWords(x).length} words · ${x.patterns.length} phrases</small></span></button>`).join("") + `</div>`;
    return;
  }
  const words = topicWords(t);
  v.innerHTML = `<button class="linkbtn" type="button" data-topic="">← All topics</button>
    <div class="unit-head"><h2>${esc(t.title)}</h2><p>${inline(t.blurb)}</p></div>
    <div class="tilebar"><div class="seg" role="group" aria-label="Show as">${TILE_MODES.map(([k, l]) =>
      `<button type="button" data-tilemode="${k}" aria-pressed="${tileMode === k}">${l}</button>`).join("")}</div>
      <p class="hint">${tileMode === "list" ? "Tap any tile to hear it." : "Say it, then tap the card to check."}</p></div>
    ${t.groups.map(g => `<section class="sec"><h3>${esc(g.name)}</h3><div class="tiles">${g.words.map(z => cardsByZh().get(z)).filter(Boolean).map(c =>
      tileHTML({ py: c[1], zh: c[0], en: c[2] }, `data-topicword="${esc(c[0])}"`)).join("")}</div></section>`).join("")}
    <section class="sec"><h3>Phrases</h3><div class="tiles wide">${t.patterns.map((p, i) => tileHTML(p, `data-phrase="${i}"`)).join("")}</div></section>
    <section class="sec"><h3>Tips</h3>${t.tips.map(h => `<p>${inline(h)}</p>`).join("")}</section>
    <section class="sec"><h3>Quiz</h3><p class="hint testhow">Say each one in Chinese, then check.</p><div class="rows testrows">${t.quiz.map(q =>
      `<div class="rowitem"><button class="reveal" type="button" aria-expanded="false"><span>${esc(q.q)}</span><em>Show</em></button><div hidden><button class="tile open quizans" type="button" data-quiz="${esc(q.a)}" data-quizzh="${esc(q.zh)}"><span class="front"><span class="pybig">${esc(q.py)}</span><span class="zhsmall">${esc(q.zh)}</span></span></button><div class="tmark"><button class="btn again" type="button" data-mark="0" data-zh="${esc(q.zh)}">Again</button><button class="btn got" type="button" data-mark="1" data-zh="${esc(q.zh)}">Got it</button></div></div></div>`).join("")}</div>
      <p class="testscore" hidden></p></section>
    <button class="btn got famgo" type="button" data-topicpractise>Practise these ${words.length} words</button>`;
}

function openTopic(i) {
  stopAudio();
  topicOpen = i;
  try { localStorage.setItem("topic", i === null ? "" : i); } catch (e) {}
  renderTopics();
  window.scrollTo(0, 0);
}

$("view-topics").addEventListener("click", e => {
  const el = e.target.closest("[data-topic],[data-tilemode],[data-phrase],[data-topicword],[data-quiz],[data-topicpractise]");
  if (!el) return;
  if (el.dataset.topic !== undefined) return openTopic(el.dataset.topic === "" ? null : Number(el.dataset.topic));
  if (el.dataset.tilemode) {
    tileMode = el.dataset.tilemode;
    try { localStorage.setItem("tileMode", tileMode); } catch (e) {}
    return renderTopics();
  }
  const t = TP[topicOpen];
  if (el.hasAttribute("data-topicpractise")) { start(topicWords(t)); setTab("cards"); return; }
  // A flashcard tile turns over on tap and back again on the next tap; it plays its sound as it opens
  if (el.classList.contains("tile") && tileMode !== "list" && !el.classList.contains("quizans")) {
    if (el.classList.toggle("open") === false) return;
  }
  if (state.muted) return nudgeMute();
  if (el.dataset.phrase !== undefined) { const p = t.patterns[Number(el.dataset.phrase)]; return playClip(p.a, p.zh, el); }
  if (el.dataset.quiz) return playClip(el.dataset.quiz, el.dataset.quizzh, el);
  playCard(cardsByZh().get(el.dataset.topicword));
});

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
