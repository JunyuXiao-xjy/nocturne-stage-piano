import type { EventBus } from '../core/events';

const portraitQuery = matchMedia('(max-width: 767px) and (orientation: portrait) and (pointer: coarse)');
const landscapeQuery = matchMedia('(max-width: 1024px) and (orientation: landscape)');
const mobileQuery = matchMedia('(pointer: coarse)');

export class MobileExperience {
  blocked = false;
  readonly mobile = mobileQuery.matches || navigator.maxTouchPoints > 0;

  private wasBlocked = false;
  private platformBadge: Element | null = null;
  private platformBadgeParent: Node | null = null;
  private platformBadgeNext: Node | null = null;
  private readonly badgeObserver = new MutationObserver(() => this.syncPlatformBadge());

  constructor(
    private readonly overlay: HTMLElement,
    private readonly card: HTMLElement,
    private readonly experience: HTMLElement,
    private readonly bus: EventBus,
    private readonly onBlocked: () => void,
    private readonly onUnblocked: () => void,
  ) {
    portraitQuery.addEventListener('change', this.sync);
    landscapeQuery.addEventListener('change', this.sync);
    window.addEventListener('resize', this.sync);
    window.addEventListener('orientationchange', this.sync);
    document.addEventListener('fullscreenchange', this.syncFullscreen);
    this.syncFullscreen();
    this.sync();
    this.syncPlatformBadge();
    this.badgeObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  requestFullscreen(): void {
    if (!this.mobile || this.blocked || !document.fullscreenEnabled || document.fullscreenElement) return;
    void document.documentElement.requestFullscreen().catch(() => {});
  }

  dispose(): void {
    portraitQuery.removeEventListener('change', this.sync);
    landscapeQuery.removeEventListener('change', this.sync);
    window.removeEventListener('resize', this.sync);
    window.removeEventListener('orientationchange', this.sync);
    document.removeEventListener('fullscreenchange', this.syncFullscreen);
    this.badgeObserver.disconnect();
  }

  private readonly sync = (): void => {
    const blocked = portraitQuery.matches;
    this.blocked = blocked;
    this.overlay.hidden = !blocked;
    document.body.classList.toggle('orientation-blocked', blocked);
    if (blocked) {
      this.overlay.hidden = false;
      this.card.focus({ preventScroll: true });
      this.experience.inert = true;
      this.experience.setAttribute('aria-hidden', 'true');
    } else {
      this.experience.inert = false;
      this.experience.removeAttribute('aria-hidden');
    }
    this.syncPlatformBadge();
    if (blocked === this.wasBlocked) return;
    this.wasBlocked = blocked;
    if (blocked) {
      this.bus.emit('panic', undefined);
      this.bus.emit('inputEnabled', false);
      this.onBlocked();
    } else {
      this.onUnblocked();
      this.requestFullscreen();
    }
  };

  private syncPlatformBadge(): void {
    const badge = document.querySelector('qoder-sites-badge') ?? this.platformBadge;
    if (landscapeQuery.matches) {
      if (badge?.isConnected && badge.parentNode) {
        this.platformBadge = badge;
        this.platformBadgeParent = badge.parentNode;
        this.platformBadgeNext = badge.nextSibling;
        badge.remove();
      }
      return;
    }
    if (this.platformBadge && this.platformBadgeParent && !this.platformBadge.isConnected) {
      const next = this.platformBadgeNext?.parentNode === this.platformBadgeParent ? this.platformBadgeNext : null;
      this.platformBadgeParent.insertBefore(this.platformBadge, next);
    }
  }

  private readonly syncFullscreen = (): void => {
    document.documentElement.dataset.fullscreen = String(Boolean(document.fullscreenElement));
  };
}
