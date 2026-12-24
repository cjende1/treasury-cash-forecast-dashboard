(function(){
"use strict";
var D = window.__FORECAST_DATA__;
var errBox = document.getElementById('errBox');
function fail(e){ errBox.style.display='block'; errBox.textContent = 'Dashboard error: ' + (e && e.message ? e.message : e); if (window.console) console.error(e); }
try {
if (!D) throw new Error('forecast data missing');
if (typeof echarts === 'undefined') throw new Error('ECharts library missing');

var M = D.meta, ML = M.month_labels, FLOW = D.flow_keys;
var LINE = {}; D.lines.forEach(function(l){ LINE[l.key] = l; });
var SHORT = {collections:'Customer Collections', payroll:'Payroll & Benefits', vendor:'Vendor AP & Opex', taxes:'Income Taxes', capex:'CapEx', ma:'M&A / Licensing', debt:'CP & Debt', dividends:'Dividends', buybacks:'Share Buybacks', intercompany:'Intercompany'};
var S = { entity:'Consolidated', period:'FY', bridgeMode:'period', mxMode:'var', delay:false, pause:false, stress:0 };
var PERIODS = { FY:[0,1,2,3,4,5,6,7,8,9,10,11], Q1:[0,1,2], Q2:[3,4,5], Q3:[6,7,8], Q4:[9,10,11] };
ML.forEach(function(l,i){ PERIODS[l] = [i]; });
function periodIdx(){ return PERIODS[S.period]; }
var YR = (M.months && M.months[0]) ? String(M.months[0]).slice(0,4) : '2027';
function periodName(){ var p=S.period; return p==='FY' ? 'FY ' + YR : p + ' ' + YR; }
function r1(x){ return Math.round((x + Number.EPSILON) * 10) / 10; }
function fmt(v, d){ if (d===undefined) d=0; var a=Math.abs(v); var s=a.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); return (v<0 && a>=0.05 ? '−' : '') + s; }
function sgn(v, d){ if (d===undefined) d=0; if (Math.abs(v) < 0.05) return '0'; return (v>0?'+':'−') + Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); }
function pct(v){ return (v>0?'+':'−') + Math.abs(v).toFixed(1) + '%'; }
function arrow(v){ return Math.abs(v) < 0.05 ? '▬' : (v>0 ? '▲' : '▼'); }
function cls(v){ return Math.abs(v) < 0.05 ? 'flat' : (v>0 ? 'pos' : 'neg'); }
function sum(a){ return a.reduce(function(x,y){return x+y;},0); }
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }

var C = { cur:'#22d3ee', pri:'#94a3b8', priLine:'#fbbf24', pos:'#10b981', neg:'#f43f5e', what:'#c084fc', floor:'#fb7185', timing:'#f59e0b', text:'#e2e8f0', muted:'#94a3b8', grid:'rgba(148,163,184,.10)' };
function grad(top, bottom){ return new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:top},{offset:1,color:bottom}]); }
var TIP = { backgroundColor:'rgba(8,12,22,.94)', borderColor:'rgba(148,163,184,.22)', borderWidth:1, padding:[10,12], textStyle:{color:'#e2e8f0', fontSize:12, fontFamily:'Inter, sans-serif'}, extraCssText:'border-radius:10px;box-shadow:0 12px 34px rgba(0,0,0,.55);backdrop-filter:blur(14px);max-width:420px;white-space:normal;' };
var AXIS_LBL = { color:'#94a3b8', fontSize:11, fontFamily:'SF Mono, Consolas, monospace' };

// ---------------------------------------------------------------- model
function scenarioActive(){ return S.delay || S.pause || S.stress !== 0; }
function scenarioMonthly(e){
  var d = new Array(12).fill(0), cur = D.current[e];
  if (e !== 'Offshore') {
    if (S.delay) { var amt = D.scenarios.delay_debt.amount; d[10] -= amt; d[11] += amt; }
    if (S.pause) { [6,7,8].forEach(function(m){ d[m] += -cur.buybacks[m]; }); }
  }
  if (S.stress) { for (var m=0;m<12;m++) d[m] += cur.collections[m] * S.stress / 100; }
  return d.map(r1);
}
function scenarioEnding(e){
  var d = scenarioMonthly(e), out = [], run = 0;
  for (var m=0;m<12;m++){ run += d[m]; out.push(r1(D.current[e].ending[m] + run)); }
  return out;
}
function scenarioLines(e){
  // scenario line items = current, adjusted
  var cur = D.current[e], out = {};
  FLOW.forEach(function(k){ out[k] = cur[k].slice(); });
  if (e !== 'Offshore') {
    if (S.delay) { var amt = D.scenarios.delay_debt.amount; out.debt[10] = r1(out.debt[10]-amt); out.debt[11] = r1(out.debt[11]+amt); }
    if (S.pause) { [6,7,8].forEach(function(m){ out.buybacks[m] = 0; }); }
  }
  if (S.stress) { for (var m=0;m<12;m++) out.collections[m] = r1(out.collections[m] * (1 + S.stress/100)); }
  out.cfo = ML.map(function(_,m){ return r1(sum(D.groups.Operating.map(function(k){return out[k][m];}))); });
  out.cfi = ML.map(function(_,m){ return r1(sum(D.groups.Investing.map(function(k){return out[k][m];}))); });
  out.cff = ML.map(function(_,m){ return r1(sum(D.groups.Financing.map(function(k){return out[k][m];}))); });
  out.ncf = ML.map(function(_,m){ return r1(out.cfo[m]+out.cfi[m]+out.cff[m]); });
  var b = cur.beginning[0]; out.beginning=[]; out.ending=[];
  for (var m=0;m<12;m++){ out.beginning.push(r1(b)); b = r1(b + out.ncf[m]); out.ending.push(b); }
  out.floor = cur.floor; out.headroom = cur.headroom;
  out.liquidity = out.ending.map(function(v,m){ return r1(v + out.headroom[m]); });
  return out;
}
function view(){
  var e = S.entity;
  var active = scenarioActive();
  return { e:e, prior:D.prior[e], current:D.current[e], shown: active ? scenarioLines(e) : D.current[e], active:active, floor:M.floors[e], headroom:M.headroom[e] };
}

// driver notes for a variance cell
function driverNote(e, k, m, v){
  var tag = D.tags[e][k] ? D.tags[e][k][m] : '';
  var n = D.notes.current[e][k][m] || '';
  if (Math.abs(v) < 0.05) return { note: n && n.indexOf('eliminate')>=0 ? n : '', tag:'' };
  return { note: n, tag: tag };
}

// bridge steps
function bridgeSteps(v){
  var idx = periodIdx(), first = idx[0], last = idx[idx.length-1];
  var e = v.e, steps = [];
  var months = S.bridgeMode === 'ytd' ? ML.map(function(_,i){return i;}).filter(function(i){return i<=last;}) : idx;
  if (S.bridgeMode === 'period' && first > 0) {
    var carry = r1(v.shown.beginning[first] - v.prior.beginning[first]);
    if (Math.abs(carry) >= 0.05) steps.push({ name:'Opening Cash Variance', sub:'carried in from prior months', value:carry, kind:'carry', note:'Variance accumulated before ' + ML[first] + ' ' + YR + ' (Current/Scenario beginning cash minus Prior beginning cash).' });
  }
  FLOW.forEach(function(k){
    var val = 0, notes = [], timing = 0;
    months.forEach(function(m){
      var dv = r1(v.shown[k][m] - v.prior[k][m]);
      val += dv;
      if (Math.abs(dv) >= 0.05) {
        var dn = driverNote(e, k, m, dv);
        var extra = '';
        if (v.active) {
          var base = r1(v.current[k][m] - v.prior[k][m]);
          if (Math.abs(dv - base) >= 0.05) extra = ' [incl. what-if ' + sgn(dv-base) + ']';
        }
        notes.push(ML[m] + ': ' + sgn(dv) + (dn.note ? ' — ' + dn.note : '') + extra);
        if (D.tags[e][k][m] === 'timing' && !v.active) timing += dv;
      }
    });
    val = r1(val);
    if (Math.abs(val) >= 0.05) steps.push({ name:SHORT[k], key:k, value:val, kind: LINE[k].section.toLowerCase(), notes:notes, timing: Math.abs(timing) >= 0.05 });
  });
  var pos = steps.filter(function(s){return s.kind!=='carry' && s.value>0;}).sort(function(a,b){return b.value-a.value;});
  var neg = steps.filter(function(s){return s.kind!=='carry' && s.value<=0;}).sort(function(a,b){return a.value-b.value;});
  var carryS = steps.filter(function(s){return s.kind==='carry';});
  return { steps: carryS.concat(pos, neg), first:first, last:last, months:months };
}

// ---------------------------------------------------------------- KPI sparklines
function sparkline(series, opts){
  opts = opts || {};
  var w = 300, h = 38, pad = 3;
  var all = []; series.forEach(function(s){ all = all.concat(s.values); });
  if (opts.floor != null) all.push(opts.floor);
  var mn = Math.min.apply(null, all), mx = Math.max.apply(null, all);
  if (opts.zero) { mn = Math.min(mn, 0); mx = Math.max(mx, 0); }
  if (mx - mn < 1e-9) { mx += 1; mn -= 1; }
  function X(i){ return pad + i * (w - 2*pad) / 11; }
  function Y(v){ return h - pad - (v - mn) / (mx - mn) * (h - 2*pad); }
  var svg = '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">';
  if (opts.floor != null) svg += '<line x1="0" x2="' + w + '" y1="' + Y(opts.floor).toFixed(1) + '" y2="' + Y(opts.floor).toFixed(1) + '" stroke="#fb7185" stroke-width="1" stroke-dasharray="3 2" opacity=".8"/>';
  if (opts.zero) svg += '<line x1="0" x2="' + w + '" y1="' + Y(0).toFixed(1) + '" y2="' + Y(0).toFixed(1) + '" stroke="#64748b" stroke-width=".8" opacity=".7"/>';
  if (opts.bars) {
    var s0 = series[0]; var bw = (w - 2*pad) / 12 * .62;
    s0.values.forEach(function(v,i){ var y0 = Y(0), y = Y(v); svg += '<rect x="' + (X(i)-bw/2).toFixed(1) + '" y="' + Math.min(y,y0).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1,Math.abs(y-y0)).toFixed(1) + '" rx="1" fill="' + (s0.colors ? s0.colors[i] : s0.color) + '" opacity=".9"/>'; });
  } else {
    if (opts.band && series.length >= 2) {
      var a = series[0].values, b = series[1].values;
      var p = a.map(function(v,i){ return X(i).toFixed(1)+','+Y(v).toFixed(1); }).concat(b.map(function(v,i){ return X(i).toFixed(1)+','+Y(v).toFixed(1); }).reverse()).join(' ');
      svg += '<polygon points="' + p + '" fill="' + opts.band + '" opacity=".22"/>';
    }
    series.forEach(function(s){
      var pts = s.values.map(function(v,i){ return X(i).toFixed(1)+','+Y(v).toFixed(1); }).join(' ');
      if (s.fill) { svg += '<polygon points="' + pad + ',' + (h-pad) + ' ' + pts + ' ' + (w-pad) + ',' + (h-pad) + '" fill="' + s.color + '" opacity=".12"/>'; }
      svg += '<polyline points="' + pts + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.width||1.8) + '" stroke-linejoin="round" stroke-linecap="round"' + (s.dash?' stroke-dasharray="'+s.dash+'"':'') + (s.glow?' style="filter:drop-shadow(0 0 3px '+s.color+')"':'') + '/>';
    });
    var last = series[0]; svg += '<circle cx="' + X(11).toFixed(1) + '" cy="' + Y(last.values[11]).toFixed(1) + '" r="2.2" fill="' + last.color + '"/>';
  }
  return svg.replace('<svg class="spark" ', '<svg class="spark" preserveAspectRatio="xMidYMid meet" ') + '</svg>';
}

