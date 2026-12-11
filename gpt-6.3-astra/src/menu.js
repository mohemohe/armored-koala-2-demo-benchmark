import {fcs,generator,legs,stats,motion} from './config.js'
const svg=(content,view='0 0 24 24')=>`<svg aria-hidden="true" viewBox="${view}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`
const path=d=>svg('<path d="'+d+'"/>')
const icon={
 sound:path('M3 9h4l5-4v14l-5-4H3zM16 8q3 4 0 8M19 5q6 7 0 14'),
 muted:path('M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6'),
 expand:path('M3 9V4h6M15 4h6v5m0 6v5h-6m-6 0H3v-5'),
 controls:svg('<rect x="1" y="5" width="22" height="14" rx="2"/><path d="M5 9h.1m3.4 0h.1M12 9h.1m3.4 0h.1M19 9h.1M5 12h.1m3.4 0h.1M12 12h.1m3.4 0h.1M19 12h.1M8 15h8"/>'),
 rotate:svg('<rect x="6.5" y="1.5" width="11" height="17" rx="5.5"/><path d="M12 5v4M2 11q-4 10 10 10t10-10m-3 1 3-2 1 4"/>'),
 en:path('M14 2L4 14h7l-1 8 10-12h-7z'),
 regen:path('M3 10a9 9 0 111 7M3 5v6h6m4-5-4 7h5l-3 5'),
 lock:svg('<circle cx="12" cy="12" r="7.6"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="1"/>'),
 speed:path('M2 8h6m-7 4h5m-4 4h6m2-11 6 7-6 7m6-14 6 7-6 7'),
 next:path('M5 4l7 8-7 8m8-16 7 8-7 8'),
 close:path('M5 5l14 14M5 19 19 5')
}
function graphic(group,i){
 if(group==='fcs'){
   const r=15-i*4
   return svg(`<path d="M10 13V7h6m16 0h6v6m0 14v6h-6m-16 0h-6v-6" opacity=".52"/><circle cx="24" cy="20" r="${r}"/><path d="M24 1v9m0 20v9M5 20h9m20 0h9"/><circle cx="24" cy="20" r="2" fill="currentColor"/>`,'0 0 48 40')
 }
 if(group==='generator'){
  return svg(`<path d="M9 9l5-4h20l5 4v22l-5 4H14l-5-4zM6 13v14m36-14v14M16 2h16M16 38h16"/>${i===0?
    '<path fill="currentColor" stroke="none" d="M14 10h20v5H14zm0 7h20v5H14zm0 7h20v5H14z"/>':
    i===1?'<path fill="currentColor" d="M27 9L16 22h7l-2 9 11-14h-7z"/>':
    '<path d="M15 18a9 9 0 1 1 1 7m-1-13v7h7"/><path fill="currentColor" d="M26 15l-5 6h4l-2 5 5-7h-4z"/>'}`,'0 0 48 40')
 }
 const leg=`<path d="M-3 11l-4 10-7 2-2 10h-7v-4l4-2 1-9 6-2 3-6zm-13 11 4-1M-24 36h10"/><circle cx="-14" cy="20" r="1.6" fill="currentColor"/>`
 return svg(`<g transform="translate(34)"><path d="M-10 6h20v6L6 15H-6l-4-3zM-6 3H6m-10 7h8"/>${[-1,1].map(a=>'<g transform="scale('+a+' 1)">'+(i?'<g transform="translate(-7,-3)">'+leg+'</g>':'')+'<g transform="translate(6 1)">'+leg+'</g></g>').join('')}</g>`,'0 0 68 40')
}
const crest=`<svg viewBox="0 0 72 62" fill="currentColor"><path d="M1 9L10 1h12l6 8h16l6-8h12l9 8v15l-8 8h-4v10L36 61 13 42V32H9l-8-8z"/><path fill="#0a1016" d="M8 12l5-5h6l3 4-12 13-2-3zm56 0-5-5h-6l-3 4 12 13 2-3zM16 22l14 4-1 6-9-3zm40 0-14 4 1 6 9-3zm-25 9 2-3h6l2 3 2 11-7 5-7-5z"/></svg>`
const sets={
  fcs:['FCS','FLIGHT CONTROL SYSTEM',fcs],
  generator:['ジェネレーター','GENERATOR',generator],
  legs:['脚部','LEGS',legs]
}
const help=document.querySelector('#help'),garage=document.querySelector('#garage')
const details={
 wide:'広い円で捉えやすい ／ ロックは遅め',medium:'捕捉範囲とロック速度のバランス型',narrow:'小さい円で最速ロック ／ 精密な追従が必要',
 capacity:'最大ENが高い ／ 回復は遅め',balanced:'EN容量と回復速度のバランス型',recovery:'素早く回復 ／ 最大ENは低め',
 biped:'移動とEN回復に優れる ／ 標準ロック速度',quadruped:'ロック速度 ×1.5 ／ 移動 ×0.8・EN回復 ×0.75'
}
const heading=(jp,en)=>`<h2><i></i>${jp}<span>${en}</span></h2>`
const deploy=(s='出撃',e='SORTIE')=>`<button class="launch"><strong>${s}</strong><small>${e}</small>${icon.next}</button>`
const manual=`<button class="manual">${icon.controls}操作方法</button>`
const definition=[
 ['W A S D','移動'],['マウス','視点・照準'],['Space','ジャンプ ／ 0.20秒長押しで飛行（20 EN/秒）'],
 ['Shift','グライド切替（0 EN）'],['左 Ctrl','グライド解除・ブレーキ'],['Q','単発クイックブースト（36 EN）'],
 ['左クリック','射撃 ／ 長押しで連射'],['1','マシンガン（300発）'],['2','ビーム（無制限・8 EN/射）'],['3','ハンドミサイル（12発・要ロック）'],['Esc','一時停止']
]
help.innerHTML=`<div class="row">${heading('操作方法','CONTROLS')}<button aria-label="閉じる" autofocus>${icon.close}</button></div>
 <article><div>${definition.map(([k,s])=>`<div class="key"><kbd>${k}</kbd> ${s}</div>`).join('')}</div>
 <div><h3>廃工場から脱出</h3><p>水色の経路案内をたどり、オレンジの菱形で示す制御砲台を6基破壊。隔壁の先の搬出ゲートを通過せよ。高い段差は飛行で越える。</p>
 <h3>FCS  /  Flight Control System</h3><p>対象を中央の円内に保つと自動ロック。赤い枠が対象、緑の十字が射出方向。偏差と重力を武器に合わせて自動補正するため、手動で補正マーカーに中央照準を合わせる必要はありません。</p>
 <h3>QB  /  クイックブースト</h3><p>Qを1回押すと入力方向へ噴射（無入力時は前方）。QB後は自動グライド。停止は左Ctrl、またはShiftで解除。消費から0.75秒経過後、接地中はグライド中でもEN回復。</p></div></article>`
