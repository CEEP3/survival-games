// Déménagement depuis ceep3.github.io/survival-games/ vers le serveur CEEP3 (/survival/).
// La page de redirection de l'ancienne adresse apporte la progression et les réglages enregistrés dans le
// navigateur, dans la fin de l'adresse (#ceep3-demenagement=j.…) : le navigateur ne l'envoie à aucun serveur.
// Ce module est importé en tout premier par main.ts : il range les données AVANT que progress.ts et
// settings.ts ne les lisent. Une seule fois par appareil.
const PREFIXE = '#ceep3-demenagement=';
const MARQUE = 'ceep3-demenagement:survival-games';
const PROGRESSION = 'survival-games.progress.v1';
const REGLAGES = 'survival-games.prefs.v1';

function recevoir(): void {
  const h = location.hash;
  if (!h.startsWith(PREFIXE)) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    if (localStorage.getItem(MARQUE)) return;
    const m = /^#ceep3-demenagement=j\.([A-Za-z0-9_-]+)$/.exec(h);
    if (!m) return;
    const b = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
    if (o?.app !== 'survival-games') return;
    let actuelle: { xp?: number; matches?: number } | null = null;
    try { actuelle = JSON.parse(localStorage.getItem(PROGRESSION) || 'null'); } catch { /* illisible */ }
    const dejaJoue = !!actuelle && ((actuelle.xp ?? 0) > 0 || (actuelle.matches ?? 0) > 0);
    if (!dejaJoue || confirm('Ta progression de l’ancienne adresse (ceep3.github.io) est arrivée. Remplacer celle déjà commencée ici ?')) {
      if (typeof o.progress === 'string') localStorage.setItem(PROGRESSION, o.progress);
      if (typeof o.prefs === 'string') localStorage.setItem(REGLAGES, o.prefs);
      setTimeout(() => alert('Ta progression et tes réglages ont suivi le déménagement.'), 800);
    }
    localStorage.setItem(MARQUE, '1');
  } catch {
    /* colis abîmé ou stockage interdit : on garde ce qui est là */
  }
}

recevoir();