// ---------------------------------------------------------------- render controls
function buildControls(){
  $('entitySeg').innerHTML = M.entities.map(function(e){ return '<button data-e="' + e + '">' + e + '</button>'; }).join('');
  $('periodSeg').innerHTML = ['FY','Q1','Q2','Q3','Q4'].map(function(p){ return '<button data-p="' + p + '">' + (p==='FY'?'FY '+YR:p) + '</button>'; }).join('');
  $('monthSeg').innerHTML = ML.map(function(p){ return '<button data-p="' + p + '">' + p + '</button>'; }).join('');
  document.querySelectorAll('[data-e]').forEach(function(b){ b.onclick = function(){ S.entity = b.dataset.e; render(); }; });
  document.querySelectorAll('[data-p]').forEach(function(b){ b.onclick = function(){ S.period = b.dataset.p; render(); }; });
  document.querySelectorAll('#bridgeMode button').forEach(function(b){ b.onclick = function(){ S.bridgeMode = b.dataset.mode; render(); }; });
  document.querySelectorAll('#mxMode button').forEach(function(b){ b.onclick = function(){ S.mxMode = b.dataset.mode; render(); }; });
  function bindToggle(id, key){
    var el = $(id);
    function flip(){ if (el.classList.contains('na')) return; S[key] = !S[key]; render(); }
    el.onclick = flip;
    el.onkeydown = function(ev){ if (ev.key===' ' || ev.key==='Enter') { ev.preventDefault(); flip(); } };
  }
  bindToggle('tgDelay','delay'); bindToggle('tgPause','pause');
  $('slStress').oninput = function(){ S.stress = Number(this.value); render(); };
  $('btnReset').onclick = function(){ S.delay=false; S.pause=false; S.stress=0; $('slStress').value = 0; render(); };
  $('btnPdf').onclick = function(){ window.print(); };
  if ($('btnPrintReady')) $('btnPrintReady').onclick = function(){ setPrintReady(!LIGHT); };
}
function syncControls(){
  document.querySelectorAll('[data-e]').forEach(function(b){ b.classList.toggle('on', b.dataset.e===S.entity); });
  document.querySelectorAll('[data-p]').forEach(function(b){ b.classList.toggle('on', b.dataset.p===S.period); });
  document.querySelectorAll('#bridgeMode button').forEach(function(b){ b.classList.toggle('on', b.dataset.mode===S.bridgeMode); });
  document.querySelectorAll('#mxMode button').forEach(function(b){ b.classList.toggle('on', b.dataset.mode===S.mxMode); });
  var off = S.entity === 'Offshore';
  [['tgDelay','delay'],['tgPause','pause']].forEach(function(t){
    var el=$(t[0]); el.classList.toggle('na', off); el.classList.toggle('on', S[t[1]] && !off); el.setAttribute('aria-checked', String(S[t[1]] && !off));
    el.title = off ? 'Not applicable to Offshore (debt issuance and buybacks are executed Onshore)' : '';
  });
  $('slVal').textContent = (S.stress>0?'+':'') + S.stress + '%';
  $('slWrap').classList.toggle('on', S.stress !== 0);
  var parts = [];
  if (S.delay && !off) parts.push('Q4 issuance delayed');
  if (S.pause && !off) parts.push('Q3 buybacks paused');
  if (S.stress) parts.push('Receipts ' + (S.stress>0?'+':'') + S.stress + '%');
  var chip = $('scenChip');
  if (parts.length) { chip.className='chip whatif'; chip.textContent = 'What-if active · ' + parts.join(' · '); }
  else { chip.className='chip'; chip.textContent = off && (S.delay||S.pause) ? 'Financing what-ifs apply to Onshore only · showing Current Forecast' : 'Scenario off · showing Current Forecast'; }
}

// ---------------------------------------------------------------- KPIs
function kpis(v){
  var idx = periodIdx(), last = idx[idx.length-1], e = v.e;
  var shownName = v.active ? 'What-If Scenario' : 'Current Forecast';
  var endS = v.shown.ending[last], endP = v.prior.ending[last], dEnd = r1(endS - endP);
  var ncfS = r1(sum(idx.map(function(m){return v.shown.ncf[m];}))), ncfP = r1(sum(idx.map(function(m){return v.prior.ncf[m];}))), dNcf = r1(ncfS - ncfP);
  // timing / permanent split of ending-cash variance at period end (cumulative from Jan)
  var timing = 0;
  for (var m=0;m<=last;m++) FLOW.forEach(function(k){ if (D.tags[e][k][m]==='timing') timing += v.current[k][m] - v.prior[k][m]; });
  timing = r1(timing);
  var baseVar = r1(v.current.ending[last] - v.prior.ending[last]);
  var perm = r1(baseVar - timing);
  var scenDelta = r1(endS - v.current.ending[last]);
  // min cushion across the 12-month horizon
  function minInfo(arr){ var mi=0; for (var i=1;i<12;i++) if (arr[i] < arr[mi]) mi=i; return { m:mi, v:arr[mi], c:r1(arr[mi]-v.floor) }; }
  var mc = minInfo(v.current.ending), ms = minInfo(v.shown.ending), mp = minInfo(v.prior.ending);
  var liq = r1(endS + v.headroom), liqP = r1(endP + v.headroom);
  var varSeries = ML.map(function(_,m){ return r1(v.shown.ending[m]-v.prior.ending[m]); });
  var ncfVarSeries = ML.map(function(_,m){ return r1(v.shown.ncf[m]-v.prior.ncf[m]); });
  var cushSeries = v.shown.ending.map(function(x){ return r1(x - v.floor); });
  var tag = v.active ? '<span class="tag">WHAT-IF</span>' : '';
  var tt = Math.abs(timing) + Math.abs(perm) || 1;
  var html = '';
  html += '<div class="card kpi" style="--accent:#22d3ee"><div class="lbl"><span>' + periodName() + ' Ending Cash</span>' + tag + '</div>'
    + '<div class="val">$' + fmt(endS) + '<small>M</small></div>'
    + '<div class="meta"><span class="delta ' + cls(dEnd) + '">' + arrow(dEnd) + ' ' + sgn(dEnd) + 'M · ' + pct(endP ? dEnd/Math.abs(endP)*100 : 0) + '</span><span>vs Prior $' + fmt(endP) + 'M</span></div>'
    + '<div class="foot">' + shownName + ' at end of ' + (idx.length===1 ? ML[last] : periodName()) + (v.active ? ' · vs Current ' + sgn(scenDelta) + 'M' : '') + '</div>'
    + sparkline([{values:v.shown.ending, color:v.active?C.what:C.cur, glow:true, fill:true},{values:v.prior.ending, color:'#94a3b8', dash:'3 2', width:1.3}], {band:'#22d3ee', floor:v.floor}) + '</div>';
  html += '<div class="card kpi" style="--accent:' + (dNcf>=0?'#10b981':'#f43f5e') + '"><div class="lbl"><span>Net Cash Flow Variance</span>' + tag + '</div>'
    + '<div class="val" style="color:' + (dNcf>0.05?'#6ee7b7':(dNcf<-0.05?'#fda4af':'#f1f5f9')) + '">' + sgn(dNcf) + '<small>M</small></div>'
    + '<div class="meta"><span>' + shownName + ' ' + sgn(ncfS) + 'M</span><span>· Prior ' + sgn(ncfP) + 'M</span></div>'
    + '<div class="foot">Net cash flow generated within ' + periodName() + '</div>'
    + sparkline([{values:ncfVarSeries, colors:ncfVarSeries.map(function(x,m){ var t=false; FLOW.forEach(function(k){ if (D.tags[e][k][m]==='timing') t=true; }); return t && !v.active ? C.timing : (x>=0?C.pos:C.neg); })}], {bars:true, zero:true}) + '</div>';
  html += '<div class="card kpi" style="--accent:' + (ms.c>=0?'#34d399':'#f43f5e') + '"><div class="lbl"><span>Minimum Liquidity Cushion</span>' + tag + '</div>'
    + '<div class="val" style="color:' + (ms.c>=0?'#f1f5f9':'#fda4af') + '">' + sgn(ms.c) + '<small>M</small></div>'
    + '<div class="meta"><span class="delta ' + (ms.c>=0?'pos':'neg') + '">' + (ms.c>=0?'ABOVE FLOOR':'BELOW FLOOR') + '</span><span>low ' + ML[ms.m] + ' · $' + fmt(ms.v) + 'M vs floor $' + fmt(v.floor) + 'M</span></div>'
    + '<div class="foot">Prior low ' + ML[mp.m] + ' cushion ' + sgn(mp.c) + 'M' + (v.active ? ' · Current ' + sgn(mc.c) + 'M' : '') + '</div>'
    + sparkline([{values:cushSeries, color:ms.c>=0?'#34d399':'#fb7185', fill:true, glow:true}], {zero:true}) + '</div>';
  html += '<div class="card kpi" style="--accent:#f59e0b"><div class="lbl"><span>Timing vs. Permanent Split</span></div>'
    + '<div class="val">' + sgn(perm) + '<small>M permanent</small></div>'
    + '<div class="meta"><span class="delta flat">◷ Timing ' + sgn(timing) + 'M</span><span>Total Δ ' + sgn(baseVar) + 'M</span></div>'
    + '<div class="splitbar"><i style="width:' + (Math.abs(timing)/tt*100).toFixed(1) + '%;background:#f59e0b"></i><i style="width:' + (Math.abs(perm)/tt*100).toFixed(1) + '%;background:' + (perm<0?'#f43f5e':'#10b981') + '"></i></div>'
    + '<div class="foot">' + (Math.abs(timing)<0.05 ? 'Timing shifts fully reversed by end of ' + periodName() : 'Timing shift still open at end of ' + periodName()) + (v.active ? ' · split shown for Current vs Prior' : '') + '</div>'
    + sparkline([{values:ML.map(function(_,m){ return r1(v.current.ending[m]-v.prior.ending[m]); }), color:'#fbbf24', width:1.8, glow:true}], {zero:true}) + '</div>';
  html += '<div class="card kpi" style="--accent:#818cf8"><div class="lbl"><span>Total Available Liquidity</span>' + tag + '</div>'
    + '<div class="val">$' + fmt(liq) + '<small>M</small></div>'
    + '<div class="meta"><span class="delta ' + cls(liq-liqP) + '">' + arrow(liq-liqP) + ' ' + sgn(liq-liqP) + 'M</span><span>vs Prior $' + fmt(liqP) + 'M</span></div>'
    + '<div class="foot">Ending cash + $' + fmt(v.headroom) + 'M committed revolver / CP headroom</div>'
    + sparkline([{values:v.shown.ending.map(function(x){return x+v.headroom;}), color:'#818cf8', fill:true, glow:true},{values:v.prior.ending.map(function(x){return x+v.headroom;}), color:'#94a3b8', dash:'3 2', width:1.3}], {floor:v.floor}) + '</div>';
  $('kpiGrid').innerHTML = html;
}

// ---------------------------------------------------------------- charts
var charts = {};

// ---------------------------------------------------------------- Print Ready (light theme)
// The dark theme stays the default on screen. "Print Ready" switches the screen to a light,
// print-friendly palette so the PDF can be previewed; clicking again ("Dark Theme") returns.
// Printing / Save as PDF always uses the light palette (see beforeprint / afterprint below).
var LIGHT = false;        // Print Ready toggled on (screen)
var PRINT_LIGHT = false;  // temporarily light while the browser print dialog / PDF export runs
function lightNow(){ return LIGHT || PRINT_LIGHT; }

