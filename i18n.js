export const STRINGS = {
  nl: { backToEvere: 'Terug naar Evere', privacy: 'Privacy en info', skip: 'Naar de inhoud', title: 'Examenroute Evere', centre: 'Examencentrum Evere', hazard: 'Aandachtspunt', noPhoto: 'Nog geen foto voor dit punt', pickPoint: 'Tik op een punt op de kaart of in de lijst.', list: 'Alle aandachtspunten', close: 'Sluiten', next: 'Volgende', prev: 'Vorige', outside: 'Ligt buiten de kaartweergave van Evere' },
  en: { backToEvere: 'Back to Evere', privacy: 'Privacy and info', skip: 'Skip to content', title: 'Evere exam route', centre: 'Evere exam centre', hazard: 'Hazard point', noPhoto: 'No photo for this point yet', pickPoint: 'Tap a point on the map or in the list.', list: 'All hazard points', close: 'Close', next: 'Next', prev: 'Previous', outside: 'Lies outside the Evere map view' },
  fr: { backToEvere: 'Retour \u00e0 Evere', privacy: 'Vie priv\u00e9e et infos', skip: 'Aller au contenu', title: 'Parcours d\u2019examen Evere', centre: 'Centre d\u2019examen d\u2019Evere', hazard: 'Point d\u2019attention', noPhoto: 'Pas encore de photo pour ce point', pickPoint: 'Touchez un point sur la carte ou dans la liste.', list: 'Tous les points d\u2019attention', close: 'Fermer', next: 'Suivant', prev: 'Pr\u00e9c\u00e9dent', outside: 'Hors de la vue de la carte d\u2019Evere' },
};
export const LANGS = ['nl', 'en', 'fr'];
export function detectLang() {
  const saved = localStorage.getItem('lang');
  if (LANGS.includes(saved)) return saved;
  const nav = (navigator.language || 'nl').slice(0, 2);
  return LANGS.includes(nav) ? nav : 'nl';
}
