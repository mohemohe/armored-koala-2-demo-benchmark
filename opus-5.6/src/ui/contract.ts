import type { FrameInfo, GameState, Loadout, SimEvent, SimView } from '../core/types';
import type { GarageView, QualityLevel } from '../render/context';

export interface UserSettings {
  /** マウス感度倍率 0.2..3 */
  sensitivity: number;
  invertY: boolean;
  quality: QualityLevel | 'auto';
  master: number;
  bgm: number;
  sfx: number;
}
export const DEFAULT_SETTINGS: UserSettings = { sensitivity: 1, invertY: false, quality: 'auto', master: 0.8, bgm: 0.55, sfx: 0.9 };

/** UI → アプリ。全て明示的なユーザー操作（クリック等）から呼ばれる。 */
export interface UICallbacks {
  onLoadoutChange(loadout: Loadout): void;
  onGarageView(view: GarageView): void;
  /** 格納庫から出撃（ポインターロック取得を伴う） */
  onSortie(): void;
  /** 一時停止から再開（ポインターロック取得を伴う） */
  onResume(): void;
  /** 同じ構成で再出撃 */
  onRestart(): void;
  /** 格納庫へ戻る */
  onGarage(): void;
  onSettings(settings: UserSettings): void;
}

export interface MissionResult {
  outcome: 'cleared' | 'failed';
  reason: 'escaped' | 'destroyed' | 'fell';
  elapsedSeconds: number;
  hp: number;
  enemiesDestroyed: number;
  controlsDestroyed: number;
  shotsFired: number;
  shotsHit: number;
  damageTaken: number;
  qbCount: number;
  distanceMeters: number;
  sectorsVisited: number;
}

/** アプリ → UI。src/ui/UI.ts の class UI が実装する。 */
export interface IUI {
  /** 0..1 の読み込み進捗。1 で読み込み画面を閉じる */
  showLoading(progress: number, label: string): void;
  /** 画面状態の切り替え。result はクリア・失敗時のみ */
  setState(state: GameState, info: { loadout: Loadout; result?: MissionResult }): void;
  /** ポインターロック取得失敗の説明と再試行手段を表示（null で消す） */
  showPointerLockError(message: string | null, retry?: () => void): void;
  /** 毎描画フレーム。playing/paused/cleared/failed では sim が渡る */
  update(sim: SimView | null, frame: FrameInfo, events: readonly SimEvent[], viewport: { width: number; height: number }): void;
  readonly settings: UserSettings;
}
