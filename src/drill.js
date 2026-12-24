// Opening/closing the drill changes the hero grid (trajectory moves below and becomes full width),
// so every visible chart is resized to its container; the waterfall is redrawn if its width changed.
function resizeForLayout(){
  var bw = $('cBridge') ? $('cBridge').clientWidth : 0;
  var bridgeStale = charts.cBridge && bw > 0 && charts.cBridge.getWidth() !== bw;
  Object.keys(charts).forEach(function(k){
    var el = charts[k].getDom(); if (!el) return;
    var w = el.clientWidth, h = el.clientHeight;
    if (w > 0 && h > 0 && (charts[k].getWidth() !== w || charts[k].getHeight() !== h)) charts[k].resize();
  });
  if (bridgeStale && !DRILL) renderBridge(view());
}

// =====================================================================
// Drill-down: click a waterfall bar to open its detail inside the waterfall panel.
// Income Taxes -> tax calendar (monthly stacked columns by Daily Master row + aligned table).
// Payroll & Benefits / Customer Collections -> same pattern with a few dummy component rows.
// Other bars -> Prior / Current / Variance summary.
// =====================================================================
var COMP = D.components || {};
var DRILL = null; // { key, basis:'var'|'cur', mode:'current'|'prior'|'var', iso:null|rowKey, month:null|int, scroll:0 }
var BRIDGE_BARS = [];   // category index -> bar descriptor for the waterfall currently drawn
var TAX_COLORS = { domestic_tax:'#22d3ee', french_rebate:'#818cf8', french_tax:'#a78bfa', swiss_tax:'#f472b6', swiss_tax_refund:'#34d399',
  italian_rebate:'#fbbf24', belgian_rebate:'#fb923c', canada_tax:'#60a5fa', japan_tax:'#c084fc' };
var COMP_COLORS = ['#22d3ee', '#818cf8', '#fbbf24', '#34d399', '#f472b6'];
var SHORT_NAME = { collections:'Customer Collections', payroll:'Payroll & Benefits', vendor:'Vendor AP & Opex', taxes:'Income Taxes', capex:'CapEx', ma:'M&A / Licensing', debt:'CP & Debt', dividends:'Dividends', buybacks:'Share Buybacks', intercompany:'Intercompany' };
function keyOfName(n){ for (var k in SHORT_NAME) if (SHORT_NAME[k] === n) return k; return null; }
function hasComps(k){ return !!(COMP[k] && COMP[k].rows && COMP[k].rows.length); }
function compRows(k, e){
  return COMP[k].rows.filter(function(r){ return e === 'Consolidated' || !r.entity || r.entity === e; });
}
function compSeries(k, snap, e, rowKey){
  var c = COMP[k] && COMP[k][snap] && COMP[k][snap][e];
  var base = c && c[rowKey] ? c[rowKey] : new Array(12).fill(0);
  if (snap === 'current' && scenarioActive() && D.current[e] && D.current[e][k]) {
    var shown = scenarioLines(e)[k];
    return base.map(function(x, m){ var b = D.current[e][k][m]; return Math.abs(shown[m] - b) < 0.001 ? x : (Math.abs(b) < 0.001 ? x : r1(x * shown[m] / b)); });
  }
  return base;
}
// months behind the waterfall bar for the current bridge mode
function scopeMonths(){
  var idx = periodIdx(), last = idx[idx.length-1];
  if (S.bridgeMode === 'ytd') return ML.map(function(_,i){return i;}).filter(function(i){ return i <= last; });
  return idx.slice();
}
function scopeName(){
  var idx = periodIdx(), last = idx[idx.length-1];
  if (S.bridgeMode === 'ytd') return last === 0 ? ML[0] + ' ' + YR + ' (YTD)' : 'Jan–' + ML[last] + ' ' + YR + ' (YTD)';
  return periodName();
}
function bridgeModeName(){ return S.bridgeMode === 'levels' ? 'Cash Flow Levels' : (S.bridgeMode === 'ytd' ? 'Cumulative YTD' : 'Period View'); }
function sumIdx(a, idx){ return r1(sum(idx.map(function(m){ return a[m]; }))); }
function curLabel(v){ if (BUDGET) return budgetName(v); return v.active ? 'What-If' : 'Current'; }

// value of a waterfall bar for a line key: variance (Period / YTD) or current level (Cash Flow Levels)
function barValue(v, k, basis){
  var ms = scopeMonths();
  if (basis === 'cur') return sumIdx(v.shown[k], ms);
  return r1(sumIdx(v.shown[k], ms) - sumIdx(v.prior[k], ms));
}

