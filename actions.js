/* capture/actions.js
   Refactored: large rendering and many handlers were moved into capture/render.js
   Tombstone: removed large inline renderCapture/updateCounts implementation for maintainability.
   removed function renderCapture() {}
   removed function updateCounts() {}
*/

import loadItems from '../loadItems.js';
import { makeRenderer } from './render.js';

/*
  createActions now acts as a coordinator: it wires state, ui and the renderer,
  keeps small behavior helpers (addToCapture, onCatalogAdd/LeftClick, search, UI wiring),
  and delegates DOM rendering and row-level handlers to capture/render.js via the renderer API.
*/

export function createActions({ state, ui }){
  const { refs, renderCatalog, showCatalog, showHistoryModal, hideHistoryModal } = ui;
  // create renderer instance bound to state and ui
  const renderer = makeRenderer({ state, ui, helpers: { showHistoryModal, hideHistoryModal } });
  const { renderCapture, updateCounts } = renderer;

  function addToCapture(code,name,qty,sysQty){
    if(!code) return;
    const now = state.timeNowISO();
    const existing = state.capture.get(code);
    const prev = existing ?? {code,name,qty:0, registeredAt: now, history: [], qtySystem: 0};
    if(!existing) prev.registeredAt = now;
    if(typeof sysQty === 'number'){
      prev.qtySystem = sysQty;
      prev.history = prev.history || [];
      prev.history.push({ deltaSystem: sysQty, qtyAfter: prev.qty, when: now, note: 'Existencia sistema registrada' });
    }
    const addQty = Number(qty) || 0;
    if(addQty > 0){
      prev.qty = (prev.qty||0) + addQty;
      prev.history = prev.history || [];
      prev.history.push({ delta: addQty, qtyAfter: prev.qty, when: now, note: 'Adición' });
    }
    state.capture.set(code, prev);
    renderCapture();
    updateCounts();
  }

  async function onCatalogLeftClick(it, input){
    const ans = await ui.showSystemModal(`Existencia en Click Balance para ${it.code} — ${it.name}:`, 0);
    if (ans === null) return;
    const sysQty = Math.max(0, Number(ans) || 0);
    addToCapture(it.code, it.name, 0, sysQty);
    refs.qEl.value = '';
    showCatalog(false);
  }

  async function onCatalogAdd(it, input){
    const ans = await ui.showSystemModal(`Existencia en Click Balance para ${it.code} — ${it.name}:`, 0);
    if (ans === null) return;
    const sysQty = Math.max(0, Number(ans) || 0);
    const q = Number(input.value) || 0;
    addToCapture(it.code, it.name, q, sysQty);
  }

  function doSearch(){
    const q = (refs.qEl.value||'').trim().toLowerCase();
    const f = refs.filterEl.value;
    if(!q){
      if(!f){ showCatalog(false); refs.catalogEl.innerHTML=''; return; }
    }
    const res = state.items.filter(it=>{
      if(f && !it.name.toUpperCase().includes(f)) return false;
      if(!q) return true;
      return it.code.toLowerCase().includes(q) || it.name.toLowerCase().includes(q);
    }).slice(0,200);
    if(res.length > 0){
      renderCatalog(res, onCatalogAdd, onCatalogLeftClick);
      showCatalog(true);
    } else {
      showCatalog(false);
      refs.catalogEl.innerHTML = '<div style="padding:8px;color:#888;font-size:13px">Sin coincidencias</div>';
    }
  }

  // wire UI controls (kept concise here)
  if(refs.qEl) refs.qEl.addEventListener('input', doSearch);
  if(refs.filterEl) refs.filterEl.addEventListener('change', doSearch);

  if(refs.scanBtn) refs.scanBtn.addEventListener('click', async ()=>{
    const val = (refs.qEl.value||'').trim();
    if(!val) return;
    const byCode = state.items.find(it=>it.code === val);
    const found = byCode ?? state.items.find(it=> it.code.includes(val) || it.name.toLowerCase().includes(val.toLowerCase()));
    if(found){
      const ans = await ui.showSystemModal(`Existencia en Click Balance para ${found.code} — ${found.name}:`, 0);
      if (ans === null) return;
      const sysQty = Math.max(0, Number(ans) || 0);
      addToCapture(found.code, found.name, 0, sysQty);
      refs.qEl.value='';
      return;
    }
    alert('Artículo no encontrado');
  });

  if(refs.addAllBtn){
    refs.addAllBtn.addEventListener('click', ()=>{
      if(!state.items || state.items.length===0){ alert('No hay artículos cargados'); return; }
      state.items.forEach(it=>{
        if(!state.capture.has(it.code)){
          state.capture.set(it.code, { code: it.code, name: it.name, qty: 0 });
        }
      });
      renderCapture(); updateCounts();
    });
  }

  if(refs.exportBtn){
    refs.exportBtn.addEventListener('click', ()=>{
      if(state.capture.size===0){ alert('No hay captura para exportar'); return; }
      const rows = [['Código','Nombre','Cantidad']];
      for(const v of state.capture.values()) rows.push([v.code, v.name, v.qty]);
      const csv = rows.map(r=> r.map(cell=>`"${String(cell).replace(/"/g,'""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `captura_${new Date().toISOString().slice(0,19).replace(/[:T]/g,'_')}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    });
  }

  // Generate a full-capture PDF (uses jsPDF dynamic import) including kardex/history per product
  if(refs.genPdfAll){
    refs.genPdfAll.addEventListener('click', async ()=>{
      if(state.capture.size === 0){ alert('No hay captura para generar PDF'); return; }
      try{
        const { jsPDF } = await import('https://esm.sh/jspdf');
        const doc = new jsPDF({ unit: 'pt', format: 'letter' });
        const left = 40;
        let y = 40;
        doc.setFontSize(14);
        doc.text('CAPTURA DE INVENTARIO - LISTADO COMPLETO', left, y);
        doc.setFontSize(11);
        y += 24;
        doc.text(`Generado: ${new Date().toLocaleString()}`, left, y);
        y += 18;

        // compute and render indicators summary (Confiabilidad y Exactitud)
        const entries = Array.from(state.capture.values());
        let noDiffCount = 0;
        let exactMatches = 0;
        let totalQty = 0;
        for(const rec of entries){
          const sys = Number(rec.qtySystem ?? 0);
          const real = Number(rec.qty ?? 0);
          if(sys === real) noDiffCount++;
          if(sys === real) exactMatches++;
          totalQty += real;
        }
        const total = entries.length || 1;
        const reliability = Math.round((noDiffCount / total) * 10000) / 100;
        const exactness = Math.round((exactMatches / total) * 10000) / 100;

        doc.setFontSize(12);
        doc.text('Indicadores de Inventario (generado):', left, y);
        y += 16;
        doc.setFontSize(10);
        doc.text(`Total renglones: ${entries.length}`, left, y); y += 14;
        doc.text(`Total unidades (suma existencia real): ${totalQty}`, left, y); y += 14;
        doc.text(`Confiabilidad (sin diferencias / contados): ${reliability}% (${noDiffCount}/${entries.length})`, left, y); y += 14;
        doc.text(`Exactitud (existencia exacta): ${exactness}% (${exactMatches}/${entries.length})`, left, y); y += 18;

        // separator before item list
        doc.setDrawColor(220);
        doc.setLineWidth(0.7);
        doc.line(left, y, 560, y);
        y += 18;

        // iterate entries and print product details + kardex history
        for(let i=0;i<entries.length;i++){
          const rec = entries[i];
          // header for item
          doc.setFontSize(12);
          doc.text(`${rec.code} — ${rec.name}`, left, y);
          y += 16;
          doc.setFontSize(10);
          doc.text(`Registrado en: ${rec.registeredAt ? new Date(rec.registeredAt).toLocaleString() : 'Desconocido'}`, left, y);
          doc.text(`Existencia Click Balance: ${rec.qtySystem ?? 0}`, left + 320, y);
          y += 14;
          doc.text(`Existencia Real: ${rec.qty ?? 0}`, left, y);
          const diffVal = Number(rec.qty || 0) - Number(rec.qtySystem || 0);
          doc.text(`Diferencia: ${diffVal > 0 ? `+${diffVal}` : String(diffVal)}`, left + 320, y);
          y += 16;

          // history section (most recent first). Include full history if reasonable, otherwise limit and indicate truncation.
          doc.setFontSize(11);
          doc.text('Historial (más reciente primero):', left, y);
          y += 14;
          doc.setFontSize(9);
          const fullHist = (rec.history || []).slice().reverse();
          if(fullHist.length === 0){
            doc.text('(sin registros)', left, y);
            y += 12;
          } else {
            // print each history entry, wrap long lines
            for(let hIdx=0; hIdx<fullHist.length; hIdx++){
              const h = fullHist[hIdx];
              const when = h.when ? new Date(h.when).toLocaleString() : 'Desconocido';
              let changeDesc = '';
              if(h.delta !== undefined) changeDesc = (h.delta > 0 ? `+${h.delta}` : String(h.delta));
              else if(h.deltaSystem !== undefined) changeDesc = `SystemAdj: ${h.deltaSystem}`;
              else if(h.qty !== undefined) changeDesc = `Set: ${h.qty}`;
              const qtyAfter = (h.qtyAfter !== undefined) ? h.qtyAfter : (h.qty !== undefined ? h.qty : '');
              const note = h.note ? ` — ${h.note}` : '';
              let expr = '';
              if(h.calcExpr){
                const pretty = String(h.calcExpr).replace(/\*/g,'x').replace(/\//g,'÷');
                expr = ` — cálculo: (${pretty} = ${h.delta ?? h.qtyAfter ?? ''})`;
              }
              const line = `${when} | Cambio: ${changeDesc} | Total después: ${qtyAfter}${note}${expr}`;
              const wrapped = doc.splitTextToSize(line, 520);
              doc.text(wrapped, left, y);
              y += 12 * wrapped.length;
              // paginate if needed
              if(y > 720){
                doc.addPage();
                y = 40;
              }
            }
          }

          // separator
          y += 8;
          doc.setDrawColor(230);
          doc.setLineWidth(0.5);
          doc.line(left, y, 560, y);
          y += 12;

          if(y > 720 && i < entries.length - 1){
            doc.addPage();
            y = 40;
          }
        }

        const fileName = `captura_completa_kardex_${new Date().toISOString().slice(0,19).replace(/[:T]/g,'_')}.pdf`;
        doc.save(fileName);
      }catch(err){
        console.error('Error generating full PDF', err);
        alert('No se pudo generar el PDF. Revisa la consola.');
      }
    });
  }

  // Send full-capture by opening mail client with prefilled body to given addresses
  if(refs.sendMailAll){
    refs.sendMailAll.addEventListener('click', ()=>{
      if(state.capture.size === 0){ alert('No hay captura para enviar'); return; }
      const to = 'avalenzuela@distribucionessantacruz.com,jnajera@distribucionessantacruz.com';
      const subject = `Captura de inventario — ${new Date().toLocaleString()}`;
      const lines = [];
      lines.push('CAPTURA DE INVENTARIO - LISTADO COMPLETO');
      lines.push(`Generado: ${new Date().toLocaleString()}`);
      lines.push('');
      lines.push('Código | Nombre | Existencia Click Balance | Existencia Real');
      for(const rec of state.capture.values()){
        lines.push(`${rec.code} | ${rec.name} | ${rec.qtySystem ?? 0} | ${rec.qty ?? 0}`);
      }
      lines.push('');
      lines.push('FIN DEL REPORTE');
      const body = lines.join('\n');
      // Use mailto to open user's mail client with the body encoded
      window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    });
  }

  // Indicators: compute basic inventory reliability and exactness, show via UI modal
  if(refs.indicatorsBtn && ui.showIndicatorsModal){
    refs.indicatorsBtn.addEventListener('click', ()=> {
      const total = state.capture.size || 0;
      if(total === 0){
        ui.showIndicatorsModal('<div style="color:#666;padding:8px">No hay datos en la captura para calcular indicadores.</div>');
        return;
      }
      let noDiffCount = 0;
      let exactMatches = 0;
      let totalQty = 0;
      for(const rec of state.capture.values()){
        const sys = Number(rec.qtySystem ?? 0);
        const real = Number(rec.qty ?? 0);
        // count products without differences (sys === real)
        if(sys === real) noDiffCount++;
        if(sys === real) exactMatches++;
        totalQty += real;
      }
      // Confiabilidad = productos sin diferencias / productos contados
      const reliability = Math.round((noDiffCount / total) * 10000) / 100; // two decimals
      // Exactitud: percent of items where system == real (same as noDiffCount here)
      const exactness = Math.round((exactMatches / total) * 10000) / 100;
      const html = `
        <div style="display:flex;flex-direction:column;gap:8px">
          <div><strong>Total renglones:</strong> ${total}</div>
          <div><strong>Total unidades (suma existencia real):</strong> ${totalQty}</div>
          <div style="margin-top:6px"><strong>Confiabilidad (sin diferencias / contados):</strong> ${reliability}% (${noDiffCount}/${total})</div>
          <div><strong>Exactitud (existencia exacta):</strong> ${exactness}% (${exactMatches}/${total})</div>
          <div style="color:#666;font-size:13px;margin-top:8px">Confiabilidad mide el porcentaje de productos sin diferencias entre Existencia Real y Existencia Click Balance; Exactitud mide coincidencia exacta entre ambas.</div>
        </div>
      `;
      ui.showIndicatorsModal(html);
    });
  }

  if(refs.importBtn && refs.fileInput){
    refs.importBtn.addEventListener('click', ()=> refs.fileInput.click());
    refs.fileInput.addEventListener('change', async (e)=>{
      const f = e.target.files[0];
      if(!f) return;
      const txt = await f.text();
      const lines = txt.split(/\r?\n/).filter(Boolean);
      for(const ln of lines.slice(1)){
        const parts = ln.split(',');
        if(parts.length < 3) continue;
        const code = parts[0].replace(/(^"|"$)/g,'').trim();
        const name = parts[1].replace(/(^"|"$)/g,'').trim();
        const qty = Number(parts[2].replace(/(^"|"$)/g,'').trim()) || 0;
        if(!code) continue;
        state.capture.set(code, {code,name,qty});
      }
      renderCapture(); updateCounts();
      refs.fileInput.value = '';
    });
  }

  if(refs.clearBtn) refs.clearBtn.addEventListener('click', ()=>{
    if(!confirm('Limpiar captura?')) return;
    state.capture.clear(); renderCapture(); updateCounts();
  });

  // navigation buttons
  function navigateToCapture(){
    if(refs.preWindow) refs.preWindow.style.display = 'none';
    if(refs.mainUI) refs.mainUI.style.display = '';
    if(refs.qEl) refs.qEl.focus();
  }
  if(refs.backBtn){
    refs.backBtn.addEventListener('click', ()=>{
      if(!confirm('Regresar a la pantalla de módulos?')) return;
      if(refs.mainUI) refs.mainUI.style.display = 'none';
      if(refs.preWindow) refs.preWindow.style.display = '';
      if(refs.qEl) refs.qEl.blur();
    });
  }
  if(refs.genInvBtn) refs.genInvBtn.addEventListener('click', ()=>{ alert('Generar Inventarios — módulo en construcción. Abriendo Captura de Inventario.'); navigateToCapture(); });
  if(refs.genReportBtn) refs.genReportBtn.addEventListener('click', ()=>{ alert('Generar Reportes — módulo en construcción. Abriendo Captura de Inventario.'); navigateToCapture(); });
  if(refs.preContinue) refs.preContinue.addEventListener('click', ()=> navigateToCapture());

  // loader
  async function loadAndInit(){
    try{
      const loaded = await loadItems();
      state.items.splice(0, state.items.length, ...loaded);
      // show initial catalog slice
      renderCatalog(state.items.slice(0,200), onCatalogAdd, onCatalogLeftClick);
      updateCounts();
    }catch(err){
      console.error('Failed to load items.json', err);
    }
  }

  return {
    addToCapture,
    renderCapture,
    renderCatalog,
    loadAndInit,
    updateCounts
  };
}