var LIGHT_COLORS = {
  // text & neutrals
  '#e2e8f0':'#1e293b', '#f1f5f9':'#0f172a', '#cbd5e1':'#334155', '#94a3b8':'#475569', '#64748b':'#52607a', '#475569':'#94a3b8',
  // pastel accents -> darker shades that read on white
  '#6ee7b7':'#047857', '#fda4af':'#be123c', '#fecdd3':'#9f1239', '#fde68a':'#92400e', '#fcd34d':'#b45309',
  '#a5f3fc':'#0e7490', '#c7d2fe':'#4338ca', '#d8b4fe':'#7e22ce', '#e9d5ff':'#6b21a8',
  // series colours -> slightly deeper for contrast on white
  '#22d3ee':'#0891b2', '#fbbf24':'#d97706', '#c084fc':'#9333ea', '#fb7185':'#e11d48', '#f59e0b':'#d97706',
  '#34d399':'#059669', '#10b981':'#059669', '#f43f5e':'#e11d48', '#818cf8':'#6366f1',
  // dark marker fills (hollow dots) -> white
  '#0d1320':'#ffffff', '#06121a':'#ffffff', '#160b22':'#ffffff'
};
var LIGHT_RGBA = {
  '148,163,184': {'0.06':'0.10', '0.1':'0.22', '0.10':'0.22', '0.22':'0.28', '0.25':'0.40', '0.3':'0.40', '0.35':'0.45', '0.4':'0.50'},
  '100,116,139': {'0.35':'0.55'},
  '8,12,22': {'0.94':'0.98'}
};
var RGBA_REPLACE = { '8,12,22': '255,255,255' };
function lightColor(c){
  if (typeof c !== 'string') return c;
  var k = c.toLowerCase();
  if (LIGHT_COLORS[k]) return LIGHT_COLORS[k];
  var m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(k);
  if (m) {
    var key = m[1] + ',' + m[2] + ',' + m[3];
    var a = m[4] === undefined ? '1' : m[4];
    if (LIGHT_RGBA[key]) {
      var na = LIGHT_RGBA[key][a] !== undefined ? LIGHT_RGBA[key][a] : a;
      var rgb = RGBA_REPLACE[key] || key;
      return 'rgba(' + rgb + ',' + na + ')';
    }
  }
  return c;
}
function lightenDeep(o, depth){
  if (depth > 12 || o === null || o === undefined) return o;
  if (typeof o === 'string') return lightColor(o);
  if (Array.isArray(o)) return o.map(function(x){ return lightenDeep(x, depth + 1); });
  if (typeof o === 'object') {
    if (o.nodeType || (typeof window !== 'undefined' && (o === window || o === document))) return o;
    var proto = Object.getPrototypeOf(o);
    if (proto !== Object.prototype && proto !== null && !o.colorStops) return o;
    var out = {};
    Object.keys(o).forEach(function(key){
      var val = o[key];
      if (key === 'formatter' && typeof val === 'function') {
        out[key] = (function(f){ return function(){ var res = f.apply(this, arguments); return typeof res === 'string' ? lightenHtml(res) : res; }; })(val);
      } else if (key === 'renderItem' && typeof val === 'function') {
        out[key] = (function(f){ return function(){ return lightenDeep(f.apply(this, arguments), 0); }; })(val);
      } else if (typeof val === 'function') {
        out[key] = val;
      } else {
        out[key] = lightenDeep(val, depth + 1);
      }
    });
    return out;
  }
  return o;
}
function lightenHtml(h){
  return h.replace(/#[0-9a-fA-F]{6}\b/g, function(c){ return lightColor(c); })
          .replace(/rgba?\([^)]*\)/g, function(c){ return lightColor(c); });
}
var RAW_OPTS = {};
var NO_ANIM = false;  // true while swapping palettes, so markLines/labels are drawn immediately
function themed(opt){
  var o = lightNow() ? lightenDeep(opt, 0) : opt;
  if (NO_ANIM) { o = Object.assign({}, o, { animation: false }); }
  return o;
}
function setChartOption(id, opt){
  RAW_OPTS[id] = opt;
  chart(id).setOption(themed(opt), true);
}
function applySparkTheme(){
  document.querySelectorAll('svg.spark').forEach(function(svg){
    [svg].concat(Array.prototype.slice.call(svg.querySelectorAll('*'))).forEach(function(el){
      ['stroke', 'fill'].forEach(function(a){
        var v = el.getAttribute(a);
        if (!v || v === 'none') return;
        var key = 'data-dark-' + a;
        if (!el.hasAttribute(key)) el.setAttribute(key, v);
        el.setAttribute(a, lightNow() ? lightColor(el.getAttribute(key)) : el.getAttribute(key));
      });
      var st = el.getAttribute('style');
      if (st && st.indexOf('drop-shadow') >= 0) {
        if (!el.hasAttribute('data-dark-style')) el.setAttribute('data-dark-style', st);
        var base = el.getAttribute('data-dark-style');
        el.setAttribute('style', lightNow() ? base.replace(/drop-shadow\([^)]*\)/, 'none').replace('filter:none;', '') : base);
      }
    });
  });
}
function applyTheme(){
  var light = lightNow();
  document.body.classList.toggle('light', light);
  var prevNoAnim = NO_ANIM;
  NO_ANIM = true;
  Object.keys(RAW_OPTS).forEach(function(id){ if (!$(id)) { if (charts[id]) { try { charts[id].dispose(); } catch (e) {} delete charts[id]; } delete RAW_OPTS[id]; return; } chart(id).setOption(themed(RAW_OPTS[id]), true); });
  NO_ANIM = prevNoAnim;
  applySparkTheme();
  var b = $('btnPrintReady');
  if (b) {
    b.classList.toggle('on', LIGHT);
    b.setAttribute('aria-pressed', String(LIGHT));
    var lbl = b.querySelector('.prlbl'); if (lbl) lbl.textContent = LIGHT ? 'Dark Theme' : 'Print Ready';
    b.title = LIGHT ? 'Return to the dark on-screen theme. The PDF is light either way.' : 'Switch to the light Print Ready theme to preview the PDF. Click again to return to the dark theme.';
  }
  window.__forecastTheme = light ? 'light' : 'dark';
}
function setPrintReady(on){ LIGHT = !!on; applyTheme(); }
window.__setPrintReady = setPrintReady;

function chart(id){ var el = $(id); if (charts[id] && charts[id].getDom() !== el) { try { charts[id].dispose(); } catch (e) {} delete charts[id]; } if (!charts[id]) charts[id] = echarts.init(el, null, {renderer:'svg'}); return charts[id]; }

function renderBridge(v){
  if (S.bridgeMode === 'levels') { renderLevels(v); bindBridgeClicks(); renderDrill(v); return; }
  var b = bridgeSteps(v), e = v.e, last = b.last;
  var startVal = v.prior.ending[last], endVal = v.shown.ending[last];
  var cats = ['Prior Ending Cash'], base = [], rise = [], fall = [], tot = [], labels = [];
  var run = startVal, minY = Math.min(startVal, endVal), maxY = Math.max(startVal, endVal);
  cats.push(); base.push(0); rise.push('-'); fall.push('-'); tot.push(startVal); labels.push({v:startVal, kind:'total'});
  b.steps.forEach(function(s){
    cats.push(s.name);
    var from = run, to = r1(run + s.value); run = to;
    minY = Math.min(minY, from, to); maxY = Math.max(maxY, from, to);
    if (s.value >= 0) { base.push(from); rise.push(s.value); fall.push('-'); }
    else { base.push(to); rise.push('-'); fall.push(-s.value); }
    tot.push('-'); labels.push({v:s.value, kind:s.value>=0?'pos':'neg'});
  });
  cats.push(v.active ? 'What-If Ending Cash' : 'Current Ending Cash');
  base.push(0); rise.push('-'); fall.push('-'); tot.push(endVal); labels.push({v:endVal, kind:'total'});
  var stepsMeta = [null].concat(b.steps, [null]);
  BRIDGE_BARS = stepsMeta.map(function(s){ return s && s.kind !== 'carry' ? { key:s.key || keyOfName(s.name), basis:'var', value:s.value } : null; });
  var narrow = $('cBridge').clientWidth < 560;
  var span = Math.max(1, maxY - minY);
  var yMin = Math.floor((minY - span*0.35) / 50) * 50, yMax = Math.ceil((maxY + span*0.25) / 50) * 50;
  var endColor = v.active ? C.what : C.cur;
  var opt = {
    animationDuration: 500,
    grid:{ left: narrow ? 50 : 62, right: narrow ? 10 : 18, top:34, bottom: narrow ? 78 : 64 },
    tooltip: Object.assign({}, TIP, { trigger:'item', formatter:function(p){ return bridgeTip(v, p.dataIndex, stepsMeta, cats, startVal, endVal); }}),
    xAxis:{ type:'category', data:cats, axisLine:{lineStyle:{color:'rgba(148,163,184,.25)'}}, axisTick:{show:false}, axisLabel:Object.assign({}, AXIS_LBL, { fontFamily:'Inter, sans-serif', interval:0, rotate: narrow ? 42 : (cats.length>7 ? 24 : 0), fontSize: narrow ? 9.5 : 11, width: narrow ? 64 : 92, overflow: narrow ? 'truncate' : 'break', lineHeight:13, formatter: narrow ? function(x){ return x.replace(' Ending Cash','').replace('Customer Collections','Collections').replace('Share Buybacks','Buybacks').replace('M&A / Licensing','M&A').replace('Opening Cash Variance','Opening Δ'); } : undefined }) },
    yAxis:{ type:'value', min:yMin, max:yMax, axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return fmt(x); } }), splitLine:{lineStyle:{color:C.grid}}, name:'$M', nameTextStyle:{color:'#64748b', fontSize:10} },
    series:[
      { type:'bar', stack:'wf', data:base, itemStyle:{color:'transparent'}, emphasis:{itemStyle:{color:'transparent'}}, silent:true, tooltip:{show:false} },
      { name:'Favorable', type:'bar', stack:'wf', data:rise, barMaxWidth:46, itemStyle:{ borderRadius:[5,5,2,2], color:grad('#34d399','rgba(16,185,129,.35)'), shadowBlur:12, shadowColor:'rgba(16,185,129,.35)' } },
      { name:'Unfavorable', type:'bar', stack:'wf', data:fall, barMaxWidth:46, itemStyle:{ borderRadius:[2,2,5,5], color:grad('rgba(244,63,94,.40)','#f43f5e'), shadowBlur:12, shadowColor:'rgba(244,63,94,.30)' } },
      { name:'Total', type:'bar', stack:'wf', data:tot.map(function(x,i){ if (x==='-') return '-'; return { value:x, itemStyle:{ borderRadius:[5,5,2,2], color: i===0 ? grad('#94a3b8','rgba(100,116,139,.35)') : grad(endColor, v.active ? 'rgba(192,132,252,.3)' : 'rgba(34,211,238,.28)'), shadowBlur:16, shadowColor: i===0 ? 'rgba(148,163,184,.3)' : (v.active?'rgba(192,132,252,.5)':'rgba(34,211,238,.5)') } }; }), barMaxWidth:50 },
      { type:'custom', silent:true, data: labels.map(function(l,i){ return [i, l.v, l.kind]; }), renderItem:function(params, api){
          var i = api.value(0), kind = api.value(2), val = api.value(1);
          var s = stepsMeta[i];
          var top;
          if (kind==='total') top = api.coord([i, val])[1];
          else { var bi = base[i]; top = api.coord([i, kind==='pos' ? bi + val : bi])[1]; }
          var x = api.coord([i, 0])[0];
          var txt = kind==='total' ? '$' + fmt(val) + 'M' : sgn(val) ;
          var col = kind==='total' ? (i===0 ? '#e2e8f0' : (v.active ? '#e9d5ff' : '#a5f3fc')) : (kind==='pos' ? '#6ee7b7' : '#fda4af');
          if (s && s.kind==='carry') col = '#fde68a';
          return { type:'text', x:x, y:top - 9, style:{ text: txt + (s && s.timing ? ' ◷' : ''), fill: col, font:'600 11.5px "SF Mono", Consolas, monospace', align:'center', verticalAlign:'bottom' } };
        } },
      { type:'custom', silent:true, data:[[0]], renderItem:function(){ return { type:'group', children:[] }; },
        markLine:{ silent:true, symbol:'none', lineStyle:{ color:'rgba(148,163,184,.35)', type:'dotted', width:1 }, label:{ show:false },
          data: connectorData(startVal, b.steps) } }
    ]
  };
  setChartOption('cBridge', opt, true);
  var modeTxt = S.bridgeMode==='ytd' ? 'cumulative driver variances Jan–' + ML[last] : (b.first>0 ? 'opening carry-in + driver variances within ' + periodName() : 'driver variances within ' + periodName());
  $('bridgeSub').textContent = e + ' · ' + periodName() + ' · starts at Prior ending cash $' + fmt(startVal) + 'M, ' + modeTxt + ', lands on ' + (v.active?'What-If':'Current') + ' ending cash $' + fmt(endVal) + 'M (Δ ' + sgn(endVal-startVal) + 'M) · ◷ = timing';
  $('bridgeTitle').textContent = 'Variance Waterfall — Prior → ' + (v.active?'What-If':'Current') + ' Ending Cash';
  bindBridgeClicks();
  renderDrill(v);
  window.__bridgeCheck = { start:startVal, steps:b.steps.map(function(s){return s.value;}), end:endVal, recon: r1(startVal + sum(b.steps.map(function(s){return s.value;})) - endVal) };
}
function connectorData(startVal, steps){
  var out = [], run = startVal;
  steps.forEach(function(s, i){
    out.push([{ coord:[i, run] }, { coord:[i+1, run] }]);
    run = r1(run + s.value);
  });
  out.push([{ coord:[steps.length, run] }, { coord:[steps.length+1, run] }]);
  return out;
}

