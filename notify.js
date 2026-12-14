// Vergleicht den Push-Zustand vor dem Deploy (old-state.json, vom Live-Stand geholt)
// mit dem frischen Build (dist/push-state.json) und schickt Ereignis-Pushes an den Worker.
// Aufruf in der Action: node notify.js old-state.json
// Jedes Ereignis trägt einen „once"-Schlüssel: Der Worker verschickt es nur einmal. Nötig, weil der Vorher-Stand
// vom Pages-CDN bis zu 10 Min alt sein kann (Cache-Buster wird ignoriert) → sonst Mehrfach-Pushes.
import fs from 'node:fs';

const PUSH_URL = process.env.PUSH_URL;
const SECRET = process.env.NOTIFY_SECRET;
if (!PUSH_URL || !SECRET) { console.log('Push nicht konfiguriert — übersprungen.'); process.exit(0); }

const NFULL = { 'CH7': 'Claus', 'Manurinho': 'Manu', 'Lutz_Brunner7b': 'Lutz', 'Tobias': 'Tobi', 'Maxsen': 'MaxSen', 'Maxjun.': 'MaxJun', 'BigBen': 'Ben', 'Messi': 'Elias', 'LuLu': 'Luisa' };
const nm = n => NFULL[n] || n;
const SITE = 'https://nine41-mc.github.io/brunnerschaft-dashboard/';

const load = f => { try { const t = fs.readFileSync(f, 'utf8').trim(); return t && t !== 'null' ? JSON.parse(t) : null; } catch (e) { return null; } };
const oldSt = load(process.argv[2] || 'old-state.json');
const neu = load('dist/push-state.json');
if (!oldSt || !neu || oldSt.id !== neu.id) { console.log('Kein vergleichbarer Zustand — keine Pushes.'); process.exit(0); }

const events = [];

// 🎯 Neue Volltreffer (nur während Live-Spielen desselben Spieltags)
if (neu.anyLive && oldSt.md === neu.md) {
  const p4sum = Object.values(neu.p4 || {}).reduce((a, b) => a + b, 0);
  const hits = Object.keys(neu.p4).filter(n => (neu.p4[n] || 0) > (oldSt.p4?.[n] || 0)).map(nm);
  if (hits.length === 1) events.push({ title: '🎯 Volltreffer!', body: `${hits[0]} trifft ein Ergebnis exakt — +4 Punkte`, tag: 'brun-p4', channel: 'p4', link: '#go=live', once: `${neu.id}-md${neu.md}-p4-${hits.join(',')}-${p4sum}` });
  else if (hits.length > 1) events.push({ title: `🎯 ${hits.length}× Volltreffer!`, body: `${hits.join(', ')} treffen exakt — je +4 Punkte`, tag: 'brun-p4', channel: 'p4', link: '#go=live', once: `${neu.id}-md${neu.md}-p4-${hits.join(',')}-${p4sum}` });
}

// 👑 Führungswechsel
// nur echte Überholung — bei Punktgleichheit wechselt Kicktipp die Reihenfolge ohne sportlichen Grund
if (oldSt.leader && neu.leader && oldSt.leader !== neu.leader && neu.leaderPts > neu.secondPts) {
  events.push({ title: '👑 Führungswechsel!', body: `${nm(neu.leader)} überholt ${nm(oldSt.leader)} — ${neu.leaderPts}:${neu.secondPts}`, tag: 'brun-lead', channel: 'lead', link: '#go=stand', once: `${neu.id}-lead-${neu.leader}-${neu.leaderPts}-${neu.secondPts}` });
}

// 🏁 Spieltag beendet — mit Volltreffer-Bilanz und Schlusslicht-Gruß
if (oldSt.md === neu.md && !oldSt.mdDone && neu.mdDone) {
  const p4n = Object.values(neu.p4 || {}).reduce((a, b) => a + b, 0);
  const extra = (p4n ? ` · 🎯 ${p4n}× Volltreffer` : ' · 🎯 kein einziger Volltreffer')
    + (neu.last && neu.last !== neu.winner ? `\n🎪 Schlusslicht: ${(neu.lasts && neu.lasts.length ? neu.lasts : [neu.last]).map(nm).join(' & ')} (${neu.lastPts} P)` : '');
  const sieger = (neu.winners && neu.winners.length ? neu.winners : [neu.winner]).map(nm).join(' & ');
  events.push({ title: `🏁 ${neu.md}. Spieltag ist durch!`, body: `${sieger.includes('&') ? 'Sieger (geteilt)' : 'Sieger'}: ${sieger} (${neu.winnerPts} P) 🎉${extra}\nZwischenstand: ${neu.top3.replace(/([A-Za-z_.7]+)/g, m => nm(m))}`, tag: 'brun-done', channel: 'done', link: '#go=live', once: `${neu.id}-md${neu.md}-done` });
}

// ⭐ Bonusfrage aufgelöst
if ((neu.bonusSolved || 0) > (oldSt.bonusSolved || 0)) {
  events.push({ title: '⭐ Bonusfrage entschieden!', body: 'Kicktipp hat eine Saisonfrage aufgelöst — schau ins Dashboard.', tag: 'brun-bonus', channel: 'bonus', link: '#go=bonus', once: `${neu.id}-bonus-${neu.bonusSolved}` });
}

if (!events.length) { console.log('Keine Ereignisse.'); process.exit(0); }
for (const ev of events.slice(0, 3)) {
  const { link, ...msg } = ev;
  const r = await fetch(PUSH_URL.replace(/\/$/, '') + '/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SECRET}` },
    body: JSON.stringify({ ...msg, url: SITE + (link || '') }), // Deeplink: Hash steuert Tab/Sektion im Dashboard
  }).catch(e => ({ ok: false, statusText: e.message }));
  console.log('Push:', ev.title, '→', r.ok ? await r.text() : 'FEHLER ' + (r.status || r.statusText));
}
