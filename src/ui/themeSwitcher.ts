import { SCENE_THEMES, type SceneThemeId } from '../scene/themes';

const THEME_ORDER: SceneThemeId[] = ['sunset', 'cyberpunk', 'classical'];
const SHORT_LABELS: Record<SceneThemeId, string> = {
  sunset: 'Sunset',
  cyberpunk: 'Cyber',
  classical: 'Hall',
};
const ICONS: Record<SceneThemeId, string> = {
  sunset: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 16h16M6 20h12M7 16a5 5 0 0 1 10 0M12 3v3M5.6 7.6l2.1 2.1M18.4 7.6l-2.1 2.1M3 12h2M19 12h2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></svg>',
  cyberpunk: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 20h18M5 20V10h4v10M9 20V6h5v14M14 20v-8h5v8M11.5 6V3M8 13h1M15.5 15h1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></svg>',
  classical: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m3 8 9-5 9 5H3ZM4 20h16M5 18h14M6 10v8M10 10v8M14 10v8M18 10v8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></svg>',
};

export class ThemeSwitcher {
  private readonly buttons = new Map<SceneThemeId, HTMLButtonElement>();

  constructor(private readonly root: HTMLElement, onSelect: (theme: SceneThemeId) => void) {
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', '场景氛围 / Scene atmosphere');
    for (const theme of THEME_ORDER) {
      const button = document.createElement('button');
      const name = SCENE_THEMES[theme];
      button.type = 'button';
      button.className = 'theme-choice';
      button.dataset.theme = theme;
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', `${name.name} / ${name.nameEn}`);
      button.title = `${name.name} / ${name.nameEn}`;
      button.innerHTML = `<span class="theme-choice-icon">${ICONS[theme]}</span><span class="theme-choice-label">${SHORT_LABELS[theme]}</span>`;
      button.addEventListener('pointerdown', event => event.stopPropagation());
      button.addEventListener('click', () => onSelect(theme));
      root.append(button);
      this.buttons.set(theme, button);
    }
  }

  setActive(theme: SceneThemeId): void {
    this.root.dataset.activeTheme = theme;
    for (const [id, button] of this.buttons) button.setAttribute('aria-pressed', String(id === theme));
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }
}