function periodBands(){
  var idx = periodIdx();
  if (idx.length === 12) return [];
  return [[{ xAxis: ML[idx[0]], itemStyle:{ color:'rgba(34,211,238,.06)' } }, { xAxis: ML[idx[idx.length-1]] }]];
}

function renderTraj(v){
  var e = v.e;
  var scen = scenarioEnding(e);
  var cur = v.current.ending, pri = v.prior.ending;
  var hi = ML.map(function(_,m){ return Math.max(cur[m], pri[m]); });
  var lo = ML.map(function(_,m){ return Math.min(cur[m], pri[m]); });
  var all = cur.concat(pri, [v.floor]).concat(v.active ? scen : []);
  var mn = Math.min.apply(null, all), mx = Math.max.apply(null, all);
  var series = [
    { name:'Band base', type:'line', data:lo, stack:'band', symbol:'none', lineStyle:{opacity:0}, silent:true, tooltip:{show:false}, z:1 },
    { name:'Variance gap', type:'line', data:hi.map(function(x,m){ return r1(x-lo[m]); }), stack:'band', symbol:'none', lineStyle:{opacity:0}, areaStyle:{ color:grad('rgba(34,211,238,.26)','rgba(34,211,238,.04)') }, silent:true, tooltip:{show:false}, z:1 },
    { name:'Prior Forecast', type:'line', data:pri, smooth:.3, symbol:'circle', symbolSize:6, lineStyle:{ color:C.priLine, width:2, type:'dashed', opacity:.85 }, itemStyle:{ color:'#0d1320', borderColor:C.priLine, borderWidth:2 }, z:3 },
    { name:'Current Forecast', type:'line', data:cur, smooth:.3, symbol:'circle', symbolSize:7, lineStyle:{ color:C.cur, width:3, shadowBlur:14, shadowColor:'rgba(34,211,238,.65)' }, itemStyle:{ color:'#06121a', borderColor:C.cur, borderWidth:2.2 },
      areaStyle:{ color:grad('rgba(34,211,238,.10)','rgba(34,211,238,0)') }, z:4,
      markLine:{ silent:true, symbol:'none', data:[{ yAxis:v.floor, lineStyle:{ color:C.floor, type:'dashed', width:1.6 }, label:{ formatter:'Min Liquidity Floor  $' + fmt(v.floor) + 'M', position:'insideStartTop', color:'#fecdd3', backgroundColor:'rgba(244,63,94,.16)', borderColor:'rgba(251,113,133,.45)', borderWidth:1, borderRadius:6, padding:[3,8], fontSize:11, fontWeight:600 } }] },
      markArea:{ silent:true, data: periodBands() } },
  ];
  if (v.active) series.push({ name:'What-If Scenario', type:'line', data:scen, smooth:.3, symbol:'diamond', symbolSize:8, lineStyle:{ color:C.what, width:2.8, type:'dashed', shadowBlur:16, shadowColor:'rgba(192,132,252,.75)' }, itemStyle:{ color:'#160b22', borderColor:C.what, borderWidth:2.2 }, z:5 });
  var legendNames = ['Current Forecast','Prior Forecast'].concat(v.active?['What-If Scenario']:[]);
  setChartOption('cTraj', {
    animationDuration:500,
    grid:{ left:62, right:22, top:44, bottom:34 },
    legend:{ data:legendNames, top:6, right:8, textStyle:{ color:'#cbd5e1', fontSize:11.5 }, itemWidth:20, itemHeight:8, icon:'roundRect' },
    tooltip: Object.assign({}, TIP, { trigger:'axis', axisPointer:{ type:'line', lineStyle:{ color:'rgba(148,163,184,.35)' } }, formatter:function(ps){
      var m = ps[0].dataIndex;
      var rows = [['Prior Forecast', pri[m], C.priLine], ['Current Forecast', cur[m], C.cur]];
      if (v.active) rows.push(['What-If Scenario', scen[m], C.what]);
      var h = '<div style="font-weight:700;margin-bottom:6px">' + ML[m] + ' ' + YR + ' · ' + e + ' Ending Cash</div><table style="border-collapse:collapse;font-family:SF Mono,Consolas,monospace;font-variant-numeric:tabular-nums">';
      rows.forEach(function(r){ h += '<tr><td style="padding:1px 14px 1px 0"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:' + r[2] + ';margin-right:6px"></span>' + r[0] + '</td><td style="text-align:right">$' + fmt(r[1],1) + 'M</td></tr>'; });
      h += '<tr><td style="padding-top:4px;color:#94a3b8">Δ Current vs Prior</td><td style="text-align:right;padding-top:4px;color:' + (cur[m]-pri[m]>=0?'#6ee7b7':'#fda4af') + '">' + sgn(cur[m]-pri[m],1) + 'M</td></tr>';
      if (v.active) h += '<tr><td style="color:#d8b4fe">Δ What-If vs Current</td><td style="text-align:right;color:#d8b4fe">' + sgn(scen[m]-cur[m],1) + 'M</td></tr>';
      var ref = v.active ? scen[m] : cur[m];
      h += '<tr><td style="color:#94a3b8">Cushion over floor</td><td style="text-align:right;color:' + (ref-v.floor>=0?'#6ee7b7':'#fda4af') + '">' + sgn(ref-v.floor,1) + 'M</td></tr></table>';
      return h;
    }}),
    xAxis:{ type:'category', data:ML, boundaryGap:false, axisLine:{lineStyle:{color:'rgba(148,163,184,.25)'}}, axisTick:{show:false}, axisLabel:AXIS_LBL },
    yAxis:{ type:'value', min: Math.floor((mn - (mx-mn)*0.18) / 100) * 100, max: Math.ceil((mx + (mx-mn)*0.12) / 100) * 100, axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return fmt(x); } }), splitLine:{lineStyle:{color:C.grid}}, name:'$M', nameTextStyle:{color:'#64748b', fontSize:10} },
    series: series
  }, true);
}

function renderTiming(v){
  var e = v.e;
  var ncfVar = [], timing = [], perm = [], cum = [];
  for (var m=0;m<12;m++){
    var t = 0; FLOW.forEach(function(k){ if (D.tags[e][k][m]==='timing') t += v.current[k][m]-v.prior[k][m]; });
    var nv = v.shown.ncf[m] - v.prior.ncf[m];
    timing.push(r1(t)); perm.push(r1(nv - t)); ncfVar.push(r1(nv));
    cum.push(r1(v.shown.ending[m] - v.prior.ending[m]));
  }
  function bar(val, color1, color2){ return { value: val, itemStyle:{ color: val>=0 ? grad(color1, color2) : grad(color2, color1), borderRadius: val>=0 ? [4,4,0,0] : [0,0,4,4] } }; }
  var sTiming = timing.map(function(x){ return Math.abs(x)<0.05 ? '-' : bar(x, '#fbbf24', 'rgba(245,158,11,.35)'); });
  var sPos = perm.map(function(x,m){ return x > 0.05 || (Math.abs(x)<=0.05 && Math.abs(timing[m])<=0.05) ? bar(x, '#34d399', 'rgba(16,185,129,.30)') : '-'; });
  var sNeg = perm.map(function(x){ return x < -0.05 ? bar(x, 'rgba(244,63,94,.35)', '#f43f5e') : '-'; });
  setChartOption('cTiming', {
    animationDuration:500,
    grid:{ left:58, right:22, top:44, bottom:30 },
    legend:{ data:['Permanent variance','Timing shift','Cumulative ending cash variance'], top:6, right:4, textStyle:{ color:'#cbd5e1', fontSize:11 }, itemWidth:14, itemHeight:8 },
    tooltip: Object.assign({}, TIP, { trigger:'axis', axisPointer:{ type:'shadow', shadowStyle:{ color:'rgba(148,163,184,.06)' } }, formatter:function(ps){
      var m = ps[0].dataIndex;
      var h = '<div style="font-weight:700;margin-bottom:6px">' + ML[m] + ' ' + YR + ' · ' + e + '</div><table style="border-collapse:collapse;font-family:SF Mono,Consolas,monospace;font-variant-numeric:tabular-nums">';
      h += '<tr><td style="padding-right:14px">Net cash flow variance</td><td style="text-align:right">' + sgn(ncfVar[m],1) + 'M</td></tr>';
      h += '<tr><td style="color:#fcd34d">◷ Timing component</td><td style="text-align:right">' + sgn(timing[m],1) + 'M</td></tr>';
      h += '<tr><td style="color:#cbd5e1">Permanent component</td><td style="text-align:right">' + sgn(perm[m],1) + 'M</td></tr>';
      h += '<tr><td style="color:#a5f3fc;padding-top:4px">Cumulative ending cash Δ</td><td style="text-align:right;padding-top:4px;color:#a5f3fc">' + sgn(cum[m],1) + 'M</td></tr></table>';
      var notes = [];
      FLOW.forEach(function(k){ var dv = r1(v.current[k][m]-v.prior[k][m]); if (Math.abs(dv)>=0.05) notes.push(SHORT[k] + ' ' + sgn(dv) + (D.notes.current[e][k][m] ? ' — ' + D.notes.current[e][k][m] : '')); });
      notes.forEach(function(n){ h += '<div style="color:#fde68a;margin-top:4px;line-height:1.35;max-width:380px">' + esc(n) + '</div>'; });
      return h;
    }}),
    xAxis:{ type:'category', data:ML, axisLine:{lineStyle:{color:'rgba(148,163,184,.25)'}}, axisTick:{show:false}, axisLabel:AXIS_LBL },
    yAxis:{ type:'value', axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return sgn(x); } }), splitLine:{lineStyle:{color:C.grid}}, name:'$M', nameTextStyle:{color:'#64748b', fontSize:10} },
    series:[
      { name:'Timing shift', type:'bar', stack:'v', data:sTiming, barMaxWidth:30 },
      { name:'Permanent variance', type:'bar', stack:'v', data:sPos, barMaxWidth:30 },
      { name:'Permanent variance (neg)', type:'bar', stack:'v', data:sNeg, barMaxWidth:30, tooltip:{show:false} },
      { name:'Cumulative ending cash variance', type:'line', data:cum, smooth:.25, symbol:'circle', symbolSize:7, lineStyle:{ color:'#a5f3fc', width:2.4, shadowBlur:10, shadowColor:'rgba(165,243,252,.6)' }, itemStyle:{ color:'#06121a', borderColor:'#a5f3fc', borderWidth:2 }, z:5,
        markLine:{ silent:true, symbol:'none', data:[{ yAxis:0, lineStyle:{ color:'rgba(148,163,184,.4)', width:1 }, label:{show:false} }] },
        markArea:{ silent:true, data: periodBands() },
        label:{ show:true, position:'top', color:'#a5f3fc', fontSize:10, fontFamily:'SF Mono, Consolas, monospace', formatter:function(p){ return (p.dataIndex===2 || p.dataIndex===3 || p.dataIndex===11) ? sgn(p.value) : ''; } } }
    ]
  }, true);
  // insights
  var tMonths = []; for (var m2=0;m2<12;m2++) if (Math.abs(timing[m2])>=0.05) tMonths.push(m2);
  var tGross = sum(timing.map(Math.abs));
  var html = '';
  if (tMonths.length >= 2) {
    html += '<div class="ins"><div class="il">Timing shift detected</div><div class="iv" style="color:#fcd34d">' + sgn(timing[tMonths[0]]) + 'M → ' + sgn(timing[tMonths[1]]) + 'M</div><div class="id">' + ML[tMonths[0]] + ' → ' + ML[tMonths[1]] + ': Onshore estimated tax paid one month early; cumulative Δ back to ' + sgn(cum[tMonths[1]]) + 'M in ' + ML[tMonths[1]] + '.</div></div>';
  } else {
    html += '<div class="ins"><div class="il">Timing shifts</div><div class="iv" style="color:#fcd34d">None</div><div class="id">No timing-shift items tagged for ' + e + '; all variance is permanent.</div></div>';
  }
  html += '<div class="ins"><div class="il">Permanent Δ · FY ending cash</div><div class="iv" style="color:' + (cum[11]>=0?'#6ee7b7':'#fda4af') + '">' + sgn(r1(v.current.ending[11]-v.prior.ending[11])) + 'M</div><div class="id">True change in full-year cash after timing reversals' + (v.active ? ' (Current vs Prior)' : '') + '.</div></div>';
  var fy = {};
  FLOW.forEach(function(k){ fy[k] = r1(sum(ML.map(function(_,m){ return v.current[k][m]-v.prior[k][m]; }))); });
  var top = FLOW.filter(function(k){ return Math.abs(fy[k])>=0.05; }).sort(function(a,b){ return Math.abs(fy[b])-Math.abs(fy[a]); }).slice(0,2);
  top.forEach(function(k){ html += '<div class="ins"><div class="il">Permanent driver · ' + esc(SHORT[k]) + '</div><div class="iv" style="color:' + (fy[k]>=0?'#6ee7b7':'#fda4af') + '">' + sgn(fy[k]) + 'M</div><div class="id">FY ' + YR + ' variance vs Prior Forecast</div></div>'; });
  while ((html.match(/class="ins"/g)||[]).length < 4) html += '<div class="ins"><div class="il">Gross timing volume</div><div class="iv">' + fmt(tGross) + 'M</div><div class="id">Absolute timing movements across the year.</div></div>';
  $('timingInsights').innerHTML = html;
}