// ---------------------------------------------------------------- Cash Flow Levels waterfall
function levelSteps(v){
  var ms = scopeMonths(), first = ms[0], last = ms[ms.length-1], steps = [];
  FLOW.forEach(function(k){
    var val = sumIdx(v.shown[k], ms);
    if (Math.abs(val) >= 0.05) steps.push({ name:SHORT[k], key:k, value:val, kind:LINE[k].section.toLowerCase(), notes:[] });
  });
  return { steps:steps, first:first, last:last, months:ms };
}
function renderLevels(v){
  var b = levelSteps(v), e = v.e, ms = b.months;
  var startVal = v.shown.beginning[b.first], endVal = v.shown.ending[b.last];
  var cats = ['Opening Cash'], base = [0], rise = ['-'], fall = ['-'], tot = [startVal], labels = [{v:startVal, kind:'total'}];
  var run = startVal, minY = Math.min(startVal, endVal, 0), maxY = Math.max(startVal, endVal);
  b.steps.forEach(function(s){
    cats.push(s.name);
    var from = run, to = r1(run + s.value); run = to;
    minY = Math.min(minY, from, to); maxY = Math.max(maxY, from, to);
    if (s.value >= 0) { base.push(from); rise.push(s.value); fall.push('-'); }
    else { base.push(to); rise.push('-'); fall.push(-s.value); }
    tot.push('-'); labels.push({v:s.value, kind:s.value>=0?'pos':'neg'});
  });
  cats.push('Ending Cash');
  base.push(0); rise.push('-'); fall.push('-'); tot.push(endVal); labels.push({v:endVal, kind:'total'});
  var stepsMeta = [null].concat(b.steps, [null]);
  BRIDGE_BARS = stepsMeta.map(function(s){ return s ? { key:s.key, basis:'cur', value:s.value } : null; });
  var narrow = $('cBridge').clientWidth < 560;
  var span = Math.max(1, maxY - minY);
  var yMin = Math.floor((minY - span*0.12) / 500) * 500, yMax = Math.ceil((maxY + span*0.14) / 500) * 500;
  var endColor = v.active ? C.what : C.cur;
  var opt = {
    animationDuration: 500,
    grid:{ left: narrow ? 56 : 68, right: narrow ? 10 : 18, top:34, bottom: narrow ? 78 : 64 },
    tooltip: Object.assign({}, TIP, { trigger:'item', formatter:function(p){ return bridgeTip(v, p.dataIndex, stepsMeta, cats, startVal, endVal); } }),
    xAxis:{ type:'category', data:cats, axisLine:{lineStyle:{color:'rgba(148,163,184,.25)'}}, axisTick:{show:false}, axisLabel:Object.assign({}, AXIS_LBL, { fontFamily:'Inter, sans-serif', interval:0, fontSize: narrow ? 9 : 11, rotate: narrow ? 55 : (cats.length>7 ? 24 : 0), width: narrow ? 90 : 92, overflow: narrow ? 'break' : 'break', lineHeight:12, formatter: narrow ? function(x){ return x.replace(' Ending Cash','').replace('Opening Cash','Opening').replace('Customer Collections','Collections').replace('Payroll & Benefits','Payroll').replace('Vendor AP & Opex','Vendor AP').replace('Share Buybacks','Buybacks').replace('M&A / Licensing','M&A'); } : undefined }) },
    yAxis:{ type:'value', min:yMin, max:yMax, axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return fmt(x); } }), splitLine:{lineStyle:{color:C.grid}}, name:'$M', nameTextStyle:{color:'#64748b', fontSize:10} },
    series:[
      { type:'bar', stack:'wf', data:base, itemStyle:{color:'transparent'}, emphasis:{itemStyle:{color:'transparent'}}, silent:true, tooltip:{show:false} },
      { name:'Inflow', type:'bar', stack:'wf', data:rise, barMaxWidth:46, cursor:'pointer', itemStyle:{ borderRadius:[5,5,2,2], color:grad('#34d399','rgba(16,185,129,.35)'), shadowBlur:12, shadowColor:'rgba(16,185,129,.35)' } },
      { name:'Outflow', type:'bar', stack:'wf', data:fall, barMaxWidth:46, cursor:'pointer', itemStyle:{ borderRadius:[2,2,5,5], color:grad('rgba(244,63,94,.40)','#f43f5e'), shadowBlur:12, shadowColor:'rgba(244,63,94,.30)' } },
      { name:'Total', type:'bar', stack:'wf', data:tot.map(function(x,i){ if (x==='-') return '-'; return { value:x, itemStyle:{ borderRadius:[5,5,2,2], color: i===0 ? grad('#94a3b8','rgba(100,116,139,.35)') : grad(endColor, v.active ? 'rgba(192,132,252,.3)' : 'rgba(34,211,238,.28)'), shadowBlur:16, shadowColor: i===0 ? 'rgba(148,163,184,.3)' : (v.active?'rgba(192,132,252,.5)':'rgba(34,211,238,.5)') } }; }), barMaxWidth:50 },
      { type:'custom', silent:true, data: labels.map(function(l,i){ return [i, l.v, l.kind]; }), renderItem:function(params, api){
          var i = api.value(0), kind = api.value(2), val = api.value(1);
          var top;
          if (kind==='total') top = api.coord([i, val])[1];
          else { var bi = base[i]; top = api.coord([i, kind==='pos' ? bi + val : bi])[1]; }
          var x = api.coord([i, 0])[0];
          var txt = kind==='total' ? '$' + fmt(val) + 'M' : sgn(val);
          var col = kind==='total' ? (i===0 ? '#e2e8f0' : (v.active ? '#e9d5ff' : '#a5f3fc')) : (kind==='pos' ? '#6ee7b7' : '#fda4af');
          if (narrow) return { type:'text', x:x, y:top - 7, rotation: Math.PI/2, style:{ text: txt, fill: col, font:'600 9.5px "SF Mono", Consolas, monospace', align:'left', verticalAlign:'middle' } };
          return { type:'text', x:x, y:top - 9, style:{ text: txt, fill: col, font:'600 11.5px "SF Mono", Consolas, monospace', align:'center', verticalAlign:'bottom' } };
        } },
      { type:'custom', silent:true, data:[[0]], renderItem:function(){ return { type:'group', children:[] }; },
        markLine:{ silent:true, symbol:'none', lineStyle:{ color:'rgba(148,163,184,.35)', type:'dotted', width:1 }, label:{ show:false },
          data: connectorData(startVal, b.steps) } }
    ]
  };
  setChartOption('cBridge', opt, true);
  $('bridgeTitle').textContent = BUDGET ? 'Cash Flow Waterfall — ' + budgetName(v) + (v.active ? ' Scenario (' + BUDGET_LABEL + ')' : '') : 'Cash Flow Waterfall — ' + curLabel(v) + ' Forecast (' + M.current_cycle + ')';
  $('bridgeSub').textContent = e + ' · ' + scopeName() + ' · opening cash $' + fmt(startVal) + 'M + each cash flow line = ending cash $' + fmt(endVal) + 'M · click Income Taxes, Payroll or Collections to drill into detail';
}

// ---------------------------------------------------------------- hover preview
function pvRow(label, val, color, signed){
  return '<div class="pvrow"><span>' + (color ? '<i class="sw" style="background:' + color + '"></i>' : '') + esc(label) + '</span><span>' + (signed ? sgn(val,1) : fmt(val,1)) + '</span></div>';
}
function bridgeTip(v, i, stepsMeta, cats, startVal, endVal){
  var s = stepsMeta[i], e = v.e, ms = scopeMonths();
  if (!s) {
    var val = i===0 ? startVal : endVal;
    return '<div class="tt">' + esc(cats[i]) + ' · ' + scopeName() + '</div><div style="font-family:monospace">$' + fmt(val,1) + 'M</div>';
  }
  var k = s.key || keyOfName(s.name);
  var basis = S.bridgeMode === 'levels' ? 'cur' : 'var';
  if (k && hasComps(k)) return compPreview(v, k, basis, s);
  if (s.kind === 'carry' || !k) {
    var h0 = '<div style="font-weight:700;margin-bottom:4px">' + esc(s.name) + ' <span style="font-family:monospace">' + sgn(s.value,1) + 'M</span></div>';
    if (s.note) h0 += '<div style="color:#fde68a;line-height:1.4">' + esc(s.note) + '</div>';
    return h0;
  }
  // plain bar: prior / current / variance preview
  var cur = sumIdx(v.shown[k], ms), pri = sumIdx(v.prior[k], ms), dv = r1(cur - pri);
  var h = '<div class="pv"><div class="pvh"><span>' + esc(LINE[k].label) + '</span><span style="color:#94a3b8;font-weight:500">' + esc(scopeName()) + '</span></div>';
  h += '<div class="pvbig" style="color:' + (s.value>=0?'#6ee7b7':'#fda4af') + '">' + (basis==='cur' ? fmt(s.value,1) : sgn(s.value,1)) + 'M</div>';
  if (BUDGET) h += pvRow(budgetName(v), cur);
  else h += pvRow(curLabel(v) + ' forecast', cur) + pvRow('Prior forecast', pri) + pvRow('Variance', dv, null, true);
  (s.notes||[]).slice(0,4).forEach(function(n){ h += '<div style="color:#cbd5e1;line-height:1.4;margin-top:3px">' + esc(n) + '</div>'; });
  if (s.timing) h += '<div style="color:#fbbf24;margin-top:4px">◷ Includes timing-shift items</div>';
  h += '<div class="pvhint">' + (BUDGET ? 'Click for monthly ' + esc(BUDGET_LABEL) + ' detail →' : 'Click for Prior / Current / Variance detail →') + '</div></div>';
  return h;
}
function compPreview(v, k, basis, s){
  var e = v.e, ms = scopeMonths(), rows = compRows(k, e), signed = basis === 'var';
  var val = function(row, snap){ return sumIdx(compSeries(k, snap, e, row.key), ms); };
  var cur = sumIdx(v.shown[k], ms), pri = sumIdx(v.prior[k], ms), dv = r1(cur - pri);
  var items = rows.map(function(r){
    var c = val(r, 'current'), p = val(r, 'prior');
    return { r:r, cur:c, pri:p, v: basis==='var' ? r1(c - p) : c };
  });
  var h = '<div class="pv"><div class="pvh"><span>' + esc(LINE[k].label) + '</span><span style="color:#94a3b8;font-weight:500">' + esc(e) + ' · ' + esc(scopeName()) + '</span></div>';
  if (basis === 'var') {
    h += '<div class="pvbig" style="color:' + (dv>0.05?'#6ee7b7':(dv<-0.05?'#fda4af':'#e2e8f0')) + '">' + sgn(dv,1) + 'M <span style="font-size:11px;color:#94a3b8;font-weight:500">variance vs Prior</span></div>';
    h += pvRow(curLabel(v) + ' forecast', cur) + pvRow('Prior forecast', pri);
  } else {
    h += '<div class="pvbig" style="color:' + (cur<0?'#fda4af':'#6ee7b7') + '">' + fmt(cur,1) + 'M <span style="font-size:11px;color:#94a3b8;font-weight:500">' + (BUDGET ? esc(budgetName(v)) : esc(curLabel(v).toLowerCase()) + ' forecast') + '</span></div>';
    if (!BUDGET) h += pvRow('Prior forecast', pri) + pvRow('Variance vs Prior', dv, null, true);
  }
  if (k === 'taxes' && e === 'Consolidated') {
    var entTax = function(en){
      var curA = scenarioActive() ? scenarioLines(en).taxes : D.current[en].taxes;
      return basis==='var' ? r1(sumIdx(curA, ms) - sumIdx(D.prior[en].taxes, ms)) : sumIdx(curA, ms);
    };
    var on = entTax('Onshore'), off = entTax('Offshore');
    var tot = Math.abs(on) + Math.abs(off) || 1;
    h += '<div class="pvsec">Domestic vs Offshore</div><div class="pvsplit"><i style="width:' + (Math.abs(on)/tot*100).toFixed(1) + '%;background:#22d3ee"></i><i style="width:' + (Math.abs(off)/tot*100).toFixed(1) + '%;background:#818cf8"></i></div>';
    h += pvRow('Domestic (Onshore 4ZT2)', on, '#22d3ee', signed) + pvRow('Offshore (4ZT1)', off, '#818cf8', signed);
  }
  var top = items.filter(function(x){ return Math.abs(x.v) >= 0.05; }).sort(function(a,b){ return Math.abs(b.v) - Math.abs(a.v); }).slice(0,3);
  if (top.length) {
    h += '<div class="pvsec">' + (basis==='var' ? 'Largest component variances' : 'Largest components') + '</div>';
    top.forEach(function(x){ h += pvRow(x.r.label, x.v, TAX_COLORS[x.r.key] || null, signed); });
  } else if (basis === 'var') {
    h += '<div class="pvsec">Components</div><div style="color:#94a3b8;font-size:11.5px">No component changed vs Prior in this selection.</div>';
  }
  h += '<div class="pvhint">Click to see the ' + (k==='taxes' ? 'tax calendar' : esc(SHORT[k].toLowerCase()) + ' breakdown') + ' →</div></div>';
  return h;
}

