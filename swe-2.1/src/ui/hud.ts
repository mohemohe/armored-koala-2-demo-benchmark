import { Game } from '../core/game';
import { WEAPONS } from '../core/constants';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing element #${id}`);
  return node as T;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class Hud {
  private root = el<HTMLDivElement>('hud');
  private ring = el<HTMLDivElement>('fcs-ring');
  private progress = el<HTMLDivElement>('fcs-progress');
  private lockLabel = el<HTMLDivElement>('lock-label');
  private targetMarker = el<HTMLDivElement>('target-marker');
  private aimMarker = el<HTMLDivElement>('aim-marker');
  private sectorName = el<HTMLDivElement>('sector-name');
  private objectiveText = el<HTMLDivElement>('objective-text');
  private controlCount = el<HTMLDivElement>('control-count');
  private gateState = el<HTMLDivElement>('gate-state');
  private weaponName = el<HTMLDivElement>('weapon-name');
  private ammoCount = el<HTMLDivElement>('ammo-count');
  private weaponNote = el<HTMLDivElement>('weapon-note');
  private rejectWarning = el<HTMLDivElement>('reject-warning');
  private enBar = el<HTMLDivElement>('en-bar');
  private enText = el<HTMLDivElement>('en-text');
  private hpBar = el<HTMLDivElement>('hp-bar');
  private hpText = el<HTMLDivElement>('hp-text');
  private movementMode = el<HTMLDivElement>('movement-mode');
  private qbState = el<HTMLDivElement>('qb-state');
  private telegraphWarning = el<HTMLDivElement>('telegraph-warning');
  private hitIndicators = el<HTMLDivElement>('hit-indicators');
  private hitPool: HTMLDivElement[] = [];

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  private positionMarker(element: HTMLElement, x: number, y: number, width: number, height: number): void {
    const margin = 18;
    const cx = clamp(x, margin, width - margin);
    const cy = clamp(y, margin, height - margin);
    element.style.left = `${cx}px`;
    element.style.top = `${cy}px`;
    element.classList.remove('hidden');
  }

  update(game: Game, yaw: number, pitch: number, width: number, height: number): void {
    const player = game.player;
    const mv = player.movement;
    const radius = game.lock.radiusCssPx || Math.min(width, height) * 0.2;
    this.ring.style.width = `${radius * 2}px`;
    this.ring.style.height = `${radius * 2}px`;
    this.ring.classList.toggle('locked', game.lock.state === 'locked');
    this.ring.classList.toggle('acquiring', game.lock.state === 'acquiring');
    const deg = Math.round(game.lock.progress * 360);
    this.progress.style.background = `conic-gradient(#ffe27a ${deg}deg, rgba(120,220,240,.16) ${deg}deg)`;
    if (game.lock.state === 'locked') this.lockLabel.textContent = 'LOCK 完了';
    else if (game.lock.state === 'acquiring') this.lockLabel.textContent = `捕捉中 ${Math.round(game.lock.progress * 100)}%`;
    else this.lockLabel.textContent = '未捕捉';
    this.lockLabel.classList.toggle('locked', game.lock.state === 'locked');

    const sector = game.stage.sectors.find((s) => s.id === game.currentSectorId);
    this.sectorName.textContent = `区画: ${sector ? `${sector.id} ${sector.name}` : '連絡通路'}`;
    const destroyed = game.openBarrierIds.size;
    this.controlCount.textContent = `制御砲台 ${destroyed}/6`;
    this.gateState.textContent = game.finalGateOpen ? '搬出ゲート: 開放・脱出可能' : '搬出ゲート: 閉鎖';
    const nextBarrier = game.stage.barriers.find((b) => !game.openBarrierIds.has(b.id));
    if (game.finalGateOpen) {
      this.objectiveText.textContent = '目標: 西の搬出ゲートを通り脱出領域へ入れ';
    } else if (nextBarrier) {
      const control = game.enemies.find((e) => e.id === nextBarrier.controlTurretId);
      const controlSector = control ? game.stage.sectors.find((s) => s.id === control.sectorId) : null;
      this.objectiveText.textContent = `目標: ${controlSector ? controlSector.name : '前方区画'}の制御砲台を破壊し ${nextBarrier.label} を開放`;
    } else {
      this.objectiveText.textContent = '目標: 搬出ゲートへ進め';
    }

    const weapon = player.weapon;
    this.weaponName.textContent = WEAPONS[weapon].label;
    if (weapon === 'machinegun') {
      this.ammoCount.textContent = `${player.ammo.machinegun}`;
      this.weaponNote.textContent = '残弾制 / 重力弾道・ロック時は偏差+落下を自動補正';
    } else if (weapon === 'beam') {
      this.ammoCount.textContent = '∞ (8 EN/射)';
      this.weaponNote.textContent = '即時命中 / 現在位置を照準';
    } else {
      this.ammoCount.textContent = `${player.ammo.missile}`;
      this.weaponNote.textContent = 'ロック必須 / 誘導ミサイル';
    }
    if (game.lastReject && game.elapsedSeconds - game.lastReject.atSeconds < 0.8) {
      this.rejectWarning.textContent = game.lastReject.kind === 'en' ? 'EN不足' : game.lastReject.kind === 'ammo' ? '弾切れ' : '未ロック: 発射不可';
    } else this.rejectWarning.textContent = '';

    const enRatio = game.maxEn > 0 ? player.en / game.maxEn : 0;
    this.enBar.style.width = `${clamp(enRatio, 0, 1) * 100}%`;
    this.enText.textContent = `${player.en.toFixed(1)} / ${game.maxEn}`;
    const hpRatio = player.hp / 1000;
    this.hpBar.style.width = `${clamp(hpRatio, 0, 1) * 100}%`;
    this.hpText.textContent = `${Math.ceil(player.hp)} / 1000`;

    const modeText = mv.horizontalMode === 'quickboost' ? 'クイックブースト噴射' : mv.horizontalMode === 'glide' ? 'グライド（0 EN）' : player.grounded ? '通常移動' : mv.verticalMode === 'flying' ? '飛行' : '空中慣性';
    this.movementMode.textContent = `移動: ${modeText}`;
    const cooldown = mv.qbLastStartedAtSeconds === null ? 0 : Math.max(0, 1 - (game.elapsedSeconds - mv.qbLastStartedAtSeconds));
    const qbReady = cooldown <= 0 && player.en >= 36;
    this.qbState.textContent = qbReady ? 'QB: 使用可（36 EN）' : cooldown > 0 ? `QB: 再使用まで ${cooldown.toFixed(2)}s` : 'QB: EN不足';
    this.qbState.className = qbReady ? 'ready' : 'cooldown';
    const telegraphs = game.enemies.filter((e) => e.alive && e.telegraphing && e.hasLineOfSight).length;
    this.telegraphWarning.textContent = telegraphs > 0 ? `警告: 敵射撃予告 ${telegraphs}` : '';

    // Current target marker and the mathematically corrected muzzle direction marker.
    const target = game.lock.targetId ? game.enemies.find((e) => e.id === game.lock.targetId) : null;
    if (target && target.alive && game.lock.state !== 'none') {
      const projected = game.projectPointForHud(target.position, yaw, pitch, width, height);
      if (projected) this.positionMarker(this.targetMarker, projected.x, projected.y - 22, width, height);
      else this.targetMarker.classList.add('hidden');
    } else this.targetMarker.classList.add('hidden');

    const fc = game.fireControl;
    if (game.lock.state === 'locked' && fc.status !== 'inactive' && fc.aimPoint) {
      const projected = game.projectPointForHud(fc.aimPoint, yaw, pitch, width, height);
      if (projected) {
        this.positionMarker(this.aimMarker, projected.x, projected.y + 20, width, height);
        this.aimMarker.textContent = fc.status === 'solved' ? '◇ 補正照準' : '◇ 補正解なし/直瞄';
        this.aimMarker.classList.toggle('no-solution', fc.status === 'no_solution');
      } else this.aimMarker.classList.add('hidden');
    } else this.aimMarker.classList.add('hidden');

    // Directional damage indicators.  They are shape arrows with opacity decay, not color-only cues.
    while (this.hitPool.length < game.damageFlashes.length) {
      const node = document.createElement('div');
      node.className = 'hit-arrow';
      this.hitIndicators.appendChild(node);
      this.hitPool.push(node);
    }
    for (let i = 0; i < this.hitPool.length; i++) {
      const node = this.hitPool[i];
      const flash = game.damageFlashes[i];
      if (!flash) {
        node.style.display = 'none';
        continue;
      }
      const bearing = Math.atan2(flash.direction.x, flash.direction.z);
      const relative = bearing - yaw;
      const age = game.elapsedSeconds - flash.atSeconds;
      const opacity = clamp(1 - age / 1.2, 0, 1);
      node.style.display = 'block';
      node.style.opacity = `${opacity}`;
      node.style.transform = `rotate(${relative}rad) translateY(-104px)`;
    }
  }
}
