const excerptFields = ['situations', 'outputs', 'headings', 'inputs', 'constraints'];
const bytes = text => Buffer.byteLength(text, 'utf8');

export function encodeCatalog(snapshot, limit = Infinity) {
  const full = JSON.stringify(snapshot);
  if (bytes(full) <= limit) return { data: full, omittedExcerpts: 0 };

  const compact = { ...snapshot, cards: {} };
  const profiles = [];
  let omittedExcerpts = 0;
  for (const [id, card] of Object.entries(snapshot.cards)) {
    const profile = { ...card.profile };
    for (const field of excerptFields) {
      omittedExcerpts += profile[field].length;
      profile[field] = [];
    }
    compact.cards[id] = { ...card, profile };
    profiles.push({ source: card.profile, profile });
  }

  let remaining = limit - bytes(JSON.stringify(compact));
  if (remaining < 0) throw Error('Catalog metadata alone exceeds the publication byte budget');
  // Give every card a turn before adding deeper excerpts. Pins, descriptions
  // and reviewed evidence stay intact, and original ordering is stable.
  for (let depth = 0; depth < 40 && remaining > 0; depth++) {
    for (const { source, profile } of profiles) {
      for (const field of excerptFields) {
        const row = source[field][depth];
        const target = profile[field];
        if (!row || target.length !== depth) continue;
        const cost = bytes(JSON.stringify(row)) + Number(target.length > 0);
        if (cost > remaining) continue;
        target.push(row);
        remaining -= cost;
        omittedExcerpts--;
      }
    }
  }
  return { data: JSON.stringify(compact), omittedExcerpts };
}
