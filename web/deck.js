export function newDeck(content, lesson = null) {
  const scoped = { questions: content.questions.filter((q) => (q.lesson || null) === lesson) };
  return { content: scoped, lesson, band: 0, clearStreak: 0, otherStreak: 0, seen: new Set(), lastTopic: null, pendingId: lesson === 'picnic' ? 'picnic-pick' : 'pet-pick', reason: 'first' };
}

export function candidates(deck) {
  if (deck.pendingId && !deck.seen.has(deck.pendingId)) {
    const branch = deck.content.questions.find((q) => q.id === deck.pendingId);
    if (branch) return [branch];
  }
  if (deck.lesson === 'picnic') return []; // Every follow-up belongs to the opening choice.
  for (const band of [deck.band, deck.band - 1, deck.band + 1, 0, 1, 2]) {
    const items = deck.content.questions.filter((q) => q.band === band && !deck.seen.has(q.id) && !['cat-jump', 'dog-run'].includes(q.id));
    if (!items.length) continue;
    // Default to a connected follow-up when it exists; vary otherwise. Never repeat the same question in a chat.
    if (deck.lastTopic) items.sort((a, b) => Number(b.topic === deck.lastTopic) - Number(a.topic === deck.lastTopic));
    return items.slice(0, 3);
  }
  return [];
}

export function markAsked(deck, question) {
  deck.seen.add(question.id);
  deck.pendingId = null;
  deck.lastTopic = question.topic;
}

export function respond(deck, outcome, assisted = false, linkedQuestion = null) {
  if (linkedQuestion && !deck.seen.has(linkedQuestion)) deck.pendingId = linkedQuestion;
  deck.reason = 'same';
  if (outcome === 'correct' && !assisted) {
    deck.otherStreak = 0;
    if (++deck.clearStreak >= 2) {
      const before = deck.band;
      deck.band = Math.min(2, deck.band + 1); deck.clearStreak = 0;
      if (deck.band > before) deck.reason = 'more';
    }
  } else if (outcome === 'other') {
    deck.clearStreak = 0;
    if (++deck.otherStreak >= 2) {
      const before = deck.band;
      deck.band = Math.max(0, deck.band - 1); deck.otherStreak = 0;
      if (deck.band < before) deck.reason = 'support';
    }
  } else {
    // Silence, mic failure, a short phrase or a picture answer are not proof of lower proficiency.
    deck.otherStreak = 0;
    deck.clearStreak = 0;
  }
}