function renderLiq(v){
  var e = v.e, end = v.shown.ending, hr = v.headroom;
  setChartOption('cLiq', {
    animationDuration:500,
    grid:{ left:62, right:22, top:44, bottom:30 },
    legend:{ data:['Ending Cash','Revolver / CP Headroom','Total Available Liquidity'].concat(v.active?[]:['Prior Total Liquidity']), top:6, right:4, textStyle:{ color:'#cbd5e1', fontSize:11 }, itemWidth:14, itemHeight:8 },
    tooltip: Object.assign({}, TIP, { trigger:'axis', axisPointer:{ type:'shadow', shadowStyle:{ color:'rgba(148,163,184,.06)' } }, formatter:function(ps){
      var m = ps[0].dataIndex;
      var h = '<div style="font-weight:700;margin-bottom:6px">' + ML[m] + ' ' + YR + ' · ' + e + '</div><table style="border-collapse:collapse;font-family:SF Mono,Consolas,monospace;font-variant-numeric:tabular-nums">';
      h += '<tr><td style="padding-right:14px">Ending cash' + (v.active?' (what-if)':'') + '</td><td style="text-align:right">$' + fmt(end[m],1) + 'M</td></tr>';
      h += '<tr><td>Committed headroom</td><td style="text-align:right">$' + fmt(hr,1) + 'M</td></tr>';
      h += '<tr><td style="color:#c7d2fe">Total available liquidity</td><td style="text-align:right;color:#c7d2fe">$' + fmt(end[m]+hr,1) + 'M</td></tr>';
      h += '<tr><td style="color:#94a3b8">Prior total liquidity</td><td style="text-align:right">$' + fmt(v.prior.ending[m]+hr,1) + 'M</td></tr>';
      h += '<tr><td style="color:#fda4af">Min liquidity floor</td><td style="text-align:right;color:#fda4af">$' + fmt(v.floor,1) + 'M</td></tr></table>';
      return h;
    }}),
    xAxis:{ type:'category', data:ML, axisLine:{lineStyle:{color:'rgba(148,163,184,.25)'}}, axisTick:{show:false}, axisLabel:AXIS_LBL },
    yAxis:{ type:'value', max: Math.ceil((Math.max.apply(null, end) + hr) * 1.12 / 500) * 500, axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return fmt(x); } }), splitLine:{lineStyle:{color:C.grid}}, name:'$M', nameTextStyle:{color:'#64748b', fontSize:10} },
    series:[
      { name:'Ending Cash', type:'bar', stack:'l', data:end, barMaxWidth:30, itemStyle:{ color: v.active ? grad('rgba(192,132,252,.95)','rgba(139,92,246,.45)') : grad('rgba(34,211,238,.95)','rgba(14,116,144,.45)') } },
      { name:'Revolver / CP Headroom', type:'bar', stack:'l', data:ML.map(function(){ return hr; }), barMaxWidth:30, itemStyle:{ color:grad('rgba(129,140,248,.55)','rgba(99,102,241,.18)'), borderRadius:[4,4,0,0], borderColor:'rgba(165,180,252,.35)', borderWidth:1, borderType:'dashed' },
        markLine:{ silent:true, symbol:'none', data:[
          { yAxis:v.floor, lineStyle:{ color:C.floor, type:'dashed', width:1.5 }, label:{ formatter:'Floor $' + fmt(v.floor) + 'M', position:'insideStartTop', color:'#fecdd3', backgroundColor:'rgba(244,63,94,.16)', borderColor:'rgba(251,113,133,.45)', borderWidth:1, borderRadius:6, padding:[3,8], fontSize:11 } },
          { yAxis:hr + v.floor, lineStyle:{ color:'rgba(251,191,36,.55)', type:'dotted', width:1.2 }, label:{ formatter:'Floor + Headroom  $' + fmt(hr+v.floor) + 'M', position:'insideEndTop', color:'#fde68a', fontSize:10.5 } }
        ] },
        markArea:{ silent:true, data: periodBands() } },
      { name:'Total Available Liquidity', type:'line', data:end.map(function(x){ return r1(x+hr); }), symbol:'circle', symbolSize:5, smooth:.2, lineStyle:{ color:'#c7d2fe', width:2, shadowBlur:10, shadowColor:'rgba(199,210,254,.55)' }, itemStyle:{ color:'#0d1320', borderColor:'#c7d2fe', borderWidth:1.8 }, symbolSize:5, z:6 },
      { name:'Prior Total Liquidity', type:'line', data:v.prior.ending.map(function(x){ return r1(x+hr); }), symbol:'none', lineStyle:{ color:'#fbbf24', type:'dashed', width:1.6, opacity: v.active ? 0 : .8 }, itemStyle:{ color:'#fbbf24' } }
    ]
  }, true);
  $('liqSub').textContent = e + ' · ending cash + $' + fmt(hr) + 'M committed revolver / CP headroom · dashed red = $' + fmt(v.floor) + 'M minimum liquidity floor' + (v.active ? ' · bars show What-If Scenario' : '');
  var minTot = Math.min.apply(null, end.map(function(x){ return x+hr; }));
  var minEnd = Math.min.apply(null, end);
  var decL = end[11] + hr;
  $('liqInsights').innerHTML =
    '<div class="ins"><div class="il">Lowest total liquidity</div><div class="iv" style="color:#c7d2fe">$' + fmt(minTot) + 'M</div><div class="id">' + ML[end.indexOf(minEnd)] + ' ' + YR + ' · incl. headroom</div></div>' +
    '<div class="ins"><div class="il">' + ML[11] + ' ' + YR + ' total liquidity</div><div class="iv">$' + fmt(decL) + 'M</div><div class="id">Δ vs Prior ' + sgn(decL - (v.prior.ending[11]+hr)) + 'M</div></div>' +
    '<div class="ins"><div class="il">Headroom reliance</div><div class="iv" style="color:#6ee7b7">' + (minEnd >= v.floor ? 'None' : 'Required') + '</div><div class="id">' + (minEnd >= v.floor ? 'Cash alone stays above the policy floor all year' : 'Cash dips below floor; revolver / CP backstops') + '</div></div>' +
    '<div class="ins"><div class="il">Months below floor</div><div class="iv">' + end.filter(function(x){ return x < v.floor; }).length + '</div><div class="id">of 12 months · ' + (v.active ? 'What-If' : 'Current') + ' Forecast</div></div>';
}

