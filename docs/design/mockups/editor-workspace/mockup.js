// UI study only: illustrative score, local preview state, no score persistence or audio.
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state = { mode:'notation', part:0, selected:1, drawer:false, both:false, zoom:false, dialogPart:null };
let nextId = 4;
const parts = [
  {id:0,name:'Banjo',sound:'Banjo',setup:'Open G · 5 strings',tab:true,mode:'notation',mute:false,solo:false,volume:85,shown:true},
  {id:1,name:'Guitar',sound:'Acoustic guitar',setup:'Standard tuning · 6 strings',tab:true,mode:'tab',mute:false,solo:false,volume:70,shown:false},
  {id:2,name:'Bass',sound:'Acoustic bass',setup:'Standard tuning · 4 strings',tab:true,mode:'tab',mute:false,solo:false,volume:75,shown:false},
  {id:3,name:'Fiddle',sound:'Violin',setup:'Violin · treble clef',tab:false,mode:'notation',mute:false,solo:false,volume:65,shown:false}
];
const current = () => parts.find(p => p.id === state.part);
const glyph = (symbol,label,extra={}) => ({symbol,label,music:true,...extra});
const word = label => ({label});
const rhythm = {name:'Rhythm & rests',open:true,items:[glyph('\uE1D2','Whole'),glyph('\uE1D3','Half'),glyph('\uE1D5','Quarter'),glyph('\uE1D7','Eighth',{active:true}),glyph('\uE1D9','16th'),{symbol:'·',label:'Dotted'},{symbol:'3',label:'Tuplet'},glyph('\uE4E5','Rest')]};
const notation = [
  rhythm,
  {name:'Accidentals',open:true,items:[glyph('\uE262','Sharp'),glyph('\uE260','Flat'),glyph('\uE261','Natural'),{symbol:'(♯)',label:'Courtesy'},glyph('\uE263','Double ♯'),glyph('\uE264','Double ♭'),word('Spell…'),word('¼ tone…')]},
  {name:'Articulations',open:true,items:[glyph('\uE4A2','Staccato'),glyph('\uE4A0','Accent'),glyph('\uE4A4','Tenuto'),glyph('\uE4C0','Fermata')]},
  {name:'Dynamics & lines',open:true,items:[glyph('\uE520','Piano'),glyph('\uE521\uE522','Mezzo f.'),glyph('\uE522','Forte'),{symbol:'<',label:'Cresc.'},{symbol:'>',label:'Dim.'},{symbol:'⌒',label:'Slur'},{symbol:'⌣',label:'Tie'},{symbol:'8va',label:'Octave'}]},
  {name:'Clefs & key signatures',items:[glyph('\uE050','Treble'),glyph('\uE062','Bass'),glyph('\uE05C','Alto'),word('Key…')]},
  {name:'Beams, stems & noteheads',items:[word('Beam…'),word('Stem…'),word('Head…'),word('Cue note')]},
  {name:'Ornaments & tremolo',items:[glyph('\uE566','Trill'),glyph('\uE567','Turn'),glyph('\uE56C','Mordent'),glyph('\uE222','Tremolo'),word('Grace…'),word('Trill line')]},
  {name:'Repeats & barlines',items:[word('Repeat…'),word('Ending…'),word('Barline…'),word('D.C.'),word('D.S.'),word('Coda')]},
  {name:'Text & symbols',items:[word('Chord…'),word('Lyrics…'),word('Text…'),word('Section…')]},
  {name:'Instrument markings',items:current().sound === 'Acoustic grand piano' ? [word('Pedal'),word('Arpeggio')] : current().sound === 'Violin' ? [word('Up bow'),word('Down bow'),word('Harmonic')] : [word('Harmonic'),word('Arpeggio')]}
];
const tabGroups = () => [rhythm,
  {name:'Fret entry',open:true,items:Array.from({length:10},(_,i)=>({symbol:String(i),label:`Fret ${i}`})).concat([word('Confirm'),word('Clear')])},
  {name:'String techniques',open:true,wide:true,items:[{symbol:'H',label:'Hammer-on'},{symbol:'P',label:'Pull-off'},{symbol:'／',label:'Slide'},{symbol:'↗',label:'Bend'},{symbol:'⌣',label:'Tie'},{symbol:'♪',label:'Grace'}]},
  {name:'Picking & fretting hand',open:true,items:[word('Thumb'),word('Index'),word('Middle'),word('Finger…')]},
  {name:'Expression',items:[word('Dynamics…'),word('Crescendo'),word('Diminuendo'),word('Accent'),word('Staccato'),word('Fermata')]},
  {name:'Repeats & barlines',items:[word('Repeat…'),word('Ending…'),word('Barline…')]},
  {name:'Chords, lyrics & text',items:[word('Chord…'),word('Lyrics…'),word('Text…'),word('Section…')]}
];
// Bravura uses engraving metrics: its ink can extend outside a CSS line box.
// Fit the actual glyph bounds into a fixed icon area, leaving room for its label.
const glyphContext = document.createElement('canvas').getContext('2d');
function musicIcon(symbol) {
  glyphContext.font = '25px Bravura';
  const bounds = glyphContext.measureText(symbol);
  const width = Math.max(40, bounds.actualBoundingBoxLeft + bounds.actualBoundingBoxRight + 8);
  const height = Math.max(36, bounds.actualBoundingBoxAscent + bounds.actualBoundingBoxDescent + 8);
  const x = (bounds.actualBoundingBoxRight - bounds.actualBoundingBoxLeft - width) / 2;
  const y = (bounds.actualBoundingBoxDescent - bounds.actualBoundingBoxAscent - height) / 2;
  return `<svg viewBox="${x} ${y} ${width} ${height}" aria-hidden="true" focusable="false"><text x="0" y="0" font-family="Bravura" font-size="25" fill="currentColor">${escapeHtml(symbol)}</text></svg>`;
}
let toastTimer;
function notify(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,3200)}
function renderTools(){
  const isTab=state.mode==='tab';
  $('#palette-title').textContent=isTab?'Tablature':'Music notation';
  $('#palette-context').textContent=isTab?'Tools for strings & frets':'Tools for the active staff';
  $('#tool-hint').textContent=isTab?'0–9 to enter frets':'A–G to enter pitches';
  const query=$('#tool-search').value.trim().toLowerCase();
  const groups=isTab?tabGroups():notation.map(group=>group.name==='Instrument markings'?{...group,items:current().sound==='Violin'?[word('Up bow'),word('Down bow'),word('Harmonic')]:current().sound==='Acoustic grand piano'?[word('Pedal'),word('Arpeggio')]:[word('Harmonic'),word('Arpeggio')]}:group);
  $('#tool-groups').innerHTML=groups.map(group=>{
    const items=query?group.items.filter(i=>`${i.label} ${group.name}`.toLowerCase().includes(query)):group.items;
    if(!items.length)return '';
    return `<details class="tool-group" ${group.open||query?'open':''}><summary>${group.name}</summary><div class="tool-grid ${group.wide?'wide':''}">${items.map(i=>`<button class="tool ${i.symbol?'':'word'} ${i.active?'active':''}" title="${escapeHtml(i.label)}" aria-label="${escapeHtml(i.label)}" data-tool="${escapeHtml(i.label)}">${i.symbol?`<span aria-hidden="true" class="symbol ${i.music?'music-symbol':''}">${i.music?musicIcon(i.symbol):i.symbol}</span><small>${i.label}</small>`:i.label}</button>`).join('')}</div></details>`;
  }).join('')||'<p class="empty-tools">No tools in this mode match your search.</p>';
}
function renderParts(){
  $('#part-tabs').innerHTML=parts.map(p=>`<button class="part-tab" data-part="${p.id}" aria-pressed="${p.id===state.part}"><span class="part-dot ${p.id===state.part?'selected':''}"></span>${escapeHtml(p.name)}${p.mute?' · M':p.solo?' · S':''}</button>`).join('');
  $('#mixer-rows').innerHTML=parts.map(p=>`<tr class="${p.id===state.part?'mixer-active':''}"><td><button class="mixer-name" data-part="${p.id}"><span class="part-dot ${p.id===state.part?'selected':''}"></span><span>${escapeHtml(p.name)}${p.id===state.part?' · Editing':''}<small>${escapeHtml(p.sound)}</small></span></button></td><td><input type="checkbox" data-show="${p.id}" aria-label="Show ${escapeHtml(p.name)} as reference" ${p.shown||p.id===state.part?'checked':''} ${p.id===state.part?'disabled':''}></td><td><button data-mix="mute" data-id="${p.id}" aria-label="Mute ${escapeHtml(p.name)}" aria-pressed="${p.mute}">M</button></td><td><button data-mix="solo" data-id="${p.id}" aria-label="Solo ${escapeHtml(p.name)}" aria-pressed="${p.solo}">S</button></td><td><input type="range" min="0" max="100" value="${p.volume}" data-volume="${p.id}" aria-label="${escapeHtml(p.name)} volume"><output class="volume-output">${p.volume}%</output></td><td><button data-settings="${p.id}" aria-label="Settings for ${escapeHtml(p.name)}">•••</button></td></tr>`).join('');
  $('#part-count').textContent=`${parts.length} parts`;$('#dock-count').textContent=parts.length;
  const solos=parts.filter(p=>p.solo),mutes=parts.filter(p=>p.mute);
  $('#dock-summary').textContent=`${current().name} selected · ${solos.length?`${solos.length} soloed`:mutes.length?`${mutes.length} muted`:'all parts audible'}`;
}
function setDrawer(open){state.drawer=open;$('#parts-drawer').hidden=!open;['#parts-top','#parts-bottom'].forEach(s=>$(s).setAttribute('aria-expanded',String(open)));$('#drawer-caret').textContent=open?'⌄':'⌃'}
function line(x1,y1,x2,y2,extra=''){return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width=".8" ${extra}/>`}
function svgText(x,y,text,extra=''){return `<text x="${x}" y="${y}" ${extra}>${escapeHtml(text)}</text>`}
function scoreSvg(mode,reference=false){
  const isTab=mode==='tab', count=isTab?(current().sound==='Banjo'?5:current().sound==='Acoustic bass'?4:6):5;
  const lines=count,space=9,top=63,staffHeight=(lines-1)*space;
  let svg=`<svg class="score-svg" viewBox="0 0 690 350" role="img" aria-label="Illustrative ${isTab?'tablature':'notation'} for ${escapeHtml(current().name)}"><g color="${reference?'#849489':'#26362e'}">`;
  for(let row=0;row<2;row++){
    const y=top+row*172;
    for(let s=0;s<lines;s++)svg+=line(14,y+s*space,677,y+s*space);
    [14,235,456,677].forEach(x=>svg+=line(x,y,x,y+staffHeight));
    svg+=svgText(15,y-21,String(row*3+1),'fill="#7d897e" font-size="10"');
    if(isTab){for(let i=0;i<3;i++)svg+=svgText(24,y+9+i*14,'TAB'[i],'font-family="system-ui" font-size="12" font-weight="600"')}
    else{svg+=svgText(24,y+27,'\uE050','font-family="Bravura" font-size="36"');svg+=svgText(65,y+2,'\uE262','font-family="Bravura" font-size="30"');if(row===0){svg+=svgText(83,y+16,'4','font-family="Academico" font-size="21" font-weight="bold"');svg+=svgText(83,y+34,'4','font-family="Academico" font-size="21" font-weight="bold"')}}
    ['G','C','D7'].forEach((chord,i)=>svg+=svgText(109+i*218,y-34,chord,'font-family="Academico" font-size="15"'));
    const starts=[113,259,480],widths=[27,47,47];
    for(let bar=0;bar<3;bar++){
      for(let i=0;i<4;i++){
        const n=row*12+bar*4+i,x=starts[bar]+i*widths[bar],selected=n===state.selected&&!reference;
        const position=[4,2,1,2,3,1,0,2,2,1,3,2][n%12];
        const noteY=isTab?y+(position%lines)*space:y+position*4.5+13.5;
        svg+=`<g class="note-target" tabindex="0" role="button" aria-label="Select ${isTab?'tab':'staff'} note ${n+1}" data-note="${n}" data-surface="${mode}">`;
        svg+=`<rect class="note-hit" x="${x-12}" y="${y-7}" width="25" height="${staffHeight+21}" rx="4" fill="${selected?'#e1f0e7':'transparent'}" ${selected?'stroke="#5c9b7a" stroke-width="1.2"':''}/>`;
        if(isTab){svg+=`<rect x="${x-7}" y="${noteY-8}" width="14" height="16" fill="${selected?'#e1f0e7':'white'}"/>`;svg+=svgText(x,noteY+5,String([0,2,0,2,3,0,2,0,4,2,0,2][n%12]),`text-anchor="middle" font-family="system-ui" font-size="14" fill="${selected?'#246555':'currentColor'}"`);svg+=line(x,y+staffHeight+8,x,y+staffHeight+25)}
        else{svg+=`<ellipse cx="${x}" cy="${noteY}" rx="5.4" ry="3.6" transform="rotate(-20 ${x} ${noteY})" fill="${selected?'#246555':'currentColor'}"/>`;svg+=line(x+4.7,noteY,x+4.7,y-16-i*4/3,'stroke-width="1.1"');if(i===1&&bar===0){svg+=`<circle cx="${x}" cy="${y+staffHeight+11}" r="1.4" fill="currentColor"/>`}}
        svg+='</g>';
      }
      if(!isTab){const x=starts[bar],last=x+3*widths[bar];svg+=`<path d="M ${x+5} ${y-16} L ${last+5} ${y-20}" fill="none" stroke="currentColor" stroke-width="3.5"/>`}
    }
    if(isTab){svg+=`<path d="M 138 ${y-10} Q 151 ${y-28} 168 ${y-10}" fill="none" stroke="currentColor" stroke-width="1"/>`;svg+=svgText(152,y-24,'H','text-anchor="middle" font-size="10"');svg+=svgText(112,y+staffHeight+47,'T     I     M     I','font-size="10" fill="#7d897e"')}
    else{svg+=svgText(109,y+staffHeight+36,'\uE521\uE522','font-family="Bravura" font-size="27"');svg+=`<path d="M 265 ${y+staffHeight+28} L 433 ${y+staffHeight+22} M 265 ${y+staffHeight+28} L 433 ${y+staffHeight+34}" stroke="currentColor" fill="none" stroke-width="1"/>`}
  }
  return svg+'</g></svg>';
}
function renderScore(){
  const part=current(),isTab=state.mode==='tab';
  $('#active-name').textContent=part.name;$('#instrument-context').textContent=` · ${part.setup}`;
  $('#surface-label').textContent=isTab?'EDITING TABLATURE':'EDITING NOTATION';
  $('#score-instruction').textContent=isTab?'Click a fret to inspect it · 0–9 to enter frets':'Click a note to inspect it · A–G to enter pitches';
  $$('[data-mode]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));b.disabled=b.dataset.mode==='tab'&&!part.tab;b.title=b.disabled?'This part uses standard notation':''});
  $('#show-both').disabled=!part.tab;$('#show-both').checked=state.both&&part.tab;
  const other=isTab?'notation':'tab';
  $('#music').innerHTML=`<div class="staff-wrap">${scoreSvg(state.mode)}</div>${state.both&&part.tab?`<div class="companion-staff"><div class="staff-caption">${isTab?'NOTATION':'TABLATURE'} · SAME MUSIC<button data-switch="${other}">Edit this staff →</button></div><div class="staff-wrap">${scoreSvg(other,true)}</div></div>`:''}`;
  const refs=parts.filter(p=>p.shown&&p.id!==state.part);
  refs.forEach(p=>$('#music').insertAdjacentHTML('beforeend',`<div class="companion-staff"><div class="staff-caption">${escapeHtml(p.name)} · REFERENCE<button data-part="${p.id}">Edit part →</button></div><p class="property-note">Reference staff placement preview</p></div>`));
  $('.music-page').style.minWidth=state.zoom?'850px':'';
}
function renderInspector(){
  const tab=state.mode==='tab',part=current(),measure=Math.floor(state.selected/4)+1,beat=state.selected%4+1;
  const note=['G4','A4','B4','A4','G4','B4','D5','A4','A4','B4','F♯4','A4'][state.selected%12];
  $('#selection-properties').innerHTML=`<h2 class="selection-name">${tab?`Fret ${[0,2,0,2,3,0,2,0,4,2,0,2][state.selected%12]}`:note}</h2><p class="selection-location">Measure ${measure} · Beat ${beat} · Voice 1</p>
  ${tab?`<div class="property-section"><span class="property-label">String</span><div class="segmented" role="group" aria-label="Selected string">${Array.from({length:part.sound==='Banjo'?5:part.sound==='Acoustic bass'?4:6},(_,i)=>`<button data-preview="Move to string ${i+1}" aria-pressed="${i===2}">${i+1}</button>`).join('')}</div><p class="property-note">Move while keeping: <b>pitch</b></p></div>`:`<div class="property-section"><div class="property-line"><span>Pitch</span><strong>${note}</strong></div><div class="property-line"><span>Accidental</span><strong>Automatic</strong></div><div class="property-line"><span>Voice</span><strong>1</strong></div></div>`}
  <div class="property-section"><span class="property-label">Duration</span><div class="property-line"><strong>♪ Eighth note</strong><span class="muted">1/8</span></div></div>
  ${tab?`<div class="property-section"><span class="property-label">Technique</span><span class="mark-chip">Hammer-on →</span><p class="property-note">To the next note on this string</p></div><div class="property-section"><div class="property-line"><span>Picking hand</span><strong>Index</strong></div><div class="property-line"><span>Fretting finger</span><strong>2</strong></div></div>`:`<div class="property-section"><span class="property-label">On this note</span><span class="mark-chip">Staccato</span></div><div class="property-section"><span class="property-label">Appearance</span><div class="property-line"><span>Stem</span><strong>Automatic</strong></div><div class="property-line"><span>Notehead</span><strong>Normal</strong></div><div class="property-line"><span>Beam</span><strong>Automatic</strong></div></div>`}
  <div class="property-section"><span class="property-label">Text here</span><div class="property-line"><span>Chord</span><strong>G</strong></div></div>`;
  $('#status').textContent=`${part.name} · Measure ${measure} · Beat ${beat} · Voice 1`;
}
function render(){renderTools();renderParts();renderScore();renderInspector()}
function setMode(mode){if(mode==='tab'&&!current().tab)return;state.mode=mode;current().mode=mode;$('#tool-search').value='';render()}
function selectPart(id){state.part=id;state.mode=current().mode;$('#tool-search').value='';render()}
function showPanel(name,show){if(show&&innerWidth<=760){const other=name==='tools'?'properties':'tools';showPanel(other,false)}$(`#${name==='tools'?'palette':'inspector'}`).hidden=!show;$('.workspace').classList.toggle(`no-${name}`,!show);$(`#${name}-toggle`).setAttribute('aria-expanded',String(show))}
function openPartDialog(id){
  state.dialogPart=id;const p=parts.find(p=>p.id===id);$('#dialog-title').textContent=p?`${p.name} settings`:'Add a part';$('#part-name').value=p?.name||'';$('#part-sound').value=p?.sound||'Acoustic guitar';$('#part-details').textContent=p?.setup||'Choose a sound to add an example part.';$('#remove-part').hidden=!p;$('#move-part').hidden=!p;$('#remove-part').disabled=parts.length===1;$('#move-part').disabled=p===parts[0];$('#part-dialog').showModal();
}
document.addEventListener('click',event=>{
  const b=event.target.closest('button,[data-note]');if(!b)return;
  if(b.dataset.mode)setMode(b.dataset.mode);
  if(b.dataset.switch)setMode(b.dataset.switch);
  if(b.dataset.part!==undefined)selectPart(Number(b.dataset.part));
  if(b.dataset.note!==undefined){state.selected=Number(b.dataset.note);if(b.dataset.surface!==state.mode)setMode(b.dataset.surface);else{renderScore();renderInspector()}}
  if(b.dataset.tool)notify(`${b.dataset.tool} selected — score editing is illustrative in this mockup.`);
  if(b.dataset.preview)notify(`${b.dataset.preview} — layout preview only.`);
  if(b.dataset.mix){const p=parts.find(p=>p.id===Number(b.dataset.id));p[b.dataset.mix]=!p[b.dataset.mix];b.setAttribute('aria-pressed',String(p[b.dataset.mix]));renderParts()}
  if(b.dataset.settings!==undefined)openPartDialog(Number(b.dataset.settings));
});
document.addEventListener('keydown',event=>{if(event.target.matches('[data-note]')&&(event.key==='Enter'||event.key===' ')){event.preventDefault();event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}if(event.key==='Escape'&&!$('#part-dialog').open){if(state.drawer){setDrawer(false);$('#parts-bottom').focus()}else if(innerWidth<=760){showPanel('tools',false);showPanel('properties',false)}}});
$('#tool-search').addEventListener('input',renderTools);
$('#show-both').addEventListener('change',e=>{state.both=e.target.checked;renderScore()});
$('#parts-top').onclick=$('#parts-bottom').onclick=()=>setDrawer(!state.drawer);
$('#close-parts').onclick=()=>{setDrawer(false);$('#parts-bottom').focus()};
$('#tools-toggle').onclick=()=>showPanel('tools',$('#palette').hidden);
$('#properties-toggle').onclick=()=>showPanel('properties',$('#inspector').hidden);
$('#close-properties').onclick=()=>{showPanel('properties',false);$('#properties-toggle').focus()};
$('#zoom').onclick=()=>{state.zoom=!state.zoom;$('#zoom').textContent=state.zoom?'125% ⌄':'100% ⌄';renderScore()};
$('#whole-band').onclick=()=>{parts.forEach(p=>{p.mute=false;p.solo=false});renderParts()};
$('#mixer-rows').addEventListener('change',event=>{if(event.target.dataset.show!==undefined){parts.find(p=>p.id===Number(event.target.dataset.show)).shown=event.target.checked;renderScore()}});
$('#mixer-rows').addEventListener('input',event=>{if(event.target.dataset.volume!==undefined){parts.find(p=>p.id===Number(event.target.dataset.volume)).volume=Number(event.target.value);event.target.nextElementSibling.textContent=`${event.target.value}%`}});
$('#add-part').onclick=()=>openPartDialog(null);
$('#save-part').onclick=event=>{
  if(!$('#part-name').value.trim()){event.preventDefault();$('#part-name').focus();return}
  const name=$('#part-name').value.trim(),sound=$('#part-sound').value;
  let p=parts.find(p=>p.id===state.dialogPart);
  if(p){p.name=name;p.sound=sound}else{p={id:nextId++,name,sound,mode:'notation',mute:false,solo:false,volume:80,shown:false};parts.push(p)}
  p.tab=['Banjo','Acoustic guitar','Acoustic bass'].includes(sound);p.setup=sound==='Banjo'?'Open G · 5 strings':sound==='Acoustic guitar'?'Standard tuning · 6 strings':sound==='Acoustic bass'?'Standard tuning · 4 strings':sound==='Violin'?'Violin · treble clef':sound==='Drum kit'?'Percussion staff':'Piano · grand staff';if(!p.tab)p.mode='notation';if(p.id===state.part)state.mode=p.mode;
  render();
};
$('#move-part').onclick=()=>{const i=parts.findIndex(p=>p.id===state.dialogPart);if(i>0){[parts[i-1],parts[i]]=[parts[i],parts[i-1]];renderParts();$('#move-part').disabled=i===1;notify('Part moved earlier in the score.')}};
$('#remove-part').onclick=()=>{if(parts.length<=1)return;const index=parts.findIndex(p=>p.id===state.dialogPart);parts.splice(index,1);if(state.part===state.dialogPart){state.part=parts[0].id;state.mode=current().mode}$('#part-dialog').close();render();notify('Example part removed from this preview.')};
if(innerWidth<=1150)showPanel('properties',false);
if(innerWidth<=760)showPanel('tools',false);
document.fonts.load('25px Bravura').then(render);
