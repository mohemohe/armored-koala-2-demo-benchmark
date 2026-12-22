/**
 * 操作音のきっかけを root の CustomEvent「ak2:ui-sound」で知らせる。
 * detail は AudioEngine.uiClick の引数と同じ種別。音の再生は受け取る側に任せる。
 */
export type UiSoundKind = 'hover' | 'select' | 'confirm' | 'cancel';
export const UI_SOUND_EVENT = 'ak2:ui-sound';

const TARGET = 'button, label.part, .segmented label, .switch';

export function emitUiSounds(root: HTMLElement): void {
  const emit = (kind: UiSoundKind): void => { root.dispatchEvent(new CustomEvent<UiSoundKind>(UI_SOUND_EVENT, { detail: kind })); };
  const closest = (e: Event): HTMLElement | null => (e.target instanceof Element ? e.target.closest<HTMLElement>(TARGET) : null);
  let hovered: HTMLElement | null = null;
  root.addEventListener('pointerover', (e) => {
    const el = closest(e);
    if (el && el !== hovered) emit('hover');
    hovered = el;
  });
  root.addEventListener('click', (e) => {
    const el = closest(e);
    if (el instanceof HTMLButtonElement) emit((el.dataset.sound as UiSoundKind | undefined) ?? 'select');
  });
  root.addEventListener('change', () => emit('select'));
}