// ---------------------------------------------------------------- matrix
var MX_ROWS = [
  {sec:'Balances & Policy'},
  {k:'beginning', kind:'bal'},
  {sec:'Operating Cash Flow'},
  {k:'collections'},{k:'payroll'},{k:'vendor'},{k:'taxes'},{k:'cfo', kind:'sub'},
  {sec:'Investing Cash Flow'},
  {k:'capex'},{k:'ma'},{k:'cfi', kind:'sub'},
  {sec:'Financing Cash Flow'},
  {k:'debt'},{k:'dividends'},{k:'buybacks'},{k:'intercompany'},{k:'cff', kind:'sub'},
  {k:'ncf', kind:'tot'},
  {k:'ending', kind:'bal'},
  {sec:'Liquidity Policy'},
  {k:'floor', kind:'pol'},{k:'headroom', kind:'pol'},{k:'liquidity', kind:'pol'}
];
var BALANCE_LIKE = { beginning:1, ending:1, floor:1, headroom:1, liquidity:1 };
function rowComponents(k){
  if (k==='cfo') return D.groups.Operating; if (k==='cfi') return D.groups.Investing; if (k==='cff') return D.groups.Financing;
  if (k==='ncf') return FLOW; return [k];
}
function heatColor(val, maxAbs){
  if (Math.abs(val) < 0.05 || !maxAbs) return '';
  var a = Math.min(1, Math.abs(val)/maxAbs);
  var alpha = (0.07 + 0.40 * Math.pow(a, .8)).toFixed(3);
  return val > 0 ? 'background:rgba(16,185,129,' + alpha + ');' : 'background:rgba(244,63,94,' + alpha + ');';
}
function renderMatrix(v){
  var e = v.e, mode = S.mxMode, idx = periodIdx();
  var inSel = {}; idx.forEach(function(m){ inSel[m]=1; });
  var shown = v.shown, prior = v.prior;
  var maxAbs = 0;
  if (mode==='var') MX_ROWS.forEach(function(r){ if (!r.k || r.kind==='pol') return; for (var m=0;m<12;m++) maxAbs = Math.max(maxAbs, Math.abs(shown[r.k][m]-prior[r.k][m])); });
  var h = '<thead><tr><th>Line Item ($M)</th>' + ML.map(function(l,m){ return '<th class="' + (inSel[m]?'insel':'') + '">' + l + '-' + YR.slice(2) + '</th>'; }).join('') + '<th class="fy">FY ' + YR + '</th></tr></thead><tbody>';
  MX_ROWS.forEach(function(r){
    if (r.sec) { h += '<tr class="sec"><td colspan="14">' + r.sec + '</td></tr>'; return; }
    var k = r.k;
    h += '<tr class="' + (r.kind||'') + '"><td>' + esc(LINE[k].label) + '</td>';
    for (var m=0;m<12;m++){
      var sv = shown[k][m], pv = prior[k][m], dv = r1(sv - pv);
      var val = mode==='var' ? dv : (mode==='current' ? sv : pv);
      var style = mode==='var' && r.kind!=='pol' ? heatColor(dv, maxAbs) : '';
      var comps = rowComponents(k);
      var hasNote = false, noteTxt = [];
      comps.forEach(function(c){
        var cdv = r1(shown[c][m] - prior[c][m]);
        if (Math.abs(cdv) >= 0.05 && FLOW.indexOf(c)>=0) {
          var n = D.notes.current[e][c][m];
          var base = r1(v.current[c][m] - prior[c][m]);
          var wi = v.active && Math.abs(cdv-base)>=0.05 ? ' [incl. what-if ' + sgn(cdv-base,1) + ']' : '';
          hasNote = true;
          noteTxt.push((comps.length>1 ? SHORT[c] + ' ' : '') + sgn(cdv,1) + 'M' + (n ? ' — ' + n : '') + wi);
        }
      });
      if (k==='intercompany' && e==='Consolidated') { hasNote = false; noteTxt = ['Intercompany / repatriation flows eliminate on consolidation (nets to $0).']; if (Math.abs(dv)<0.05 && mode==='var') hasNote = false; }
      var txt = (mode==='var') ? (Math.abs(val)<0.05 ? '<span style="color:#475569">·</span>' : sgn(val,1)) : fmt(val,1);
      var tcls = mode==='var' && Math.abs(val)>=0.05 ? (val>0?' class="pos-t' : ' class="neg-t') : ' class="';
      h += '<td' + tcls + (hasNote ? ' hasnote' : '') + (inSel[m] ? ' insel' : '') + '" style="' + style + '" data-k="' + k + '" data-m="' + m + '" data-notes="' + esc(JSON.stringify(noteTxt)) + '">' + txt + '</td>';
    }
    // FY column
    var fyS, fyP;
    if (BALANCE_LIKE[k]) { fyS = shown[k][k==='beginning'?0:11]; fyP = prior[k][k==='beginning'?0:11]; }
    else { fyS = sum(shown[k]); fyP = sum(prior[k]); }
    var fyD = r1(fyS - fyP);
    var fyV = mode==='var' ? fyD : (mode==='current' ? fyS : fyP);
    var fyTxt = mode==='var' ? (Math.abs(fyV)<0.05 ? '<span style="color:#475569">·</span>' : sgn(fyV,1)) : fmt(fyV,1);
    var fyCls = mode==='var' && Math.abs(fyV)>=0.05 ? (fyV>0 ? 'pos-t ' : 'neg-t ') : '';
    h += '<td class="fy ' + fyCls + '">' + fyTxt + (BALANCE_LIKE[k] && mode!=='var' ? '' : '') + '</td></tr>';
  });
  h += '</tbody>';
  $('matrix').innerHTML = h;
  $('mxTitle').textContent = (mode==='var' ? '$ Variance (' + (v.active?'What-If Scenario':'Current Forecast') + ' − Prior Forecast)' : (mode==='current' ? (v.active?'What-If Scenario':'Current Forecast') + ' — ' + esc(M.current_cycle) : 'Prior Forecast — ' + esc(M.prior_cycle))) + ' · ' + e;
  $('mxLegend').innerHTML = mode==='var' ? '<span><i class="sw" style="background:rgba(244,63,94,.45)"></i>Unfavorable</span><span><i class="sw" style="background:rgba(16,185,129,.45)"></i>Favorable</span>' : '<span>FY column: flows = full-year sum · balances = ' + 'Dec ending / Jan beginning</span>';
  bindMatrixTips(v);
}
var tip = $('tip');
function showTip(html, x, y){
  tip.innerHTML = html; tip.style.display = 'block';
  var r = tip.getBoundingClientRect();
  var left = Math.min(window.innerWidth - r.width - 10, x + 14), top = y + 16;
  if (top + r.height > window.innerHeight - 8) top = y - r.height - 12;
  tip.style.left = Math.max(6, left) + 'px'; tip.style.top = Math.max(6, top) + 'px';
}
function bindMatrixTips(v){
  document.querySelectorAll('#matrix td[data-k]').forEach(function(td){
    td.onmousemove = function(ev){
      var k = td.dataset.k, m = +td.dataset.m;
      var notes = JSON.parse(td.dataset.notes || '[]');
      var h = '<div class="tt">' + esc(LINE[k].label) + ' · ' + ML[m] + ' ' + YR + ' · ' + v.e + '</div>';
      h += '<div class="tr"><span>Current' + (v.active?' (What-If)':'') + '</span><span>' + fmt(v.shown[k][m],1) + '</span></div>';
      h += '<div class="tr"><span>Prior</span><span>' + fmt(v.prior[k][m],1) + '</span></div>';
      var dv = r1(v.shown[k][m]-v.prior[k][m]);
      h += '<div class="tr"><span>Variance</span><span style="color:' + (dv>0.05?'#6ee7b7':(dv<-0.05?'#fda4af':'#cbd5e1')) + '">' + sgn(dv,1) + '</span></div>';
      if (v.active && Math.abs(v.shown[k][m]-v.current[k][m])>=0.05) h += '<div class="tr"><span>Unstressed Current</span><span>' + fmt(v.current[k][m],1) + '</span></div>';
      notes.forEach(function(n){ h += '<div class="tn">' + esc(n) + '</div>'; });
      showTip(h, ev.clientX, ev.clientY);
    };
    td.onmouseleave = function(){ tip.style.display = 'none'; };
  });
}

// =====================================================================
// Budget-only mode (single forecast, no prior, no variance), e.g. Budget 2027.
// Selected by the data (see DATA_CONTRACT.md, "Budget-only mode"):
//   - meta.comparison === "none", or
//   - meta.scenario === "budget", or
//   - top-level "prior" is missing / null.
// Otherwise the dashboard runs the existing vs-prior mode unchanged.
// Internally, budget-only mode fills the missing prior book with a copy of the budget book so
// every existing calculation still runs; all prior / variance displays are then replaced or hidden.
// =====================================================================
var BUDGET = (function(){
  var mm = D.meta || {};
  var cmp = String(mm.comparison == null ? '' : mm.comparison).toLowerCase();
  var scen = String(mm.scenario == null ? '' : mm.scenario).toLowerCase();
  return cmp === 'none' || scen === 'budget' || D.prior == null;
})();
var BUDGET_LABEL = BUDGET ? String(M.budget_cycle || M.current_cycle || ('Budget ' + YR)) : '';
var ENTS3 = ['Consolidated', 'Onshore', 'Offshore'];
function cloneJson(x){ return JSON.parse(JSON.stringify(x)); }
if (BUDGET) {
  if (!D.current && D.budget) D.current = D.budget;
  if (D.prior == null && D.current) D.prior = cloneJson(D.current);
  if (!M.current_cycle) M.current_cycle = BUDGET_LABEL;
  if (!M.prior_cycle) M.prior_cycle = BUDGET_LABEL;
  D.scenarios = D.scenarios || {};
  D.scenarios.delay_debt = D.scenarios.delay_debt || { amount: 0 };
  D.tags = D.tags || {};
  D.notes = D.notes || {};
  D.notes.current = D.notes.current || {};
  ENTS3.forEach(function(e){
    D.tags[e] = D.tags[e] || {};
    D.notes.current[e] = D.notes.current[e] || {};
    FLOW.forEach(function(k){
      if (!D.tags[e][k]) D.tags[e][k] = new Array(12).fill('');
      if (!D.notes.current[e][k]) D.notes.current[e][k] = new Array(12).fill('');
    });
  });
  if (D.components) Object.keys(D.components).forEach(function(k){
    var c = D.components[k];
    if (!c || typeof c !== 'object') return;
    if (!c.current && c.budget) c.current = c.budget;
    if (!c.prior && c.current) c.prior = c.current;
  });
  S.bridgeMode = 'levels';
  S.mxMode = 'current';
  document.body.classList.add('budget-only');
}
function budgetName(v){ return v && v.active ? 'What-If' : BUDGET_LABEL; }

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

