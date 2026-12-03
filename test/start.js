'use strict';
/* Startbildschirm (v57): zwei Bereiche – Zeichnungen (EBS-Suche) und Baustellen (Regulierung).
   Erscheint beim Öffnen der App; ⌂ in der Suche bzw. ← auf der Baustellen-Übersicht führt zurück. */
(() => {
  const S = document.getElementById('start'), $ = id => document.getElementById(id);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  async function show() {
    S.hidden = false; document.body.classList.add('startopen');
    zStat();
    let l = []; try { l = await window.EBS_REG?.list() || []; } catch {}
    let last = ''; try { last = localStorage.getItem('ebs2.olreg.last') || ''; } catch {}
    $('stBs').innerHTML = l.length ? l.map(b => `<button type="button" class="stbs" data-bs="${esc(b.id)}">${esc(b.name)}${b.id === last ? ' <small>zuletzt</small>' : ''}</button>`).join('')
      : '<p class="sthint">Noch keine Baustelle auf diesem Gerät. Baustellen-Datei (*.olreg) unter Baustellen → ⋯ → Import laden oder den Online-Abgleich einrichten.</p>';
  }
  /* Datenstand der Suche (Statuszeile der Suche) mitführen */
  function zStat() { const st = $('status')?.textContent || '';
    $('stZStat').textContent = /Keine Daten|nicht verfügbar/i.test(st) ? 'Noch keine Suchdaten auf diesem Gerät – „Daten“ antippen.' : /^Starte/.test(st) ? '' : st; }
  if ($('status')) new MutationObserver(() => { if (!S.hidden) zStat(); }).observe($('status'), { childList: true, characterData: true, subtree: true });
  function hide() { S.hidden = true; document.body.classList.remove('startopen'); }
  $('stZ').onclick = () => { hide(); setTimeout(() => $('q')?.focus(), 50); };
  $('stB').onclick = () => { hide(); window.EBS_REG?.open(); };
  $('stBs').onclick = e => { const b = e.target.closest('[data-bs]'); if (!b) return; e.stopPropagation(); hide(); window.EBS_REG?.open(b.dataset.bs); };
  $('stData').onclick = () => { hide(); $('dataBtn')?.click(); };
  $('homeBtn').onclick = show;
  window.EBS_START = { show, hide };
  show();
})();