// ---------------------------------------------------------------- open / close
function openDrill(key, basis){
  DRILL = { key:key, basis:basis, mode: basis === 'var' ? 'var' : 'current', iso:null, month:null };
  render();
  scrollToDrill();
}
function stickyOffset(){ var tb = document.querySelector('.topbar'); return (tb ? tb.getBoundingClientRect().height : 0) + 10; }
function scrollToDrill(){
  var card = $('drillView').closest('section');
  if (!card) return;
  var y = card.getBoundingClientRect().top + window.scrollY - stickyOffset();
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}
function closeDrill(){
  DRILL = null;
  render();
}
function bindBridgeClicks(){
  var c = chart('cBridge');
  // Remove only our own previous handlers: zr.off('mousemove') with no handler would also drop
  // ECharts' own mousemove listener, which is what shows the hover tooltip.
  if (BRIDGE_CLICK_H) c.off('click', BRIDGE_CLICK_H);
  if (BRIDGE_MOVE_H) c.getZr().off('mousemove', BRIDGE_MOVE_H);
  BRIDGE_CLICK_H = function(p){
    if (p.componentType !== 'series') return;
    var b = BRIDGE_BARS[p.dataIndex];
    if (!b || !b.key) return;
    openDrill(b.key, b.basis);
  };
  c.on('click', BRIDGE_CLICK_H);
  BRIDGE_MOVE_H = function(ev){
    var pt = [ev.offsetX, ev.offsetY];
    var over = false;
    try {
      if (c.containPixel('grid', pt)) {
        var gi = c.convertFromPixel({ gridIndex:0 }, pt)[0];
        var idx = Math.round(gi);
        if (BRIDGE_BARS[idx] && BRIDGE_BARS[idx].key) over = true;
      }
    } catch (err) {}
    c.getZr().setCursorStyle(over ? 'pointer' : 'default');
  };
  c.getZr().on('mousemove', BRIDGE_MOVE_H);
}
var BRIDGE_CLICK_H = null, BRIDGE_MOVE_H = null;

// ---------------------------------------------------------------- drill rendering
function drillMonthsData(v, k){
  // returns { current:[12], prior:[12], rows:[{key,label,entity,color,cur:[12],pri:[12]}] }
  var e = v.e, rows = [];
  if (hasComps(k)) {
    compRows(k, e).forEach(function(r, i){
      rows.push({ key:r.key, label:r.label, entity:r.entity || '', refund: !!r.refund, color: k==='taxes' ? (TAX_COLORS[r.key] || COMP_COLORS[i % COMP_COLORS.length]) : COMP_COLORS[i % COMP_COLORS.length],
        cur: compSeries(k, 'current', e, r.key), pri: compSeries(k, 'prior', e, r.key) });
    });
  }
  return rows;
}
function modeVals(row, mode){
  if (mode === 'current') return row.cur;
  if (mode === 'prior') return row.pri;
  return row.cur.map(function(x, m){ return r1(x - row.pri[m]); });
}
function modeName(v, mode){ if (BUDGET) return budgetName(v) + (v.active ? ' Scenario · ' + BUDGET_LABEL : ''); return mode === 'current' ? curLabel(v) + ' Forecast · ' + M.current_cycle : (mode === 'prior' ? 'Prior Forecast · ' + M.prior_cycle : curLabel(v) + ' − Prior'); }

function renderDrill(v){
  var host = $('drillView'), card = host.closest('section');
  var hero = document.querySelector('.grid-hero');
  if (!DRILL) {
    host.hidden = true; host.innerHTML = '';
    $('cBridge').style.display = '';
    card.querySelector('.phead').style.display = '';
    if (hero) hero.classList.remove('drill-open');
    document.body.classList.remove('drill-open');
    resizeForLayout();
    return;
  }
  host.hidden = false;
  $('cBridge').style.display = 'none';
  card.querySelector('.phead').style.display = 'none';
  if (hero) hero.classList.add('drill-open');
  document.body.classList.add('drill-open');
  resizeForLayout();
  if (hasComps(DRILL.key)) renderCompDrill(v, host); else renderSimpleDrill(v, host);
}