help.querySelector('button').onclick=()=>help.close()
help.onclick=e=>{if(e.target===help)help.close()}
garage.innerHTML=`<header><div class="brand">${crest}<h1>ARMORED KOALA <b>2</b></h1><small>DEMO</small></div>
<nav>${manual}<button id="audio" title="サウンド切替" aria-label="サウンド切替">${icon.sound}</button><button title="全画面" id="screen" aria-label="全画面">${icon.expand}</button></nav></header>
<div id="assembly">${heading('機体構成','ASSEMBLY')}
${Object.entries(sets).map(([group,[jp,en,set]],j)=>`<section><h3><em>0${j+1}</em>${jp}<span>${en}</span></h3>
<div class="choices">${Object.keys(set).map((k,i)=>`<button data-set="${group}" data-val="${k}" title="${details[k]}">${graphic(group,i)}${set[k][0]}<i></i></button>`).join('')}</div><div class="hint" id="${group}Hint"></div></section>`).join('')}</div>
<div id="inspect">${icon.rotate} ドラッグで回転</div>
<div id="right"><aside>${heading('機体性能','SPECS')}<div id="numbers"></div></aside>
<div id="mission"><b>MISSION 01</b><div>廃工場からの脱出</div></div>${deploy()}</div>`
export function setup(actions){
 garage.querySelectorAll('[data-val]').forEach(b=>b.onclick=()=>actions.select(b.dataset.set,b.dataset.val))
 garage.querySelector('.launch').onclick=actions.launch
 garage.querySelector('.manual').onclick=()=>help.showModal()
 garage.querySelector('#audio').onclick=e=>e.currentTarget.innerHTML=actions.mute()?icon.muted:icon.sound
 garage.querySelector('#screen').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}
 }
}
export function updateMenu(load){
 for(const b of garage.querySelectorAll('[data-val]')){
   const {set,val}=b.dataset
   b.setAttribute('aria-pressed',load[set]===val)
   document.getElementById(set+'Hint').textContent=details[load[set]]
 }
 const s=stats(load)
 const values=[
 ['en','最大EN',s.maxEn,'',180],
 ['regen','EN回復',s.regenPerSecond,'/s',20],
 ['lock','ロック時間',s.lockSeconds.toFixed(3).replace(/0$/,''),'s',1.2],
 ['speed','移動速度',s.horizontalSpeedMultiplier*motion.walk,'m/s',10]]
 document.querySelector('#numbers').innerHTML=values.map(([key,label,n,unit,max])=>`
 <div class="spec">${icon[key]}${label}<b>${n}</b><small>${unit}</small></div><div class="bar"><div style="width:${100*n/max}%"></div></div>`).join('')
}
export function modal(g,actions,error=false){
 const overlay=document.querySelector('#overlay')
 overlay.hidden=false
 const pause=g.state==='paused',clear=g.state==='cleared'
 const title=error?'POINTER LOCK':pause?'PAUSED':clear?'MISSION CLEAR':'MISSION FAILED'
 const desc=error?'マウスの取得に失敗しました。画面に戻り、もう一度お試しください。':pause?'一時停止':clear?'廃工場からの脱出に成功':'機体大破  /  脱出失敗'
 overlay.innerHTML=`<section><em>ARMORED KOALA 2</em><h1>${title}</h1>${desc}
 <p>${g.room?.name??''}　｜　制御砲台 ${Math.min(6,g.open.size)} / 6　｜　${g.time.toFixed(1)} s</p>
 ${error?deploy('再試行','RETRY'):pause?deploy('再開','RESUME'):deploy('再出撃','RETRY')}
 <div class="row">${manual}<button class="return">格納庫へ戻る</button></div></section>`
 overlay.querySelector('.launch').onclick=actions.launch
 overlay.querySelector('.manual').onclick=()=>help.showModal()
 overlay.querySelector('.return').onclick=actions.back
}
