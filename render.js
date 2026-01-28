/* New module: capture/render.js
   Contains rendering logic and row-level handlers extracted from capture/actions.js
   The module exports makeRenderer({ state, ui, helpers }) which returns renderCapture and updateCounts.
*/
export function makeRenderer({ state, ui, helpers = {} }){
  const { refs, showSystemModal } = ui;
  const { showHistoryModal, hideHistoryModal } = helpers;

  // helper to format diff display/class
  function formatDiff(qty, sys){
    const diffVal = (Number(qty||0) - Number(sys||0));
    let diffDisplay = String(diffVal);
    let diffClass = 'zero';
    if (diffVal < 0) { diffDisplay = `−${Math.abs(diffVal)}`; diffClass = 'negative'; }
    else if (diffVal > 0) { diffDisplay = `+${diffVal}`; diffClass = 'positive'; }
    return { diffDisplay, diffClass };
  }

  // render capture table and attach per-row handlers
  function renderCapture(){
    const captureBody = refs.captureBody;
    captureBody.innerHTML = '';
    for(const entry of state.capture.values()){
      entry.history = entry.history || [{qty: entry.qty, when: state.timeNowISO(), note: 'Inicial'}];
      entry.registeredAt = entry.registeredAt || (entry.history[0] && entry.history[0].when) || state.timeNowISO();
      const tr = document.createElement('tr');
      tr.dataset.code = entry.code;
      entry.qtySystem = entry.qtySystem ?? 0;
      const { diffDisplay, diffClass } = formatDiff(entry.qty, entry.qtySystem);
      tr.innerHTML = `<td>${entry.code}</td>
        <td style="cursor:pointer">${entry.name}</td>
        <td style="display:flex;gap:6px;align-items:center">
          <button class="small inc" data-code="${entry.code}" title="Agregar unidades" style="padding:6px 8px">+</button>
          <input type="number" min="0" value="${entry.qty>0?entry.qty:''}" placeholder="-" readonly data-code="${entry.code}" data-field="count" class="count-input" style="width:84px;padding:6px;border-radius:6px;border:1px solid #ddd;cursor:default;background:#fff"/>
        </td>
        <td><input type="number" min="0" value="${entry.qtySystem}" data-code="${entry.code}" data-field="system" style="width:84px;padding:6px;border-radius:6px;border:1px solid #ddd"/></td>
        <td><div class="diff ${diffClass}" data-code="${entry.code}" style="min-width:84px;padding:6px;background:transparent;text-align:left">${diffDisplay}</div></td>
        <td style="display:flex;gap:6px;align-items:center">
          <button class="small view" title="Ver registros" data-code="${entry.code}" style="padding:6px 8px">🔍</button>
          <button class="small kardex" title="Kardex" data-code="${entry.code}" style="padding:6px 8px;background:#fff;color:#0b5;padding:;border:1px solid rgba(0,0,0,0.06)">Kardex</button>
          <button class="small del" data-code="${entry.code}" title="Eliminar" style="background:#fff;color:#c0392b;border:1px solid rgba(0,0,0,0.06);padding:6px 8px;line-height:1">−</button>
        </td>`;
      captureBody.appendChild(tr);
    }

    // attach handlers
    captureBody.querySelectorAll('button.inc').forEach(btn=>{
      btn.onclick = async (e)=>{
        e.stopPropagation();
        const code = btn.dataset.code;
        const rec = state.capture.get(code);
        if(!rec) return;
        const useCalc = confirm('¿Requiere calculadora para esta suma?');
        let add = 0;
        let calcExpr = '';
        if(useCalc && ui.showCalculatorModal){
          const res = await ui.showCalculatorModal();
          if(res === null) return;
          add = Math.max(0, Number(res.value) || 0);
          calcExpr = res.expr || '';
        } else {
          const ans = prompt(`Agregar unidades a ${rec.code} — ${rec.name} (cantidad positiva):`, '1');
          if(ans === null) return;
          add = Math.max(0, parseInt(String(ans).trim().replace(/[^0-9\-]/g,''),10) || 0);
        }
        if(add <= 0){ alert('Cantidad inválida'); return; }
        rec.qty = Number(rec.qty||0) + add;
        rec.history = rec.history || [];
        const note = calcExpr ? `Incremento (botón +) — ${calcExpr}` : 'Incremento (botón +)';
        rec.history.push({ delta: add, qtyAfter: rec.qty, when: state.timeNowISO(), note, calcExpr: calcExpr || '' });
        state.capture.set(code, rec);
        renderCapture(); updateCounts();
      };
    });

    captureBody.querySelectorAll('input[data-field="system"]').forEach(inp=>{
      inp.onchange = ()=>{
        const c = inp.dataset.code;
        const v = Number(inp.value) || 0;
        if(!state.capture.has(c)) return;
        const rec = state.capture.get(c);
        rec.qtySystem = v;
        rec.history = rec.history || [];
        rec.history.push({ deltaSystem: v, qtyAfter: rec.qty, when: state.timeNowISO(), note: 'Existencia sistema editada' });
        state.capture.set(c, rec);
        renderCapture(); updateCounts();
      };
    });

    captureBody.querySelectorAll('.del').forEach(btn=>{
      btn.onclick = ()=>{ state.capture.delete(btn.dataset.code); renderCapture(); updateCounts(); };
    });

    captureBody.querySelectorAll('.view').forEach(btn=>{
      btn.onclick = (ev)=>{
        ev.stopPropagation();
        const code = btn.dataset.code;
        const rec = state.capture.get(code);
        const hist = (rec && rec.history) ? rec.history.slice().reverse() : [];
        if(hist.length === 0){
          showHistoryModal(`Registros — ${code} • ${rec?.name || ''}`, '<div style="color:#666;padding:8px">Sin registros</div>');
          return;
        }
        const rows = hist.map(h=>{
          const time = new Date(h.when).toLocaleString();
          const d = h.delta !== undefined ? (h.delta>0?`<strong style="color:#16a34a">+${h.delta}</strong>`:String(h.delta)) : (h.qty!==undefined?`<strong>(${h.qty})</strong>`:'');
          const note = h.note ? ` — ${h.note}` : '';
          let exprHtml = '';
          if(h.calcExpr){
            const pretty = String(h.calcExpr).replace(/\*/g,'x').replace(/\//g,'÷');
            const val = h.delta !== undefined ? h.delta : (h.qtyAfter ?? '');
            exprHtml = `<div style="color:#333;font-size:13px;margin-top:4px">(${pretty}=${val})</div>`;
          }
          return `<div style="padding:8px;border-bottom:1px solid #efefef">${d}  ${time}<div style="color:#555;font-size:13px;margin-top:4px">Total después: ${h.qtyAfter ?? h.qty ?? ''}${note}</div>${exprHtml}</div>`;
        }).join('');
        showHistoryModal(`Registros — ${code} • ${rec?.name || ''}`, rows);
      };
    });

    captureBody.querySelectorAll('.kardex').forEach(btn=>{
      btn.onclick = (ev)=>{
        ev.stopPropagation();
        const code = btn.dataset.code;
        const rec = state.capture.get(code);
        const regTime = rec?.registeredAt ? new Date(rec.registeredAt).toLocaleString() : 'Desconocida';
        const histHtml = (rec?.history || []).slice().reverse().slice(0,10).map(h=>{
          const t = new Date(h.when).toLocaleString();
          const d = h.delta !== undefined ? (h.delta>0?`<span style="color:#16a34a">+${h.delta}</span>`:String(h.delta)) : '';
          let exprPart = '';
          if(h.calcExpr){
            const pretty = String(h.calcExpr).replace(/\*/g,'x').replace(/\//g,'÷');
            const val = h.delta !== undefined ? h.delta : (h.qtyAfter ?? '');
            exprPart = `<div style="color:#444;font-size:12px;margin-top:4px">(${pretty}=${val})</div>`;
          }
          return `<div style="padding:6px;border-bottom:1px solid #efefef">${d} ${t} <div style="color:#555;font-size:12px">Total: ${h.qtyAfter ?? ''} ${h.note? ' — '+h.note:''}</div>${exprPart}</div>`;
        }).join('');
        const diffVal = Number(rec?.qty || 0) - Number(rec?.qtySystem || 0);
        const diffText = diffVal > 0 ? `+${diffVal}` : String(diffVal);
        const html = `
          <div style="padding:10px;color:#222">
            <div><strong>Código:</strong> ${rec?.code ?? ''}</div>
            <div style="margin-top:6px"><strong>Nombre:</strong> ${rec?.name ?? ''}</div>
            <div style="margin-top:6px"><strong>Registrado en:</strong> ${regTime}</div>

            <div style="margin-top:6px"><strong>Existencia Click Balance:</strong> ${rec?.qtySystem ?? 0}</div>
            <div style="margin-top:6px"><strong>Existencia Real:</strong> ${rec?.qty ?? 0}</div>
            <div style="margin-top:6px"><strong>Diferencias:</strong> ${diffText}</div>

            <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
              <button id="kardexPendingInvoices" class="small" style="background:#fff;color:#111;border:1px solid #e5e7eb;padding:6px 10px">Facturas pendientes de entrega</button>
              <button id="kardexPendingPedido" class="small" style="background:#fff;color:#111;border:1px solid #e5e7eb;padding:6px 10px">Pedido pendiente de facturase</button>
              <button id="kardexEmail" class="small" style="background:#fff;color:#111;border:1px solid #e5e7eb;padding:6px 10px">Enviar por correo</button>
              <button id="kardexPdf" class="small" style="background:#fff;color:#111;border:1px solid #e5e7eb;padding:6px 10px">Generar PDF</button>
            </div>

            <div style="margin-top:10px;color:#666;font-size:13px">Historial reciente:</div>
            <div style="margin-top:6px">${histHtml}</div>
          </div>`;
        showHistoryModal(`Kardex — ${code} • ${rec?.name || ''}`, html);

        setTimeout(()=>{
          const btnInv = document.getElementById('kardexPendingInvoices');
          const btnPed = document.getElementById('kardexPendingPedido');
          const btnMail = document.getElementById('kardexEmail');
          const btnPdf = document.getElementById('kardexPdf');
          if(btnInv){
            btnInv.onclick = ()=>{
              const content = `<div style="padding:10px;color:#222">
                <div style="font-weight:700;margin-bottom:8px">Facturas pendientes de entrega — ${rec?.code ?? ''}</div>
                <div style="color:#555;font-size:13px">No hay facturas pendientes registradas.</div>
              </div>`;
              showHistoryModal(`Facturas pendientes — ${rec?.code ?? ''}`, content);
            };
          }
          if(btnPed){
            btnPed.onclick = ()=>{
              const content = `<div style="padding:10px;color:#222">
                <div style="font-weight:700;margin-bottom:8px">Pedido pendiente de facturase — ${rec?.code ?? ''}</div>
                <div style="color:#555;font-size:13px">No hay pedidos pendientes de facturar registrados.</div>
              </div>`;
              showHistoryModal(`Pedidos pendientes — ${rec?.code ?? ''}`, content);
            };
          }

          if(btnMail){
            btnMail.onclick = ()=>{
              // build a comprehensive kardex email with all metadata and full history
              const lines = [];
              lines.push(`KARDEX DETALLADO`);
              lines.push(`Codigo: ${rec?.code ?? ''}`);
              lines.push(`Nombre: ${rec?.name ?? ''}`);
              lines.push(`Registrado en: ${regTime}`);
              lines.push(`Existencia Click Balance: ${rec?.qtySystem ?? 0}`);
              lines.push(`Existencia Real: ${rec?.qty ?? 0}`);
              const diffVal = Number(rec?.qty || 0) - Number(rec?.qtySystem || 0);
              lines.push(`Diferencia: ${diffVal > 0 ? `+${diffVal}` : String(diffVal)}`);
              lines.push('');
              lines.push(`HISTORIAL (más reciente primero)`);
              const fullHist = (rec?.history || []).slice().reverse();
              if(fullHist.length === 0){
                lines.push('(sin registros)');
              } else {
                fullHist.forEach((h, idx)=>{
                  const when = h.when ? new Date(h.when).toLocaleString() : 'Desconocido';
                  // determine displayed change
                  let changeDesc = '';
                  if(h.delta !== undefined){
                    changeDesc = (h.delta > 0 ? `+${h.delta}` : String(h.delta));
                  } else if(h.deltaSystem !== undefined){
                    changeDesc = `SystemAdj: ${h.deltaSystem}`;
                  } else if(h.qty !== undefined){
                    changeDesc = `Set: ${h.qty}`;
                  } else {
                    changeDesc = '';
                  }
                  const qtyAfter = (h.qtyAfter !== undefined) ? h.qtyAfter : (h.qty !== undefined ? h.qty : '');
                  const note = h.note ? ` — ${h.note}` : '';
                  let expr = '';
                  if(h.calcExpr){
                    const pretty = String(h.calcExpr).replace(/\*/g,'x').replace(/\//g,'÷');
                    expr = ` — cálculo: (${pretty} = ${h.delta ?? h.qtyAfter ?? ''})`;
                  }
                  lines.push(`${idx+1}. ${when} | Cambio: ${changeDesc} | Total después: ${qtyAfter}${note}${expr}`);
                });
              }

              lines.push('');
              lines.push('FIN DEL KARDEX');

              const body = lines.join('\n');
              const to = 'avalenzuela@distribucionessantacruz.com,jnajera@distribucionessantacruz.com';
              const subject = `Kardex detallado — ${rec?.code ?? ''} — ${rec?.name ?? ''}`;
              // open mail client with encoded subject/body
              window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
            };
          }

          if(btnPdf){
            btnPdf.onclick = async ()=>{
              try{
                // dynamic import of jsPDF from esm.sh
                const { jsPDF } = await import('https://esm.sh/jspdf');
                const doc = new jsPDF({ unit: 'pt', format: 'letter' });
                const left = 40;
                let y = 40;
                doc.setFontSize(14);
                doc.text('KARDEX DETALLADO', left, y);
                doc.setFontSize(11);
                y += 24;
                doc.text(`Código: ${rec?.code ?? ''}`, left, y); y += 16;
                doc.text(`Nombre: ${rec?.name ?? ''}`, left, y); y += 16;
                doc.text(`Registrado en: ${regTime}`, left, y); y += 16;
                doc.text(`Existencia Click Balance: ${rec?.qtySystem ?? 0}`, left, y); y += 16;
                doc.text(`Existencia Real: ${rec?.qty ?? 0}`, left, y); y += 16;
                const diffValPdf = Number(rec?.qty || 0) - Number(rec?.qtySystem || 0);
                doc.text(`Diferencia: ${diffValPdf > 0 ? `+${diffValPdf}` : String(diffValPdf)}`, left, y); y += 24;

                doc.setFontSize(12);
                doc.text('HISTORIAL (más reciente primero):', left, y); y += 18;
                const fullHistPdf = (rec?.history || []).slice().reverse();
                if(fullHistPdf.length === 0){
                  doc.setFontSize(10);
                  doc.text('(sin registros)', left, y); y += 14;
                } else {
                  doc.setFontSize(10);
                  fullHistPdf.forEach((h, idx)=>{
                    const when = h.when ? new Date(h.when).toLocaleString() : 'Desconocido';
                    let changeDesc = '';
                    if(h.delta !== undefined){
                      changeDesc = (h.delta > 0 ? `+${h.delta}` : String(h.delta));
                    } else if(h.deltaSystem !== undefined){
                      changeDesc = `SystemAdj: ${h.deltaSystem}`;
                    } else if(h.qty !== undefined){
                      changeDesc = `Set: ${h.qty}`;
                    }
                    const qtyAfter = (h.qtyAfter !== undefined) ? h.qtyAfter : (h.qty !== undefined ? h.qty : '');
                    const note = h.note ? ` — ${h.note}` : '';
                    let expr = '';
                    if(h.calcExpr){
                      const pretty = String(h.calcExpr).replace(/\*/g,'x').replace(/\//g,'÷');
                      expr = ` — cálculo: (${pretty} = ${h.delta ?? h.qtyAfter ?? ''})`;
                    }
                    const line = `${idx+1}. ${when} | Cambio: ${changeDesc} | Total después: ${qtyAfter}${note}${expr}`;
                    // wrap long lines
                    const split = doc.splitTextToSize(line, 520);
                    doc.text(split, left, y);
                    y += 14 * split.length;
                    // paginate if needed
                    if(y > 720){
                      doc.addPage();
                      y = 40;
                    }
                  });
                }

                const fileName = `kardex_${rec?.code ?? 'item'}_${new Date().toISOString().slice(0,19).replace(/[:T]/g,'_')}.pdf`;
                doc.save(fileName);
              }catch(err){
                console.error('Error generating PDF', err);
                alert('No se pudo generar el PDF. Revisa la consola.');
              }
            };
          }
        }, 30);
      };
    });

    if(refs.closeHistory) refs.closeHistory.onclick = ()=> hideHistoryModal();
  }

  function updateCounts(){
    let totalItems = state.capture.size;
    let totalQty = 0;
    for(const v of state.capture.values()) totalQty += Number(v.qty||0);
    refs.countsEl.textContent = `Renglones: ${totalItems} — Total cantidad: ${totalQty}`;
  }

  return { renderCapture, updateCounts };
}