function drillHeader(v, k, titleHtml, subHtml, withToggle){
  var basisTxt = DRILL.basis === 'var' ? 'Variance Waterfall · ' + bridgeModeName() : 'Cash Flow Waterfall';
  var h = '<div class="drill-bar"><button class="drill-back" id="drillBack" type="button" title="Back to the waterfall (Esc)">← Back to Waterfall</button>'
    + '<div class="crumb"><a id="crumbBack">Waterfall</a><span class="sep">›</span><span>' + esc(basisTxt) + '</span><span class="sep">›</span><b>' + esc(LINE[k].label) + '</b><span class="sep">·</span><span>' + esc(v.e) + ' · ' + esc(scopeName()) + '</span></div>';
  if (withToggle && !BUDGET) {
    h += '<div class="drill-tools"><div class="seg small" id="drillMode">'
      + '<button data-dm="current" class="' + (DRILL.mode==='current'?'on':'') + '">' + esc(curLabel(v)) + '</button>'
      + '<button data-dm="prior" class="' + (DRILL.mode==='prior'?'on':'') + '">Prior</button>'
      + '<button data-dm="var" class="' + (DRILL.mode==='var'?'on':'') + '">Variance</button></div></div>';
  }
  h += '</div><div class="drill-head"><div><div class="drill-title">' + titleHtml + '</div><div class="drill-sub">' + subHtml + '</div></div><div id="drillRecon"></div></div>';
  return h;
}
function bindDrillCommon(v){
  var b = $('drillBack'); if (b) b.onclick = closeDrill;
  var a = $('crumbBack'); if (a) a.onclick = closeDrill;
  document.querySelectorAll('#drillMode button').forEach(function(btn){ btn.onclick = function(){ DRILL.mode = btn.dataset.dm; DRILL.iso = null; render(); }; });
}

function heatBg(val, maxAbs, mode){
  if (Math.abs(val) < 0.05 || !maxAbs) return '';
  var a = Math.min(1, Math.abs(val) / maxAbs);
  if (mode === 'var') {
    var al = (0.08 + 0.42 * Math.pow(a, .8)).toFixed(3);
    return val > 0 ? 'background:rgba(16,185,129,' + al + ');' : 'background:rgba(244,63,94,' + al + ');';
  }
  var alpha = (0.06 + 0.40 * Math.pow(a, .75)).toFixed(3);
  return val > 0 ? 'background:rgba(52,211,153,' + alpha + ');' : 'background:rgba(129,140,248,' + alpha + ');';
}

function renderCompDrill(v, host){
  var k = DRILL.key, e = v.e, mode = DRILL.mode, scope = scopeMonths(), inScope = {};
  scope.forEach(function(m){ inScope[m] = 1; });
  var rows = drillMonthsData(v, k);
  var signed = mode === 'var';
  var line = mode === 'current' ? v.shown[k] : (mode === 'prior' ? v.prior[k] : v.shown[k].map(function(x, m){ return r1(x - v.prior[k][m]); }));
  var rowVals = rows.map(function(r){ return modeVals(r, mode); });
  // reconciliation: components vs line, every month; drill total vs waterfall bar
  var maxErr = 0;
  for (var m = 0; m < 12; m++) maxErr = Math.max(maxErr, Math.abs(sum(rowVals.map(function(a){ return a[m]; })) - line[m]));
  var drillTotal = sumIdx(line, scope);
  var bar = barValue(v, k, DRILL.basis);
  var reconOk = maxErr < 0.051 && (mode === (DRILL.basis === 'var' ? 'var' : 'current') ? Math.abs(drillTotal - bar) < 0.051 : true);
  var matchesBar = mode === (DRILL.basis === 'var' ? 'var' : 'current');

  var isTax = k === 'taxes';
  var title = isTax ? 'Tax Calendar — Income Taxes by Daily Master Row' : esc(LINE[k].label) + ' — Component Breakdown';
  var sub = esc(e) + ' · ' + esc(modeName(v, mode)) + ' · monthly columns by ' + (isTax ? 'Daily Master tax row' : 'component') + ' · USD millions · '
    + (signed ? 'Variance = ' + esc(curLabel(v)) + ' − Prior; a payment that moved between months shows opposite signs in the two months (◷)' : 'payments and rebates are negative (below zero); ' + (isTax ? 'only the Swiss Tax Refund is positive' : 'receipts are positive'));
  var h = drillHeader(v, k, title, sub, true);

  // KPI strip
  var curT = sumIdx(v.shown[k], scope), priT = sumIdx(v.prior[k], scope), varT = r1(curT - priT);
  var fyCur = sum(v.shown[k]), fyPri = sum(v.prior[k]);
  var kpis = [];
  kpis.push({ l:(mode==='var' ? 'Variance' : (mode==='prior' ? 'Prior' : curLabel(v))) + ' · ' + scopeName(), v: signed ? sgn(drillTotal,1) : fmt(drillTotal,1), s: matchesBar ? 'matches the waterfall bar' : 'opened from the ' + (DRILL.basis==='var' ? 'variance' : 'cash flow') + ' bar (' + (DRILL.basis==='var' ? sgn(bar,1) : fmt(bar,1)) + ')', hero:true, c:'#22d3ee' });
  if (isTax && e === 'Consolidated') {
    var ent = function(en){ var a = mode==='prior' ? D.prior[en].taxes : (mode==='current' ? D.current[en].taxes : D.current[en].taxes.map(function(x, mm){ return x - D.prior[en].taxes[mm]; })); return sumIdx(a, scope); };
    var on = ent('Onshore'), off = ent('Offshore');
    kpis.push({ l:'Domestic · Onshore 4ZT2', v: signed ? sgn(on,1) : fmt(on,1), s:'Domestic Tax', c:'#22d3ee' });
    kpis.push({ l:'Offshore · 4ZT1', v: signed ? sgn(off,1) : fmt(off,1), s: compRows(k, 'Offshore').length + ' offshore rows', c:'#818cf8' });
  } else if (isTax) {
    var gross = 0, refund = 0;
    rows.forEach(function(r, i){ var t = sumIdx(rowVals[i], scope); if (r.refund) refund += t; else gross += t; });
    kpis.push({ l: e === 'Onshore' ? 'Domestic Tax' : 'Tax payments & rebates', v: signed ? sgn(gross,1) : fmt(gross,1), s:'negative rows', c:'#818cf8' });
    if (e !== 'Onshore') kpis.push({ l:'Swiss Tax Refund', v: signed ? sgn(refund,1) : fmt(refund,1), s:'only positive tax row', c:'#34d399' });
  }
  if (!BUDGET) kpis.push({ l: curLabel(v) + ' vs Prior', v: sgn(varT,1), s:'Prior ' + fmt(priT,1) + ' → ' + curLabel(v) + ' ' + fmt(curT,1), c: varT >= 0 ? '#10b981' : '#f43f5e' });
  var fyV = mode === 'current' ? fyCur : (mode === 'prior' ? fyPri : fyCur - fyPri);
  kpis.push({ l:'Full Year ' + YR, v: signed ? sgn(fyV,1) : fmt(fyV,1), s: signed ? 'timing shifts net out over the year' : 'Jan–Dec total', c:'#fbbf24' });
  // peak month
  var peak = scope[0]; scope.forEach(function(mm){ if (Math.abs(line[mm]) > Math.abs(line[peak])) peak = mm; });
  kpis.push({ l:'Largest month in selection', v: ML[peak], s: (signed ? sgn(line[peak],1) : fmt(line[peak],1)) + 'M', c:'#f472b6' });
  h += '<div class="dkpis">' + kpis.map(function(x){ return '<div class="dkpi' + (x.hero ? ' hero' : '') + '" style="--kc:' + x.c + '"><div class="l">' + esc(x.l) + '</div><div class="v">' + x.v + '</div><div class="s">' + esc(x.s) + '</div></div>'; }).join('') + '</div>';

  // legend (click to isolate)
  var lg = '<div class="dlegend">';
  var lastGrp = null;
  rows.forEach(function(r){
    if (isTax && e === 'Consolidated' && r.entity !== lastGrp) { lg += '<span class="grp">' + (r.entity === 'Onshore' ? 'Domestic' : 'Offshore') + '</span>'; lastGrp = r.entity; }
    lg += '<span class="lg' + (DRILL.iso === r.key ? ' on' : (DRILL.iso ? ' dim' : '')) + '" data-iso="' + r.key + '"><i style="background:' + r.color + '"></i>' + esc(r.label) + '</span>';
  });
  lg += '<span class="grp"></span><span class="lg cum" style="cursor:default"><i></i>Cumulative ' + (signed ? 'variance' : 'tax').replace('tax', isTax ? 'tax' : 'total') + '</span></div>';
  h += lg;

  h += '<div class="dscroll" id="drillScroll"><div class="dinner" id="drillInner"><div id="cDrill"></div><table class="dt" id="drillTable"></table></div></div>';
  h += '<div class="dscrollhint">Swipe the chart and table sideways to see all months →</div>';
  var note = '';
  if (signed) {
    var moved = [];
    rows.forEach(function(r, i){
      var vv = rowVals[i];
      for (var a = 0; a < 11; a++) if (Math.abs(vv[a]) >= 0.05 && Math.abs(vv[a+1]) >= 0.05 && Math.sign(vv[a]) !== Math.sign(vv[a+1]) && Math.abs(vv[a] + vv[a+1]) < 0.051) moved.push(r.label + ' (' + ML[a] + ' ' + sgn(vv[a],1) + ' / ' + ML[a+1] + ' ' + sgn(vv[a+1],1) + ')');
    });
    note = moved.length ? '<b>Timing shift:</b> ' + esc(moved.join('; ')) + '. Opposite signs in neighbouring months; nets to zero over the full year.' : '<b>Variance view:</b> each cell = ' + esc(curLabel(v)) + ' − Prior.';
  } else {
    note = isTax ? '<b>Sign convention:</b> tax payments and rebates are cash outflows (negative, drawn below zero). The Swiss Tax Refund is the only positive row. Zero months are left blank.' : '<b>Components</b> are synthetic splits of the ' + esc(LINE[k].label) + ' line.';
  }
  note += ' Click a month column to highlight it; click a row or legend item to isolate that line. Shaded band = selected period (' + esc(scopeName()) + ').';
  h += '<div class="dnote">' + note + '</div>';
  host.innerHTML = h;
  $('drillRecon').innerHTML = '<span class="recon' + (reconOk ? '' : ' bad') + '">' + (reconOk ? '✓ ' : '✗ ') + (matchesBar ? 'Reconciled to waterfall bar: ' + (DRILL.basis==='var' ? sgn(bar,1) : fmt(bar,1)) + 'M' : 'Components tie to ' + esc(LINE[k].label) + ' line') + '</span>';

  // layout columns: label | 12 months | FY | YTD?(when scope is YTD and not FY)
  var narrow = host.clientWidth < 760;
  var LW = narrow ? 150 : 196, FW = narrow ? 72 : 86;
  var inner = $('drillInner');
  var W = Math.max(inner.clientWidth, narrow ? 960 : 0);
  inner.style.width = W + 'px';

  drawDrillChart(v, rows, rowVals, line, mode, scope, LW, FW, isTax);
  drawDrillTable(v, k, rows, rowVals, line, mode, inScope, scope, LW, FW, isTax);
  bindDrillCommon(v);
  bindDrillInteractions(rows);
  var sc = $('drillScroll');
  if (DRILL.scroll) sc.scrollLeft = DRILL.scroll;
  sc.onscroll = function(){ if (DRILL) DRILL.scroll = sc.scrollLeft; };
}

