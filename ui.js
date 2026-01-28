/* capture/ui.js
   Small UI helpers and element references, plus an inline system-existence modal
   so prompts are handled inside the app window instead of window.prompt.
*/
export function createUI(state){
  const $ = s => document.querySelector(s);
  const refs = {
    catalogEl: $('#catalog'),
    qEl: $('#q'),
    filterEl: $('#filter'),
    scanBtn: $('#scanBtn'),
    addAllBtn: $('#addAllBtn'),
    captureBody: $('#captureBody'),
    exportBtn: $('#exportBtn'),
    importBtn: $('#importBtn'),
    fileInput: $('#fileInput'),
    clearBtn: $('#clearBtn'),
    countsEl: $('#counts'),
    preWindow: document.getElementById('preWindow'),
    mainUI: document.getElementById('mainUI'),
    genInvBtn: document.getElementById('genInvBtn'),
    genReportBtn: document.getElementById('genReportBtn'),
    preContinue: document.getElementById('preContinue'),
    backBtn: document.getElementById('backBtn'),
    historyModal: document.getElementById('historyModal'),
    historyList: document.getElementById('historyList'),
    historyTitle: document.getElementById('historyTitle'),
    closeHistory: document.getElementById('closeHistory'),
    // toolbar actions for full-capture PDF/email and indicators
    genPdfAll: document.getElementById('genPdfAll'),
    sendMailAll: document.getElementById('sendMailAll'),
    indicatorsBtn: document.getElementById('indicatorsBtn'),
  };

  // indicators modal showing simple metrics
  const indicatorsModal = document.createElement('div');
  indicatorsModal.style.display = 'none';
  indicatorsModal.style.position = 'fixed';
  indicatorsModal.style.left = '0';
  indicatorsModal.style.top = '0';
  indicatorsModal.style.width = '100%';
  indicatorsModal.style.height = '100%';
  indicatorsModal.style.alignItems = 'center';
  indicatorsModal.style.justifyContent = 'center';
  indicatorsModal.style.padding = '14px';
  indicatorsModal.style.boxSizing = 'border-box';
  indicatorsModal.style.zIndex = '1400';
  indicatorsModal.innerHTML = `
    <div style="width:min(520px,96vw);background:#fff;border-radius:10px;padding:16px;box-shadow:0 20px 40px rgba(0,0,0,0.3);position:relative">
      <button id="indClose" class="small" style="position:absolute;right:12px;top:12px;background:#f3f4f6;color:#111;border:1px solid #e5e7eb">Cerrar</button>
      <h3 style="margin:0 0 8px">Indicadores de Inventario</h3>
      <div id="indContent" style="font-size:14px;color:#222;line-height:1.4"></div>
    </div>
  `;
  document.body.appendChild(indicatorsModal);

  async function showIndicatorsModal(html, chartData){
    const content = indicatorsModal.querySelector('#indContent');
    // If chartData provided, append a canvas container after the html content
    if(chartData && typeof chartData === 'object'){
      // create canvas wrapper and id
      content.innerHTML = `${html}<div style="margin-top:12px"><canvas id="indChart" width="480" height="220" style="max-width:100%"></canvas></div>`;
    } else {
      content.innerHTML = html;
    }

    // show modal
    indicatorsModal.style.display = 'flex';
    const closeBtn = indicatorsModal.querySelector('#indClose');

    // ensure previous chart is destroyed before creating a new one
    if(indicatorsModal._chart){
      try{ indicatorsModal._chart.destroy(); }catch(e){ /* ignore */ }
      indicatorsModal._chart = null;
    }

    // if chartData present, dynamically import Chart.js and render
    if(chartData && typeof chartData === 'object'){
      try{
        // import Chart.js (default export)
        const ChartModule = await import('https://esm.sh/chart.js');
        const ChartLib = ChartModule && (ChartModule.default || ChartModule.Chart || ChartModule);
        const ctx = indicatorsModal.querySelector('#indChart').getContext('2d');
        // simple bar chart with provided labels and values
        const cfg = {
          type: chartData.type || 'bar',
          data: {
            labels: chartData.labels || [],
            datasets: [{
              label: chartData.datasetLabel || 'Indicador',
              data: chartData.values || [],
              backgroundColor: chartData.backgroundColor || chartData.values?.map(v => v >= 0 ? 'rgba(11,92,255,0.8)' : 'rgba(192,57,43,0.8)'),
              borderColor: chartData.borderColor || chartData.values?.map(v => v >= 0 ? 'rgba(11,92,255,1)' : 'rgba(192,57,43,1)'),
              borderWidth: 1
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { beginAtZero: true }
            },
            plugins: {
              legend: { display: !!chartData.showLegend }
            }
          }
        };
        indicatorsModal._chart = new ChartLib(ctx, cfg);
      }catch(err){
        console.warn('No se pudo cargar Chart.js', err);
      }
    }

    // close handler destroys chart to free memory
    closeBtn.onclick = ()=> {
      if(indicatorsModal._chart){
        try{ indicatorsModal._chart.destroy(); }catch(e){/*ignore*/}
        indicatorsModal._chart = null;
      }
      indicatorsModal.style.display = 'none';
    };
  }
  function hideIndicatorsModal(){ indicatorsModal.style.display = 'none'; }

  // create a small inline modal used to confirm / enter system existence
  // appended to the catalog container so it feels contextual.
  const sysModal = document.createElement('div');
  sysModal.style.display = 'none';
  sysModal.style.position = 'absolute';
  sysModal.style.left = '50%';
  sysModal.style.top = '50%';
  sysModal.style.transform = 'translate(-50%,-50%)';
  sysModal.style.background = 'rgba(255,255,255,0.98)';
  sysModal.style.border = '1px solid #eee';
  sysModal.style.padding = '12px';
  sysModal.style.borderRadius = '8px';
  sysModal.style.boxShadow = '0 12px 30px rgba(0,0,0,0.12)';
  sysModal.style.zIndex = '1200';
  sysModal.innerHTML = `
    <div style="min-width:280px">
      <div id="sysModalTitle" style="font-weight:700;margin-bottom:6px;color:#222"></div>
      <div style="display:flex;gap:8px;align-items:center">
        <input id="sysModalInput" type="number" min="0" placeholder="0" style="flex:1;padding:8px;border:1px solid #ddd;border-radius:6px"/>
        <button id="sysModalOk" class="small" style="background:var(--accent);color:#fff;border:none">OK</button>
        <button id="sysModalCancel" class="small" style="background:#f3f4f6;color:#111;border:1px solid #e5e7eb">Cancelar</button>
      </div>
    </div>
  `;
  // ensure container exists and append to body
  document.body.appendChild(sysModal);

  // simple inline calculator modal (returns numeric result or null)
  const calcModal = document.createElement('div');
  calcModal.style.display = 'none';
  // anchor calculator to bottom-right so it doesn't block central content on mobile/small screens
  calcModal.style.position = 'fixed';
  calcModal.style.right = '18px';
  calcModal.style.bottom = '18px';
  calcModal.style.left = 'auto';
  calcModal.style.top = 'auto';
  // royal-blue satin with 40% opacity to match the app accent but softer
  calcModal.style.background = 'rgba(35,78,168,0.4)';
  calcModal.style.border = '1px solid rgba(255,255,255,0.06)';
  calcModal.style.padding = '12px';
  calcModal.style.borderRadius = '8px';
  calcModal.style.boxShadow = '0 12px 30px rgba(0,0,0,0.12)';
  calcModal.style.zIndex = '1300';
  calcModal.innerHTML = `
    <div style="min-width:300px;max-width:92vw">
      <div id="calcTitle" style="font-weight:700;margin-bottom:6px;color:#fff">Calculadora</div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <input id="calcDisplay" type="text" readonly style="padding:10px;border:1px solid rgba(255,255,255,0.12);border-radius:6px;font-size:18px;text-align:right;background:rgba(255,255,255,0.9)" value="0"/>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
          <button class="calcBtn small">7</button><button class="calcBtn small">8</button><button class="calcBtn small">9</button><button class="calcBtn small">÷</button>
          <button class="calcBtn small">4</button><button class="calcBtn small">5</button><button class="calcBtn small">6</button><button class="calcBtn small">×</button>
          <button class="calcBtn small">1</button><button class="calcBtn small">2</button><button class="calcBtn small">3</button><button class="calcBtn small">−</button>
          <button class="calcBtn small">0</button><button class="calcBtn small">.</button><button id="calcEquals" class="small">=</button><button class="calcBtn small">+</button>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button id="calcClear" class="small" style="border:1px solid rgba(255,255,255,0.12)">C</button>
          <button id="calcCancel" class="small" style="border:1px solid rgba(255,255,255,0.12)">Cancelar</button>
          <button id="calcOk" class="small" style="border:1px solid rgba(255,255,255,0.12)">Aceptar</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(calcModal);
  // make calculator buttons appear white for contrast and ensure readable text color
  Array.from(calcModal.querySelectorAll('button')).forEach(b=>{
    b.style.background = '#ffffff';
    b.style.color = '#111';
    b.style.padding = b.style.padding || '8px';
    b.style.borderRadius = b.style.borderRadius || '6px';
  });

  function renderCatalog(list, onAdd, onLeftClick){
    const el = refs.catalogEl;
    el.innerHTML = '';
    const fragment = document.createDocumentFragment();
    list.forEach(it=>{
      const div = document.createElement('div');
      div.className = 'item';
      div.innerHTML = `<div class="left" style="display:flex;align-items:center;gap:8px"><div class="code">${it.code}</div><div class="name">${it.name}</div></div>
        <div class="actions"><input type="number" min="0" value="" placeholder="-" style="width:78px;padding:6px;border-radius:6px;border:1px solid #ddd"/><button class="small add">+</button></div>`;
      const input = div.querySelector('input');
      const leftArea = div.querySelector('.left');
      leftArea.addEventListener('click', ()=> onLeftClick(it, input));
      div.querySelector('.add').addEventListener('click', (ev)=>{ ev.stopPropagation(); onAdd(it, input); });
      fragment.appendChild(div);
    });
    el.appendChild(fragment);
  }

  function showCatalog(visible){
    if(visible) refs.catalogEl.classList.add('visible');
    else refs.catalogEl.classList.remove('visible');
  }

  function showHistoryModal(title, html){
    refs.historyTitle.textContent = title;
    refs.historyList.innerHTML = html;
    refs.historyModal.style.display = 'flex';
  }

  function hideHistoryModal(){
    refs.historyModal.style.display = 'none';
  }

  // expose a modal that accepts a title and default value, returns Promise<number|null>
  function showSystemModal(title, defaultVal = 0){
    return new Promise(resolve=>{
      sysModal.style.display = 'block';
      const titleEl = sysModal.querySelector('#sysModalTitle');
      const inp = sysModal.querySelector('#sysModalInput');
      const ok = sysModal.querySelector('#sysModalOk');
      const cancel = sysModal.querySelector('#sysModalCancel');
      titleEl.textContent = title;
      inp.value = (typeof defaultVal === 'number') ? String(defaultVal) : String(defaultVal || '');
      inp.focus();
      function cleanup(){
        ok.removeEventListener('click', onOk);
        cancel.removeEventListener('click', onCancel);
        sysModal.style.display = 'none';
      }
      function onOk(){
        const v = Math.max(0, parseInt(String(inp.value).trim().replace(/[^0-9\-]/g,''),10) || 0);
        cleanup();
        resolve(v);
      }
      function onCancel(){
        cleanup();
        resolve(null);
      }
      ok.addEventListener('click', onOk);
      cancel.addEventListener('click', onCancel);
      inp.addEventListener('keydown', (ev)=>{
        if(ev.key === 'Enter'){ onOk(); }
        if(ev.key === 'Escape'){ onCancel(); }
      });
    });
  }

  // expose a small calculator modal; returns Promise<{value:number, expr:string}|null>
  function showCalculatorModal(){
    return new Promise(resolve=>{
      calcModal.style.display = 'block';
      const disp = calcModal.querySelector('#calcDisplay');
      const btns = Array.from(calcModal.querySelectorAll('.calcBtn'));
      const eq = calcModal.querySelector('#calcEquals');
      const ok = calcModal.querySelector('#calcOk');
      const cancel = calcModal.querySelector('#calcCancel');
      const clear = calcModal.querySelector('#calcClear');

      let expr = '';
      let lastEvaluatedExpr = ''; // preserve the last expression entered before evaluation

      function updateDisplay(){
        disp.value = expr === '' ? '0' : expr;
      }

      function onBtn(e){
        const v = e.target.textContent.trim();
        // map minus and multiply/divide characters to JS-friendly
        if(v === '×') expr += '*';
        else if(v === '÷') expr += '/';
        else if(v === '−') expr += '-';
        else expr += v;
        updateDisplay();
      }

      function onEquals(){
        try{
          // evaluate safely by allowing digits and operators only
          const safe = expr.replace(/[^0-9+\-*/().]/g,'');
          const res = safe ? Function('"use strict";return ('+safe+ ')')() : 0;
          lastEvaluatedExpr = expr; // keep expression as entered before we replace it with the result
          expr = String(Number(res));
          updateDisplay();
        }catch(err){
          expr = '';
          lastEvaluatedExpr = '';
          updateDisplay();
          alert('Expresión inválida');
        }
      }

      function onOk(){
        let num = Number(disp.value);
        if(Number.isNaN(num)) num = 0;
        // choose expression to report: prefer lastEvaluatedExpr if present, otherwise the current raw expr
        const exprForRecord = lastEvaluatedExpr || expr || String(num);
        cleanup();
        resolve({ value: num, expr: exprForRecord });
      }
      function onCancel(){
        cleanup();
        resolve(null);
      }
      function onClear(){
        expr = '';
        lastEvaluatedExpr = '';
        updateDisplay();
      }

      function cleanup(){
        btns.forEach(b=>b.removeEventListener('click', onBtn));
        eq.removeEventListener('click', onEquals);
        ok.removeEventListener('click', onOk);
        cancel.removeEventListener('click', onCancel);
        clear.removeEventListener('click', onClear);
        calcModal.style.display = 'none';
        expr = '';
        lastEvaluatedExpr = '';
      }

      btns.forEach(b=>b.addEventListener('click', onBtn));
      eq.addEventListener('click', onEquals);
      ok.addEventListener('click', onOk);
      cancel.addEventListener('click', onCancel);
      clear.addEventListener('click', onClear);

      // keyboard support while modal open
      function keyHandler(ev){
        if(ev.key === 'Enter'){ onEquals(); ev.preventDefault(); }
        if(ev.key === 'Escape'){ onCancel(); ev.preventDefault(); }
        if(/^[0-9+\-*/().]$/.test(ev.key)){ expr += ev.key; updateDisplay(); }
      }
      window.addEventListener('keydown', keyHandler);
      // ensure we remove listener when cleanup runs
      const originalCleanup = cleanup;
      cleanup = () => { window.removeEventListener('keydown', keyHandler); originalCleanup(); };
      updateDisplay();
      // focus no-op
    });
  }

  return { refs, renderCatalog, showCatalog, showHistoryModal, hideHistoryModal, showSystemModal, showCalculatorModal, showIndicatorsModal, hideIndicatorsModal };
}