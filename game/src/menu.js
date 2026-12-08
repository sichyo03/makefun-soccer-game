// Harbor Kick — Street Cup: the pre-match menu.
// One job: the screen before kick-off. Club, formation, match length
// and AI level are real picks, not labels — each button writes
// world.settings, and startMatch applies them (club → controlledTeam,
// formation → the shape your side lines up in, length →
// matchSeconds, AI level → how sharp AI shooters are). The menu
// sits over the pitch, so the formation shows through behind it.
import { AI_LEVELS } from './config.js';

export function buildMenu(world, onKickOff) {
  const menu = document.getElementById('menu');
  const kick = document.getElementById('menu-kickoff');
  const aiNote = document.getElementById('menu-ai-note');
  const settings = world.settings;

  function refresh() {
    // Mark the current pick in each group, and the AI note.
    menu.querySelectorAll('[data-group]').forEach((btn) => {
      const group = btn.dataset.group;
      const current = group === 'club' ? settings.club
        : group === 'formation' ? settings.formation
        : group === 'length' ? String(settings.length)
        : settings.ai;
      btn.classList.toggle('selected', btn.dataset.value === current);
    });
    if (aiNote) aiNote.textContent = (AI_LEVELS[settings.ai] || AI_LEVELS.pro).desc;
  }

  menu.querySelectorAll('[data-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const group = btn.dataset.group;
      const value = btn.dataset.value;
      if (group === 'club') settings.club = value;
      if (group === 'formation') settings.formation = value;
      if (group === 'length') settings.length = Number(value);
      if (group === 'ai') settings.ai = value;
      refresh();
    });
  });
  if (kick) kick.addEventListener('click', onKickOff);
  refresh();
  return { refresh };
}

export function showMenu() {
  const menu = document.getElementById('menu');
  if (menu) menu.style.display = 'flex';
}

export function hideMenu() {
  const menu = document.getElementById('menu');
  if (menu) menu.style.display = 'none';
}