function drawDrillChart(v, rows, rowVals, line, mode, scope, LW, FW, isTax){
  var signed = mode === 'var';
  var narrow = $('drillInner').clientWidth < 1000;
  var cum = [], run = 0;
  for (var m = 0; m < 12; m++) { run = r1(run + line[m]); cum.push(run); }
  var iso = DRILL.iso;
  var series = rows.map(function(r, i){
    var dim = iso && iso !== r.key;
    return { name:r.label, type:'bar', stack:'tax', barMaxWidth: narrow ? 26 : 44, cursor:'pointer',
      itemStyle:{ color:r.color, opacity: dim ? 0.16 : 0.92, borderRadius: 2 },
      emphasis:{ focus:'none', itemStyle:{ opacity: dim ? 0.25 : 1 } },
      data: rowVals[i].map(function(x, mm){
        if (Math.abs(x) < 0.05) return null;
        var out = !scope.some(function(s){ return s === mm; });
        return { value:x, itemStyle:{ opacity: dim ? 0.14 : (out ? 0.38 : 0.92) } };
      }) };
  });
  var cumData = iso ? cum.map(function(_, m){ var rr = 0; var vals = modeVals(rows.filter(function(r){ return r.key === iso; })[0], mode); for (var j = 0; j <= m; j++) rr += vals[j]; return r1(rr); }) : cum;
  // month totals labels
  var totals = line.map(function(x, m){ return iso ? modeVals(rows.filter(function(r){ return r.key === iso; })[0], mode)[m] : x; });
  var posTop = [], negBot = [];
  for (m = 0; m < 12; m++) {
    var p = 0, n = 0;
    rows.forEach(function(r, i){ if (iso && iso !== r.key) return; var x = rowVals[i][m]; if (x > 0) p += x; else n += x; });
    posTop.push(p); negBot.push(n);
  }
  var all = posTop.concat(negBot, cumData, [0]);
  var mn = Math.min.apply(null, all), mx = Math.max.apply(null, all);
  var span = Math.max(1, mx - mn);
  var step = span > 6000 ? 2000 : (span > 2500 ? 1000 : (span > 900 ? 500 : 100));
  var yMin = Math.floor((mn - span*0.10) / step) * step, yMax = Math.ceil((mx + span*0.14) / step) * step;
  if (mx <= 0.05 && yMax > 0) yMax = 0;
  if (mn >= -0.05 && yMin < 0) yMin = 0;
  var band = [];
  if (scope.length < 12) band.push([{ xAxis: ML[scope[0]], itemStyle:{ color:'rgba(34,211,238,.07)' } }, { xAxis: ML[scope[scope.length-1]] }]);
  if (DRILL.month !== null) band.push([{ xAxis: ML[DRILL.month], itemStyle:{ color:'rgba(251,191,36,.14)' } }, { xAxis: ML[DRILL.month] }]);
  series.push({ name:'Cumulative', type:'line', data:cumData, smooth:false, symbol:'circle', symbolSize:6, z:6,
    lineStyle:{ color:'#fbbf24', width:2.2, shadowBlur:8, shadowColor:'rgba(251,191,36,.45)' }, itemStyle:{ color:'#fbbf24', borderColor:'#0d1320', borderWidth:1.5 },
    markArea:{ silent:true, data: band },
    markLine:{ silent:true, symbol:'none', lineStyle:{ color:'rgba(148,163,184,.45)', width:1 }, label:{ show:false }, data:[{ yAxis:0 }] } });
  series.push({ type:'custom', silent:true, z:7, data: totals.map(function(x, m){ return [m, x]; }), renderItem:function(params, api){
    var m = api.value(0); if (Math.abs(totals[m]) < 0.05) return { type:'group', children:[] };
    var x = api.coord([m, 0])[0];
    var topY = api.coord([m, posTop[m]])[1], botY = api.coord([m, negBot[m]])[1];
    var below = negBot[m] < -0.05;
    var y = below ? botY + 6 : topY - 6;
    var out = !scope.some(function(s){ return s === m; });
    return { type:'text', x:x, y:y, style:{ text: signed ? sgn(totals[m]) : fmt(totals[m]), fill: out ? '#64748b' : (signed ? (totals[m] > 0 ? '#6ee7b7' : '#fda4af') : '#e2e8f0'), font:'600 ' + (narrow ? 9.5 : 11) + 'px "SF Mono", Consolas, monospace', align:'center', verticalAlign: below ? 'top' : 'bottom' } };
  } });
  var opt = {
    animationDuration: 450,
    grid:{ left: LW, right: FW, top: 26, bottom: 28 },
    tooltip: Object.assign({}, TIP, { trigger:'axis', axisPointer:{ type:'shadow', shadowStyle:{ color:'rgba(148,163,184,.07)' } }, formatter:function(ps){
      var m = ps[0].dataIndex;
      var hh = '<div style="font-weight:700;margin-bottom:4px">' + ML[m] + ' ' + YR + ' · ' + esc(modeName(v, mode)) + (scope.indexOf(m) < 0 ? ' <span style="color:#94a3b8">(outside ' + esc(scopeName()) + ')</span>' : '') + '</div>';
      rows.forEach(function(r, i){ var x = rowVals[i][m]; if (Math.abs(x) < 0.05) return; hh += '<div class="pvrow" style="display:flex;justify-content:space-between;gap:14px"><span><i class="sw" style="display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:6px;background:' + r.color + '"></i>' + esc(r.label) + '</span><span style="font-family:monospace">' + (signed ? sgn(x,1) : fmt(x,1)) + '</span></div>'; });
      hh += '<div class="pvrow" style="display:flex;justify-content:space-between;gap:14px;border-top:1px solid rgba(148,163,184,.25);margin-top:4px;padding-top:3px;font-weight:700"><span>' + (isTax ? 'Total Taxes' : 'Total') + '</span><span style="font-family:monospace">' + (signed ? sgn(line[m],1) : fmt(line[m],1)) + '</span></div>';
      hh += '<div style="display:flex;justify-content:space-between;gap:14px;color:#fbbf24"><span>Cumulative</span><span style="font-family:monospace">' + fmt(cum[m],1) + '</span></div>';
      hh += '<div style="color:#a5f3fc;margin-top:5px;font-size:11px">Click to highlight this month in the table</div>';
      return hh;
    } }),
    xAxis:{ type:'category', data: ML, axisLine:{ lineStyle:{ color:'rgba(148,163,184,.25)' } }, axisTick:{ show:false },
      axisLabel: Object.assign({}, AXIS_LBL, { interval:0, formatter:function(x, i){ var mm = ML.indexOf(x); var inS = scope.indexOf(mm) >= 0; return inS ? '{a|' + x + '}' : '{b|' + x + '}'; },
        rich:{ a:{ color:'#cbd5e1', fontSize:11, fontFamily:'SF Mono, Consolas, monospace', fontWeight:600 }, b:{ color:'#475569', fontSize:11, fontFamily:'SF Mono, Consolas, monospace' } } }) },
    yAxis:{ type:'value', min:yMin, max:yMax, axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return fmt(x); } }), splitLine:{ lineStyle:{ color:C.grid } }, name:'$M', nameTextStyle:{ color:'#64748b', fontSize:10 } },
    series: series
  };
  setChartOption('cDrill', opt, true);
  var c = chart('cDrill');
  if (DRILL_CLICK_H) c.off('click', DRILL_CLICK_H);
  if (DRILL_ZRCLICK_H) c.getZr().off('click', DRILL_ZRCLICK_H);
  DRILL_CLICK_H = function(p){
    if (p.componentType !== 'series') return;
    if (p.seriesType === 'bar') {
      var r = rows.filter(function(x){ return x.label === p.seriesName; })[0];
      DRILL.month = DRILL.month === p.dataIndex ? null : p.dataIndex;
      render();
    } else if (p.seriesType === 'line') {
      DRILL.month = DRILL.month === p.dataIndex ? null : p.dataIndex;
      render();
    }
  };
  c.on('click', DRILL_CLICK_H);
  DRILL_ZRCLICK_H = function(ev){
    // click on empty space within a month column selects that month
    if (ev.target) return;
    var pt = [ev.offsetX, ev.offsetY];
    if (!c.containPixel('grid', pt)) return;
    var m = Math.round(c.convertFromPixel({ gridIndex:0 }, pt)[0]);
    if (m < 0 || m > 11) return;
    DRILL.month = DRILL.month === m ? null : m;
    render();
  };
  c.getZr().on('click', DRILL_ZRCLICK_H);
}
var DRILL_CLICK_H = null, DRILL_ZRCLICK_H = null;