// ---------------------------------------------------------------- budget-only rendering
function panelOf(id){ var el = $(id); return el ? el.closest('section') : null; }
function budgetKpis(v){
  var idx = periodIdx(), last = idx[idx.length-1], e = v.e;
  var endS = v.shown.ending[last], begS = v.shown.beginning[idx[0]];
  var ncfS = r1(sum(idx.map(function(m){ return v.shown.ncf[m]; })));
  var cfoS = r1(sum(idx.map(function(m){ return v.shown.cfo[m]; })));
  var scenDelta = r1(endS - v.current.ending[last]);
  function minInfo(arr){ var mi=0; for (var i=1;i<12;i++) if (arr[i] < arr[mi]) mi=i; return { m:mi, v:arr[mi], c:r1(arr[mi]-v.floor) }; }
  var ms = minInfo(v.shown.ending);
  var liq = r1(endS + v.headroom);
  var cushSeries = v.shown.ending.map(function(x){ return r1(x - v.floor); });
  var tag = v.active ? '<span class="tag">WHAT-IF</span>' : '';
  var nm = budgetName(v);
  var html = '';
  html += '<div class="card kpi" style="--accent:#22d3ee"><div class="lbl"><span>' + periodName() + ' Ending Cash</span>' + tag + '</div>'
    + '<div class="val">$' + fmt(endS) + '<small>M</small></div>'
    + '<div class="meta"><span class="delta ' + cls(r1(endS - begS)) + '">' + arrow(r1(endS - begS)) + ' ' + sgn(r1(endS - begS)) + 'M</span><span>vs opening cash $' + fmt(begS) + 'M</span></div>'
    + '<div class="foot">' + esc(nm) + ' at end of ' + (idx.length===1 ? ML[last] : periodName()) + (v.active ? ' · vs ' + esc(BUDGET_LABEL) + ' ' + sgn(scenDelta) + 'M' : '') + '</div>'
    + sparkline([{values:v.shown.ending, color:v.active?C.what:C.cur, glow:true, fill:true}], {floor:v.floor}) + '</div>';
  html += '<div class="card kpi" style="--accent:' + (ncfS>=0?'#10b981':'#f43f5e') + '"><div class="lbl"><span>Net Cash Flow</span>' + tag + '</div>'
    + '<div class="val" style="color:' + (ncfS>0.05?'#6ee7b7':(ncfS<-0.05?'#fda4af':'#f1f5f9')) + '">' + sgn(ncfS) + '<small>M</small></div>'
    + '<div class="meta"><span>' + esc(nm) + '</span><span>· Operating cash flow ' + sgn(cfoS) + 'M</span></div>'
    + '<div class="foot">Net cash flow generated within ' + periodName() + '</div>'
    + sparkline([{values:v.shown.ncf, colors:v.shown.ncf.map(function(x){ return x>=0?C.pos:C.neg; })}], {bars:true, zero:true}) + '</div>';
  html += '<div class="card kpi" style="--accent:' + (ms.c>=0?'#34d399':'#f43f5e') + '"><div class="lbl"><span>Minimum Liquidity Cushion</span>' + tag + '</div>'
    + '<div class="val" style="color:' + (ms.c>=0?'#f1f5f9':'#fda4af') + '">' + sgn(ms.c) + '<small>M</small></div>'
    + '<div class="meta"><span class="delta ' + (ms.c>=0?'pos':'neg') + '">' + (ms.c>=0?'ABOVE FLOOR':'BELOW FLOOR') + '</span><span>low ' + ML[ms.m] + ' · $' + fmt(ms.v) + 'M vs floor $' + fmt(v.floor) + 'M</span></div>'
    + '<div class="foot">Lowest ending cash over ' + esc(ML[0]) + '–' + esc(ML[11]) + ' ' + esc(YR) + ' minus the $' + fmt(v.floor) + 'M floor</div>'
    + sparkline([{values:cushSeries, color:ms.c>=0?'#34d399':'#fb7185', fill:true, glow:true}], {zero:true}) + '</div>';
  // Income taxes in the selected period, with the domestic / offshore split
  var taxS = sumIdx(v.shown.taxes, idx);
  var onTax = sumIdx(scenarioActive() && e !== 'Offshore' ? scenarioLines('Onshore').taxes : D.current.Onshore.taxes, idx);
  var offTax = sumIdx(D.current.Offshore.taxes, idx);
  if (e === 'Onshore') { onTax = taxS; offTax = 0; } else if (e === 'Offshore') { onTax = 0; offTax = taxS; }
  var tden = Math.abs(onTax) + Math.abs(offTax) || 1;
  html += '<div class="card kpi" style="--accent:#f59e0b"><div class="lbl"><span>Income Taxes · ' + periodName() + '</span>' + tag + '</div>'
    + '<div class="val">' + fmt(taxS) + '<small>M</small></div>'
    + '<div class="meta"><span>' + (e === 'Consolidated' ? 'Domestic ' + fmt(onTax) + 'M · Offshore ' + fmt(offTax) + 'M' : esc(e) + ' · full year ' + fmt(sum(v.shown.taxes),1) + 'M') + '</span></div>'
    + (e === 'Consolidated' ? '<div class="splitbar"><i style="width:' + (Math.abs(onTax)/tden*100).toFixed(1) + '%;background:#22d3ee"></i><i style="width:' + (Math.abs(offTax)/tden*100).toFixed(1) + '%;background:#818cf8"></i></div>' : '')
    + '<div class="foot">Click the Income Taxes bar in the waterfall for the tax calendar</div>'
    + sparkline([{values:v.shown.taxes, colors:v.shown.taxes.map(function(x){ return x>=0?C.pos:C.neg; })}], {bars:true, zero:true}) + '</div>';
  html += '<div class="card kpi" style="--accent:#818cf8"><div class="lbl"><span>Total Available Liquidity</span>' + tag + '</div>'
    + '<div class="val">$' + fmt(liq) + '<small>M</small></div>'
    + '<div class="meta"><span>Ending cash $' + fmt(endS) + 'M</span><span>+ headroom $' + fmt(v.headroom) + 'M</span></div>'
    + '<div class="foot">Ending cash + $' + fmt(v.headroom) + 'M committed revolver / CP headroom</div>'
    + sparkline([{values:v.shown.ending.map(function(x){return x+v.headroom;}), color:'#818cf8', fill:true, glow:true}], {floor:v.floor}) + '</div>';
  $('kpiGrid').innerHTML = html;
}

function budgetTraj(v){
  var e = v.e, scen = scenarioEnding(e), cur = v.current.ending;
  var all = cur.concat([v.floor]).concat(v.active ? scen : []);
  var mn = Math.min.apply(null, all), mx = Math.max.apply(null, all);
  var nm = BUDGET_LABEL;
  var series = [
    { name:nm, type:'line', data:cur, smooth:.3, symbol:'circle', symbolSize:7, lineStyle:{ color:C.cur, width:3, shadowBlur:14, shadowColor:'rgba(34,211,238,.65)' }, itemStyle:{ color:'#06121a', borderColor:C.cur, borderWidth:2.2 },
      areaStyle:{ color:grad('rgba(34,211,238,.10)','rgba(34,211,238,0)') }, z:4,
      markLine:{ silent:true, symbol:'none', data:[{ yAxis:v.floor, lineStyle:{ color:C.floor, type:'dashed', width:1.6 }, label:{ formatter:'Min Liquidity Floor  $' + fmt(v.floor) + 'M', position:'insideStartTop', color:'#fecdd3', backgroundColor:'rgba(244,63,94,.16)', borderColor:'rgba(251,113,133,.45)', borderWidth:1, borderRadius:6, padding:[3,8], fontSize:11, fontWeight:600 } }] },
      markArea:{ silent:true, data: periodBands() } }
  ];
  if (v.active) series.push({ name:'What-If Scenario', type:'line', data:scen, smooth:.3, symbol:'diamond', symbolSize:8, lineStyle:{ color:C.what, width:2.8, type:'dashed', shadowBlur:16, shadowColor:'rgba(192,132,252,.75)' }, itemStyle:{ color:'#160b22', borderColor:C.what, borderWidth:2.2 }, z:5 });
  setChartOption('cTraj', {
    animationDuration:500,
    grid:{ left:62, right:22, top:44, bottom:34 },
    legend:{ data:[nm].concat(v.active?['What-If Scenario']:[]), top:6, right:8, textStyle:{ color:'#cbd5e1', fontSize:11.5 }, itemWidth:20, itemHeight:8, icon:'roundRect' },
    tooltip: Object.assign({}, TIP, { trigger:'axis', axisPointer:{ type:'line', lineStyle:{ color:'rgba(148,163,184,.35)' } }, formatter:function(ps){
      var m = ps[0].dataIndex;
      var rows = [[nm, cur[m], C.cur]];
      if (v.active) rows.push(['What-If Scenario', scen[m], C.what]);
      var h = '<div style="font-weight:700;margin-bottom:6px">' + ML[m] + ' ' + YR + ' · ' + e + ' Ending Cash</div><table style="border-collapse:collapse;font-family:SF Mono,Consolas,monospace;font-variant-numeric:tabular-nums">';
      rows.forEach(function(r){ h += '<tr><td style="padding:1px 14px 1px 0"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:' + r[2] + ';margin-right:6px"></span>' + esc(r[0]) + '</td><td style="text-align:right">$' + fmt(r[1],1) + 'M</td></tr>'; });
      if (v.active) h += '<tr><td style="color:#d8b4fe">Δ What-If vs ' + esc(nm) + '</td><td style="text-align:right;color:#d8b4fe">' + sgn(scen[m]-cur[m],1) + 'M</td></tr>';
      var ref = v.active ? scen[m] : cur[m];
      h += '<tr><td style="color:#94a3b8">Net cash flow in month</td><td style="text-align:right">' + sgn(v.shown.ncf[m],1) + 'M</td></tr>';
      h += '<tr><td style="color:#94a3b8">Cushion over floor</td><td style="text-align:right;color:' + (ref-v.floor>=0?'#6ee7b7':'#fda4af') + '">' + sgn(ref-v.floor,1) + 'M</td></tr></table>';
      return h;
    }}),
    xAxis:{ type:'category', data:ML, boundaryGap:false, axisLine:{lineStyle:{color:'rgba(148,163,184,.25)'}}, axisTick:{show:false}, axisLabel:AXIS_LBL },
    yAxis:{ type:'value', min: Math.floor((mn - (mx-mn)*0.18) / 100) * 100, max: Math.ceil((mx + (mx-mn)*0.12) / 100) * 100, axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return fmt(x); } }), splitLine:{lineStyle:{color:C.grid}}, name:'$M', nameTextStyle:{color:'#64748b', fontSize:10} },
    series: series
  }, true);
  var ts = $('trajSub'); if (ts) ts.textContent = e + ' · ' + budgetName(v) + ' ending cash by month · dashed red = minimum liquidity floor';
}

// Replaces the Timing Shift vs. Permanent Variance panel (a vs-prior view) with monthly net cash flow by section.
function budgetMonthlyFlows(v){
  var e = v.e, sh = v.shown;
  function bars(arr, c1, c2){ return arr.map(function(x){ return { value:x, itemStyle:{ color: x>=0 ? grad(c1, c2) : grad(c2, c1), borderRadius: x>=0 ? [4,4,0,0] : [0,0,4,4] } }; }); }
  var names = ['Operating Cash Flow', 'Investing Cash Flow', 'Financing Cash Flow', 'Cumulative Net Cash Flow'];
  setChartOption('cTiming', {
    animationDuration:500,
    grid:{ left:58, right:22, top:44, bottom:30 },
    legend:{ data:names, top:6, right:4, textStyle:{ color:'#cbd5e1', fontSize:11 }, itemWidth:14, itemHeight:8 },
    tooltip: Object.assign({}, TIP, { trigger:'axis', axisPointer:{ type:'shadow', shadowStyle:{ color:'rgba(148,163,184,.06)' } }, formatter:function(ps){
      var m = ps[0].dataIndex;
      var h = '<div style="font-weight:700;margin-bottom:6px">' + ML[m] + ' ' + YR + ' · ' + e + ' · ' + esc(budgetName(v)) + '</div><table style="border-collapse:collapse;font-family:SF Mono,Consolas,monospace;font-variant-numeric:tabular-nums">';
      h += '<tr><td style="padding-right:14px;color:#6ee7b7">Operating cash flow</td><td style="text-align:right">' + sgn(sh.cfo[m],1) + 'M</td></tr>';
      h += '<tr><td style="color:#a5b4fc">Investing cash flow</td><td style="text-align:right">' + sgn(sh.cfi[m],1) + 'M</td></tr>';
      h += '<tr><td style="color:#fcd34d">Financing cash flow</td><td style="text-align:right">' + sgn(sh.cff[m],1) + 'M</td></tr>';
      h += '<tr><td style="padding-top:4px;font-weight:700">Net cash flow</td><td style="text-align:right;padding-top:4px;font-weight:700">' + sgn(sh.ncf[m],1) + 'M</td></tr>';
      var cumv = r1(sh.ending[m] - sh.beginning[0]);
      h += '<tr><td style="color:#a5f3fc">Cumulative net cash flow since ' + ML[0] + '</td><td style="text-align:right;color:#a5f3fc">' + sgn(cumv,1) + 'M</td></tr></table>';
      return h;
    }}),
    xAxis:{ type:'category', data:ML, axisLine:{lineStyle:{color:'rgba(148,163,184,.25)'}}, axisTick:{show:false}, axisLabel:AXIS_LBL },
    yAxis:{ type:'value', axisLabel:Object.assign({}, AXIS_LBL, { formatter:function(x){ return sgn(x); } }), splitLine:{lineStyle:{color:C.grid}}, name:'$M', nameTextStyle:{color:'#64748b', fontSize:10} },
    series:[
      { name:'Operating Cash Flow', type:'bar', stack:'f', data:bars(sh.cfo, '#34d399', 'rgba(16,185,129,.30)'), barMaxWidth:30 },
      { name:'Investing Cash Flow', type:'bar', stack:'f', data:bars(sh.cfi, '#818cf8', 'rgba(99,102,241,.30)'), barMaxWidth:30 },
      { name:'Financing Cash Flow', type:'bar', stack:'f', data:bars(sh.cff, '#fbbf24', 'rgba(245,158,11,.30)'), barMaxWidth:30 },
      { name:'Cumulative Net Cash Flow', type:'line', data:ML.map(function(_, m){ return r1(sh.ending[m] - sh.beginning[0]); }), smooth:.25, symbol:'circle', symbolSize:7, lineStyle:{ color:'#a5f3fc', width:2.4, shadowBlur:10, shadowColor:'rgba(165,243,252,.6)' }, itemStyle:{ color:'#06121a', borderColor:'#a5f3fc', borderWidth:2 }, z:5,
        markLine:{ silent:true, symbol:'none', data:[{ yAxis:0, lineStyle:{ color:'rgba(148,163,184,.4)', width:1 }, label:{show:false} }] },
        markArea:{ silent:true, data: periodBands() } }
    ]
  }, true);
  var idx = periodIdx();
  var fy = function(k){ return r1(sum(sh[k])); };
  var sel = function(k){ return sumIdx(sh[k], idx); };
  var lo = 0; for (var m=1;m<12;m++) if (sh.ncf[m] < sh.ncf[lo]) lo = m;
  var hi = 0; for (m=1;m<12;m++) if (sh.ncf[m] > sh.ncf[hi]) hi = m;
  $('timingInsights').innerHTML =
    '<div class="ins"><div class="il">Net cash flow · ' + esc(periodName()) + '</div><div class="iv" style="color:' + (sel('ncf')>=0?'#6ee7b7':'#fda4af') + '">' + sgn(sel('ncf')) + 'M</div><div class="id">FY ' + YR + ' ' + sgn(fy('ncf')) + 'M</div></div>' +
    '<div class="ins"><div class="il">Operating · FY ' + YR + '</div><div class="iv">' + sgn(fy('cfo')) + 'M</div><div class="id">Collections, payroll, vendor, taxes</div></div>' +
    '<div class="ins"><div class="il">Investing · FY ' + YR + '</div><div class="iv">' + sgn(fy('cfi')) + 'M</div><div class="id">CapEx and M&A / licensing</div></div>' +
    '<div class="ins"><div class="il">Largest monthly outflow</div><div class="iv" style="color:#fda4af">' + ML[lo] + ' ' + sgn(sh.ncf[lo]) + 'M</div><div class="id">Best month ' + ML[hi] + ' ' + sgn(sh.ncf[hi]) + 'M</div></div>';
}

