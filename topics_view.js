/* Topics: every word and pattern grouped by theme across all lessons, pinyin first.
   Data lives in topics.js (built by tools/build_topics.py); sound goes through the same player, voice, Slow and Mute */
const TP = window.TOPICS || [];
let topicOpen = null, topicCards = null;

// Word cards by Chinese, built once the card set is complete
function cardsByZh() {
  if (!topicCards) topicCards = new Map(WORDS.map(c => [c[0], c]));
  return topicCards;
}
const topicWords = t => t.groups.flatMap(g => g.words).map(z => cardsByZh().get(z)).filter(Boolean);

function lineHTML(x) {
  return `<button class="say pyfirst" type="button" data-a="${x.a}" data-zh="${esc(x.zh)}" aria-label="Play ${esc(x.zh)}">
    <span class="tx"><span class="pybig">${esc(x.py)}</span><span class="zhsmall">${esc(x.zh)}</span>
    <span class="note">${esc(x.en)}</span>${x.pat ? `<span class="pat">${esc(x.pat)}</span>` : ""}</span><span class="ic">${ICON_SAY}</span></button>`;
}

function renderTopics() {
  const v = $("view-topics");
  const t = TP[topicOpen];
  if (!t) {
    v.innerHTML = `<p class="famintro">Everything from your lessons, grouped by topic. Each word lives in one place.</p><div class="ulist">` +
      TP.map((x, i) => `<button class="ubtn" type="button" data-topic="${i}"><b>${i + 1}</b><span><strong>${esc(x.title)}</strong><small>${topicWords(x).length} words · ${x.patterns.length} patterns</small></span></button>`).join("") + `</div>`;
    return;
  }
  const words = topicWords(t);
  v.innerHTML = `<button class="linkbtn" type="button" data-topic="">← All topics</button>
    <div class="unit-head"><h2>${esc(t.title)}</h2><p>${inline(t.blurb)}</p></div>
    <section class="sec"><h3>Patterns</h3><div class="rows">${t.patterns.map(p => `<div class="rowitem">${lineHTML(p)}</div>`).join("")}</div>
      ${t.tips.map(h => `<p>${inline(h)}</p>`).join("")}</section>
    ${t.groups.map(g => `<section class="sec"><h3>${esc(g.name)}</h3><div class="rows">${g.words.map(z => cardsByZh().get(z)).filter(Boolean).map(c =>
      `<div class="rowitem"><button class="say pyfirst" type="button" data-topicword="${esc(c[0])}" aria-label="Play ${esc(c[0])}"><span class="tx"><span class="pybig">${esc(c[1])}</span><span class="zhsmall">${esc(c[0])}</span><span class="note">${esc(c[2])}</span></span><span class="ic">${ICON_SAY}</span></button></div>`).join("")}</div></section>`).join("")}
    <section class="sec"><h3>Quiz</h3><p class="hint testhow">Say each one in Chinese, then check.</p><div class="rows testrows">${t.quiz.map(q =>
      `<div class="rowitem"><button class="reveal" type="button" aria-expanded="false"><span>${esc(q.q)}</span><em>Show</em></button><div hidden>${lineHTML({ ...q, en: "" })}<div class="tmark"><button class="btn again" type="button" data-mark="0" data-zh="${esc(q.zh)}">Again</button><button class="btn got" type="button" data-mark="1" data-zh="${esc(q.zh)}">Got it</button></div></div></div>`).join("")}</div>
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
  const el = e.target.closest("[data-topic],[data-topicword],[data-topicpractise]");
  if (!el) return;
  if (el.dataset.topic !== undefined) return openTopic(el.dataset.topic === "" ? null : Number(el.dataset.topic));
  if (el.hasAttribute("data-topicpractise")) { start(topicWords(TP[topicOpen])); setTab("cards"); return; }
  if (state.muted) return nudgeMute();
  playCard(cardsByZh().get(el.dataset.topicword));
});

window.addEventListener("DOMContentLoaded", () => {
  try { const t = localStorage.getItem("topic"); topicOpen = t === null || t === "" ? null : Number(t); } catch (e) {}
  if (!TP[topicOpen]) topicOpen = null;
  renderTopics();
});