function drawDrillTable(v, k, rows, rowVals, line, mode, inScope, scope, LW, FW, isTax){
  var e = v.e, signed = mode === 'var';
  var ytdScope = S.bridgeMode === 'ytd' && scope.length < 12;
  var maxAbs = 0;
  rowVals.forEach(function(a){ a.forEach(function(x){ maxAbs = Math.max(maxAbs, Math.abs(x)); }); });
  var cols = '<colgroup><col style="width:' + LW + 'px">' + ML.map(function(){ return '<col>'; }).join('') + '<col style="width:' + FW + 'px"></colgroup>';
  var ms = DRILL.month;
  var h = cols + '<thead><tr><th>' + (isTax ? 'Daily Master Row ($M)' : 'Component ($M)') + '</th>' + ML.map(function(l, m){
    return '<th class="' + (inScope[m] ? 'insel' : 'out') + (ms === m ? ' msel' : '') + '" data-m="' + m + '">' + l + '-' + YR.slice(2) + '</th>'; }).join('')
    + '<th class="fy">FY ' + YR + '</th></tr></thead><tbody>';
  var cell = function(x, m, extra){
    var cls = (inScope[m] ? '' : ' out') + (ms === m ? ' msel' : (inScope[m] ? ' insel' : ''));
    if (Math.abs(x) < 0.05) return '<td class="zero' + cls + '" data-m="' + m + '">·</td>';
    var tcls = signed ? (x > 0 ? ' pos-t' : ' neg-t') : '';
    return '<td class="' + (tcls + cls).trim() + '" data-m="' + m + '" style="' + heatBg(x, maxAbs, mode) + '">' + (signed ? sgn(x,1) : fmt(x,1)) + '</td>';
  };
  var fyCell = function(a, scopeOnly){
    var t = sum(a);
    if (Math.abs(t) < 0.05) return '<td class="fy zero">·</td>';
    return '<td class="fy' + (signed ? (t > 0 ? ' pos-t' : ' neg-t') : '') + '">' + (signed ? sgn(t,1) : fmt(t,1)) + '</td>';
  };
  var isTiming = function(a){ for (var m = 0; m < 11; m++) if (Math.abs(a[m]) >= 0.05 && Math.abs(a[m+1]) >= 0.05 && Math.sign(a[m]) !== Math.sign(a[m+1]) && Math.abs(a[m] + a[m+1]) < 0.051) return true; return false; };
  var lastGrp = null;
  rows.forEach(function(r, i){
    if (isTax && e === 'Consolidated' && r.entity !== lastGrp) {
      h += '<tr class="grp"><td colspan="14">' + (r.entity === 'Onshore' ? 'Domestic — Onshore 4ZT2' : 'Offshore — 4ZT1') + '</td></tr>';
      lastGrp = r.entity;
    }
    var a = rowVals[i];
    h += '<tr class="line' + (DRILL.iso === r.key ? ' iso' : (DRILL.iso ? ' dim' : '')) + (signed && isTiming(a) ? ' timing' : '') + '" data-iso="' + r.key + '"><td><i class="sw" style="background:' + r.color + '"></i>' + esc(r.label) + (isTax && e !== 'Consolidated' ? '' : '') + '</td>'
      + a.map(function(x, m){ return cell(x, m); }).join('') + fyCell(a) + '</tr>';
  });
  // subtotals
  var subRow = function(label, a, cls){
    return '<tr class="' + cls + (DRILL.iso ? ' dim' : '') + '"><td>' + label + '</td>' + a.map(function(x, m){
      var c = (inScope[m] ? ' insel' : ' out') + (ms === m ? ' msel' : '');
      return '<td class="' + c.trim() + (Math.abs(x) < 0.05 ? ' zero' : '') + (signed && Math.abs(x) >= 0.05 ? (x > 0 ? ' pos-t' : ' neg-t') : '') + '" data-m="' + m + '">' + (Math.abs(x) < 0.05 ? '·' : (signed ? sgn(x,1) : fmt(x,1))) + '</td>'; }).join('') + fyCell(a) + '</tr>';
  };
  var addRows = function(list){ var out = new Array(12).fill(0); list.forEach(function(a){ for (var m = 0; m < 12; m++) out[m] = r1(out[m] + a[m]); }); return out; };
  if (isTax && e === 'Consolidated') {
    subRow_dummy: {
      var dom = addRows(rowVals.filter(function(_, i){ return rows[i].entity === 'Onshore'; }));
      var off = addRows(rowVals.filter(function(_, i){ return rows[i].entity === 'Offshore'; }));
      h += subRow('Domestic Subtotal', dom, 'sub');
      h += subRow('Offshore Subtotal', off, 'sub');
    }
  } else if (isTax) {
    h += subRow(e === 'Onshore' ? 'Domestic Subtotal' : 'Offshore Subtotal', addRows(rowVals), 'sub');
  }
  var tot = addRows(rowVals);
  h += subRow(isTax ? 'Total Taxes' : 'Total ' + esc(SHORT[k]), tot, 'tot');
  // selected-period total row (only when the selection is not the full year)
  var selTot = sumIdx(line, scope);
  if (scope.length < 12) h += '<tr class="tot sel' + (DRILL.iso ? ' dim' : '') + '"><td>' + (isTax ? 'Total Taxes' : 'Total') + ' · ' + esc(scopeName()) + ' <span class="recsub">— selected months only</span></td>'
    + ML.map(function(_, m){ var c = (inScope[m] ? ' insel' : ' out') + (ms === m ? ' msel' : ''); return '<td class="' + c.trim() + '" data-m="' + m + '">' + (inScope[m] && Math.abs(line[m]) >= 0.05 ? (signed ? sgn(line[m],1) : fmt(line[m],1)) : '') + '</td>'; }).join('')
    + '<td class="fy">' + (signed ? sgn(selTot,1) : fmt(selTot,1)) + '</td></tr>';
  h += '</tbody>';
  $('drillTable').innerHTML = h;
}