var _liqOrig = renderLiq;
function budgetLiq(v){
  _liqOrig(v);
  var o = RAW_OPTS.cLiq;
  if (o) {
    o.series = o.series.filter(function(s){ return s.name !== 'Prior Total Liquidity'; });
    if (o.legend && o.legend.data) o.legend.data = o.legend.data.filter(function(n){ return n !== 'Prior Total Liquidity'; });
    var tf = o.tooltip && o.tooltip.formatter;
    if (tf) o.tooltip.formatter = function(ps){ return String(tf(ps)).replace(/<tr><td style="color:#94a3b8">Prior total liquidity<\/td>.*?<\/tr>/, ''); };
    setChartOption('cLiq', o, true);
  }
  var ins = $('liqInsights');
  if (ins) ins.innerHTML = ins.innerHTML.replace(/Δ vs Prior [^<]*/, 'Ending cash $' + fmt(v.shown.ending[11]) + 'M + headroom').replace(/Current Forecast/g, esc(BUDGET_LABEL));
}

function budgetMatrixTips(v){
  document.querySelectorAll('#matrix td[data-k]').forEach(function(td){
    td.onmousemove = function(ev){
      var k = td.dataset.k, m = +td.dataset.m;
      var h = '<div class="tt">' + esc(LINE[k].label) + ' · ' + ML[m] + ' ' + YR + ' · ' + v.e + '</div>';
      h += '<div class="tr"><span>' + esc(budgetName(v)) + '</span><span>' + fmt(v.shown[k][m],1) + '</span></div>';
      if (v.active && Math.abs(v.shown[k][m]-v.current[k][m])>=0.05) h += '<div class="tr"><span>' + esc(BUDGET_LABEL) + ' before what-if</span><span>' + fmt(v.current[k][m],1) + '</span></div>';
      showTip(h, ev.clientX, ev.clientY);
    };
    td.onmouseleave = function(){ tip.style.display = 'none'; };
  });
}

if (BUDGET) {
  var _kpis = kpis; kpis = function(v){ budgetKpis(v); };
  var _traj = renderTraj; renderTraj = function(v){ budgetTraj(v); };
  var _timing = renderTiming; renderTiming = function(v){ budgetMonthlyFlows(v); };
  var _liq = renderLiq; renderLiq = function(v){ budgetLiq(v); };
  var _matrix = renderMatrix; renderMatrix = function(v){ S.mxMode = 'current'; _matrix(v); $('mxTitle').textContent = 'Cash Flow Statement by Month — ' + budgetName(v) + ' · ' + v.e; budgetMatrixTips(v); };
  var _bridge = renderBridge; renderBridge = function(v){ S.bridgeMode = 'levels'; _bridge(v); };

  // static labels and controls
  (function(){
    var q = function(sel){ return document.querySelector(sel); };
    var h1 = q('h1');
    if (h1 && h1.childNodes[0]) h1.childNodes[0].nodeValue = (M.title && !/vs\.? Prior/i.test(M.title) ? M.title : BUDGET_LABEL + ' Cash Flow Forecast') + ' ';
    if ($('bCur')) { $('bCur').textContent = BUDGET_LABEL; }
    if ($('bPri')) $('bPri').style.display = 'none';
    var sb = q('.sub'); if (sb) sb.innerHTML = esc(BUDGET_LABEL) + ' · rolling 12-month cash forecast (' + esc(ML[0]) + '\u2013' + esc(ML[11]) + ' ' + esc(YR) + ') · USD millions · cash flow waterfall with drill-down, liquidity trajectory &amp; monthly cash flows · single budget, no prior comparison';
    document.title = (M.desk ? M.desk.split(' \u2014 ')[0] + ' \u2014 ' : '') + BUDGET_LABEL + ' Cash Flow Forecast';
    var bm = $('bridgeMode'); if (bm) bm.style.display = 'none';
    var mx = $('mxMode'); if (mx) mx.style.display = 'none';
    var tp = panelOf('cTiming');
    if (tp) {
      var pt = tp.querySelector('.ptitle'); if (pt) { var dot = pt.querySelector('.dot'); pt.innerHTML = ''; if (dot) pt.appendChild(dot); pt.appendChild(document.createTextNode('Monthly Net Cash Flow — ' + BUDGET_LABEL)); }
      var ps = tp.querySelector('.psub'); if (ps) ps.textContent = 'Monthly cash flow by section (operating, investing, financing; stacked) · cumulative net cash flow since ' + ML[0] + ' (line)';
    }
  })();

  var _footerBudget = function(v){
    $('footerInfo').innerHTML = '<span>Corporate Treasury — ' + v.e + ' · ' + esc(BUDGET_LABEL) + ' · USD millions' + (M.synthetic ? ' · synthetic prototype data' : '') + '</span><span>Roll-forward reconciled: Beginning + Net Cash Flow = Ending · Intercompany nets to $0 on Consolidated</span>';
  };
  var _render0 = render;
  render = function(){
    S.bridgeMode = 'levels'; S.mxMode = 'current';
    _render0();
    var v = view();
    _footerBudget(v);
    var chip = $('scenChip'); if (chip && !scenarioActive() && !(S.entity === 'Offshore' && (S.delay || S.pause))) chip.textContent = 'Scenario off · showing ' + BUDGET_LABEL;
    else if (chip) chip.textContent = chip.textContent.replace('showing Current Forecast', 'showing ' + BUDGET_LABEL);
  };
}
window.__budgetMode = BUDGET;

// ---------------------------------------------------------------- main render
function render(){
  var v = view();
  syncControls();
  kpis(v);
  renderBridge(v);
  renderTraj(v);
  renderTiming(v);
  renderLiq(v);
  renderMatrix(v);
  $('footerInfo').innerHTML = '<span>Corporate Treasury — ' + v.e + ' · Current: ' + M.current_cycle + ' vs Prior: ' + M.prior_cycle + ' · USD millions' + (M.synthetic ? ' · synthetic prototype data' : '') + '</span><span>Roll-forward reconciled: Beginning + Net Cash Flow = Ending · Prior Ending + Σ driver variances = Current Ending · Intercompany nets to $0 on Consolidated</span>';
  $('printNote').textContent = 'PDF snapshot · ' + v.e + ' · ' + periodName() + (v.active ? ' · What-If Scenario active' : '') + ' · printed ' + new Date().toLocaleString();
  window.__forecastState = JSON.parse(JSON.stringify(S));
  applyTheme();
  window.__forecastReady = true;
}
window.addEventListener('resize', function(){ Object.keys(charts).forEach(function(k){ charts[k].resize(); }); renderBridge(view()); if (DRILL) renderDrill(view()); });
// Printing / Save as PDF always renders the light theme (charts included), then restores the screen theme.
window.addEventListener('beforeprint', function(){
  if (!lightNow()) { PRINT_LIGHT = true; }
  NO_ANIM = true;
  applyTheme();
  Object.keys(charts).forEach(function(k){ charts[k].resize(); });
  renderBridge(view());
  if (DRILL) renderDrill(view());
  NO_ANIM = false;
});
window.addEventListener('afterprint', function(){
  if (PRINT_LIGHT) { PRINT_LIGHT = false; }
  applyTheme();
  Object.keys(charts).forEach(function(k){ charts[k].resize(); });
  renderBridge(view());
  if (DRILL) renderDrill(view());
});
if (window.matchMedia) {
  var mqPrint = window.matchMedia('print');
  var mqHandler = function(ev){ if (ev.matches) { if (!lightNow()) { PRINT_LIGHT = true; NO_ANIM = true; applyTheme(); NO_ANIM = false; } } else if (PRINT_LIGHT) { PRINT_LIGHT = false; applyTheme(); } };
  if (mqPrint.addEventListener) mqPrint.addEventListener('change', mqHandler); else if (mqPrint.addListener) mqPrint.addListener(mqHandler);
}
buildControls();
(function(){
  var q = function(sel){ return document.querySelector(sel); };
  var eb = q('.eyebrow'); if (eb && M.desk) eb.textContent = M.desk + ' · Short-Term Cash Forecast';
  var h1 = q('h1'); if (h1 && M.title) h1.childNodes[0].nodeValue = M.title + ' ';
  var sb = q('.sub'); if (sb) sb.innerHTML = 'Rolling 12-month cash forecast (' + esc(ML[0]) + '\u2013' + esc(ML[11]) + ' ' + esc(YR) + ') · USD millions · variance bridge, liquidity trajectory, timing vs. permanent split &amp; driver commentary';
  if (BUDGET && sb) sb.innerHTML = esc(BUDGET_LABEL) + ' · rolling 12-month cash forecast (' + esc(ML[0]) + '\u2013' + esc(ML[11]) + ' ' + esc(YR) + ') · USD millions · cash flow waterfall with drill-down, liquidity trajectory &amp; monthly cash flows · single budget, no prior comparison';
  var syn = q('.badge.syn'); if (syn) { if (M.synthetic === false) syn.style.display = 'none'; else if (M.badge) syn.textContent = M.badge; }
  if (D.scenarios) {
    var setTxt = function(id, txt){ var el=$(id); if (!el || !txt) return; for (var i=0;i<el.childNodes.length;i++){ var n=el.childNodes[i]; if (n.nodeType===3 && n.nodeValue.trim()) { n.nodeValue = txt; return; } } };
    setTxt('tgDelay', (D.scenarios.delay_debt||{}).label);
    setTxt('tgPause', (D.scenarios.pause_buybacks||{}).label);
    setTxt('slWrap', (D.scenarios.receipts_stress||{}).label);
  }
})();
if ($('bCur') && M.current_cycle) $('bCur').textContent = BUDGET ? BUDGET_LABEL : 'Current: ' + M.current_cycle;
if ($('bPri') && M.prior_cycle) $('bPri').textContent = 'Prior: ' + M.prior_cycle;
if (M.title) document.title = (M.desk ? M.desk.split(' \u2014 ')[0] + ' \u2014 ' : '') + M.title;
render();
} catch (e) { fail(e); }
})();