function bindDrillInteractions(rows){
  document.querySelectorAll('#drillView [data-iso]').forEach(function(el){
    el.onclick = function(){ var key = el.dataset.iso; DRILL.iso = DRILL.iso === key ? null : key; render(); };
  });
  document.querySelectorAll('#drillTable [data-m]').forEach(function(el){
    el.style.cursor = 'pointer';
    el.onclick = function(ev){
      if (el.parentNode && el.parentNode.dataset && el.parentNode.dataset.iso && el.cellIndex === 0) return;
      ev.stopPropagation();
      var m = +el.dataset.m;
      DRILL.month = DRILL.month === m ? null : m;
      render();
    };
  });
  document.querySelectorAll('#drillTable tr.line td:first-child').forEach(function(td){
    td.onclick = function(ev){ ev.stopPropagation(); var key = td.parentNode.dataset.iso;  // the row itself also toggles isolation; without this the label click toggled twice
    DRILL.iso = DRILL.iso === key ? null : key; render(); };
  });
}

function renderSimpleDrill(v, host){
  if (BUDGET) { renderSimpleDrillBudget(v, host); return; }
  var k = DRILL.key, ms = scopeMonths(), inScope = {};
  ms.forEach(function(m){ inScope[m] = 1; });
  var cur = sumIdx(v.shown[k], ms), pri = sumIdx(v.prior[k], ms), dv = r1(cur - pri);
  var bar = barValue(v, k, DRILL.basis);
  var shownVal = DRILL.basis === 'var' ? dv : cur;
  var ok = Math.abs(shownVal - bar) < 0.051;
  var h = drillHeader(v, k, esc(LINE[k].label) + ' — Prior / Current / Variance', esc(v.e) + ' · ' + esc(scopeName()) + ' · no component rows are set up for this line, so only the forecast comparison is shown · USD millions', false);
  h += '<div class="simple">'
    + '<div class="dkpi" style="--kc:#fbbf24"><div class="l">Prior · ' + esc(M.prior_cycle) + '</div><div class="v">' + fmt(pri,1) + '</div><div class="s">' + esc(scopeName()) + '</div></div>'
    + '<div class="dkpi" style="--kc:#22d3ee"><div class="l">' + esc(curLabel(v)) + ' · ' + esc(M.current_cycle) + '</div><div class="v">' + fmt(cur,1) + '</div><div class="s">' + esc(scopeName()) + '</div></div>'
    + '<div class="dkpi" style="--kc:' + (dv >= 0 ? '#10b981' : '#f43f5e') + '"><div class="l">Variance</div><div class="v" style="color:' + (dv > 0.05 ? '#6ee7b7' : (dv < -0.05 ? '#fda4af' : 'inherit')) + '">' + sgn(dv,1) + '</div><div class="s">' + esc(curLabel(v)) + ' − Prior</div></div></div>';
  h += '<div class="dscroll"><table class="mtable"><thead><tr><th>Month</th><th>Prior</th><th>' + esc(curLabel(v)) + '</th><th>Variance</th><th>Driver note</th></tr></thead><tbody>';
  for (var m = 0; m < 12; m++) {
    var d = r1(v.shown[k][m] - v.prior[k][m]);
    var n = (D.notes && D.notes.current[v.e][k]) ? D.notes.current[v.e][k][m] : '';
    h += '<tr' + (inScope[m] ? '' : ' style="opacity:.5"') + '><td class="' + (inScope[m] ? 'insel' : '') + '">' + ML[m] + '-' + YR.slice(2) + (inScope[m] ? '' : ' <span style="color:#64748b">(outside selection)</span>') + '</td><td>' + fmt(v.prior[k][m],1) + '</td><td>' + fmt(v.shown[k][m],1) + '</td><td style="color:' + (d > 0.05 ? '#6ee7b7' : (d < -0.05 ? '#fda4af' : '#64748b')) + '">' + (Math.abs(d) < 0.05 ? '·' : sgn(d,1)) + '</td><td style="text-align:left;font-family:var(--sans);color:#cbd5e1">' + esc(Math.abs(d) >= 0.05 ? n : '') + '</td></tr>';
  }
  h += '<tr class="tot"><td>Total · ' + esc(scopeName()) + '</td><td>' + fmt(pri,1) + '</td><td>' + fmt(cur,1) + '</td><td>' + sgn(dv,1) + '</td><td></td></tr></tbody></table></div>';
  host.innerHTML = h;
  $('drillRecon').innerHTML = '<span class="recon' + (ok ? '' : ' bad') + '">' + (ok ? '✓ ' : '✗ ') + 'Reconciled to waterfall bar: ' + (DRILL.basis === 'var' ? sgn(bar,1) : fmt(bar,1)) + 'M</span>';
  bindDrillCommon(v);
}

// Budget-only: a bar without component rows shows the budget by month (no Prior / Variance columns).
function renderSimpleDrillBudget(v, host){
  var k = DRILL.key, ms = scopeMonths(), inScope = {};
  ms.forEach(function(m){ inScope[m] = 1; });
  var cur = sumIdx(v.shown[k], ms), fy = sum(v.shown[k]);
  var bar = barValue(v, k, 'cur');
  var ok = Math.abs(cur - bar) < 0.051;
  var h = drillHeader(v, k, esc(LINE[k].label) + ' — ' + esc(budgetName(v)) + ' by Month', esc(v.e) + ' · ' + esc(scopeName()) + ' · no component rows are set up for this line, so the ' + esc(BUDGET_LABEL) + ' amount is shown by month · USD millions', false);
  h += '<div class="simple">'
    + '<div class="dkpi" style="--kc:#22d3ee"><div class="l">' + esc(budgetName(v)) + ' · ' + esc(scopeName()) + '</div><div class="v">' + fmt(cur,1) + '</div><div class="s">' + (ok ? 'matches the waterfall bar' : 'waterfall bar ' + fmt(bar,1)) + '</div></div>'
    + '<div class="dkpi" style="--kc:#fbbf24"><div class="l">Full Year ' + esc(YR) + '</div><div class="v">' + fmt(fy,1) + '</div><div class="s">Jan–Dec total</div></div></div>';
  h += '<div class="dscroll"><table class="mtable"><thead><tr><th>Month</th><th>' + esc(budgetName(v)) + '</th></tr></thead><tbody>';
  for (var m = 0; m < 12; m++) {
    h += '<tr' + (inScope[m] ? '' : ' style="opacity:.5"') + '><td class="' + (inScope[m] ? 'insel' : '') + '">' + ML[m] + '-' + YR.slice(2) + (inScope[m] ? '' : ' <span style="color:#64748b">(outside selection)</span>') + '</td><td>' + fmt(v.shown[k][m],1) + '</td></tr>';
  }
  h += '<tr class="tot"><td>Total · ' + esc(scopeName()) + '</td><td>' + fmt(cur,1) + '</td></tr></tbody></table></div>';
  host.innerHTML = h;
  $('drillRecon').innerHTML = '<span class="recon' + (ok ? '' : ' bad') + '">' + (ok ? '✓ ' : '✗ ') + 'Reconciled to waterfall bar: ' + fmt(bar,1) + 'M</span>';
  bindDrillCommon(v);
}

document.addEventListener('keydown', function(ev){ if (ev.key === 'Escape' && DRILL) closeDrill(); });

// Expose a small API for automated checks
window.__drill = {
  open: openDrill, close: closeDrill,
  state: function(){ return DRILL ? JSON.parse(JSON.stringify(DRILL)) : null; },
  bars: function(){ return JSON.parse(JSON.stringify(BRIDGE_BARS)); },
  setMode: function(m){ if (DRILL) { DRILL.mode = m; render(); } },
  isolate: function(key){ if (DRILL) { DRILL.iso = key; render(); } },
  check: function(){
    // reconciliation across entities, months, snapshots, periods and bridge modes
    var out = { comp_vs_line: 0, comp_checks: 0, max_comp_err: 0, drill_vs_bar: 0, bar_checks: 0, max_bar_err: 0, fails: [] };
    var save = JSON.parse(JSON.stringify(S));
    ['taxes', 'payroll', 'collections'].forEach(function(k){
      if (!hasComps(k)) return;
      ['Consolidated', 'Onshore', 'Offshore'].forEach(function(e){
        (BUDGET ? ['current'] : ['prior', 'current']).forEach(function(snap){
          for (var m = 0; m < 12; m++) {
            var s = sum(COMP[k].rows.map(function(r){ return compSeries(k, snap, e, r.key)[m]; }));
            var err = Math.abs(s - D[snap][e][k][m]);
            out.comp_checks++; out.max_comp_err = Math.max(out.max_comp_err, err);
            if (err > 0.051) out.fails.push([k, e, snap, m, s, D[snap][e][k][m]]);
          }
        });
      });
    });
    var ents = ['Consolidated', 'Onshore', 'Offshore'];
    var periods = ['FY', 'Q1', 'Q2', 'Q3', 'Q4'].concat(ML);
    ents.forEach(function(e){
      periods.forEach(function(p){
        (BUDGET ? ['levels'] : ['period', 'ytd', 'levels']).forEach(function(bm){
          S.entity = e; S.period = p; S.bridgeMode = bm;
          var v = view(), ms = scopeMonths();
          BRIDGE_BARS.length = 0;
          var bars;
          if (bm === 'levels') { bars = levelSteps(v).steps.map(function(s){ return { key:s.key, value:s.value, basis:'cur' }; }); }
          else { bars = bridgeSteps(v).steps.filter(function(s){ return s.kind !== 'carry'; }).map(function(s){ return { key:s.key || keyOfName(s.name), value:s.value, basis:'var' }; }); }
          bars.forEach(function(b){
            if (!b.key) return;
            var mode = b.basis === 'var' ? 'var' : 'current';
            var line = mode === 'current' ? v.shown[b.key] : v.shown[b.key].map(function(x, m){ return r1(x - v.prior[b.key][m]); });
            var t;
            if (hasComps(b.key)) {
              t = 0;
              compRows(b.key, e).forEach(function(r){
                var a = modeVals({ cur: compSeries(b.key, 'current', e, r.key), pri: compSeries(b.key, 'prior', e, r.key) }, mode);
                ms.forEach(function(m){ t += a[m]; });
              });
            } else t = sumIdx(line, ms);
            t = r1(t);
            var err = Math.abs(t - b.value);
            out.bar_checks++; out.max_bar_err = Math.max(out.max_bar_err, err);
            if (err > 0.051) out.fails.push([e, p, bm, b.key, t, b.value]);
          });
          // taxes specifically, even if its bar is not drawn
          ['taxes', 'payroll', 'collections'].forEach(function(k){
            var basis = bm === 'levels' ? 'cur' : 'var';
            var bv = barValue(v, k, basis);
            var t = 0;
            compRows(k, e).forEach(function(r){
              var a = modeVals({ cur: compSeries(k, 'current', e, r.key), pri: compSeries(k, 'prior', e, r.key) }, basis === 'var' ? 'var' : 'current');
              ms.forEach(function(m){ t += a[m]; });
            });
            out.bar_checks++; out.max_bar_err = Math.max(out.max_bar_err, Math.abs(r1(t) - bv));
            if (Math.abs(r1(t) - bv) > 0.051) out.fails.push([e, p, bm, k, 'always', r1(t), bv]);
          });
        });
      });
    });
    Object.keys(save).forEach(function(kk){ S[kk] = save[kk]; });
    render();
    return out;
  }
};
