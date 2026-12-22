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
    if (Math.abs(val) >= 0.05) steps.push({ name:SHORT[k], value:val, kind: LINE[k].section.toLowerCase(), notes:notes, timing: Math.abs(timing) >= 0.05 });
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
  NO_ANIM = true;
  Object.keys(RAW_OPTS).forEach(function(id){ chart(id).setOption(themed(RAW_OPTS[id]), true); });
  NO_ANIM = false;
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

function chart(id){ if (!charts[id]) charts[id] = echarts.init($(id), null, {renderer:'svg'}); return charts[id]; }

function renderBridge(v){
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
  var narrow = $('cBridge').clientWidth < 560;
  var span = Math.max(1, maxY - minY);
  var yMin = Math.floor((minY - span*0.35) / 50) * 50, yMax = Math.ceil((maxY + span*0.25) / 50) * 50;
  var endColor = v.active ? C.what : C.cur;
  var opt = {
    animationDuration: 500,
    grid:{ left: narrow ? 50 : 62, right: narrow ? 10 : 18, top:34, bottom: narrow ? 78 : 64 },
    tooltip: Object.assign({}, TIP, { trigger:'item', formatter:function(p){
      var i = p.dataIndex, s = stepsMeta[i];
      if (!s) { var val = i===0 ? startVal : endVal; return '<div class="tt">' + esc(cats[i]) + ' · ' + periodName() + '</div><div style="font-family:monospace">$' + fmt(val,1) + 'M</div>' + (i>0 ? '<div style="color:#94a3b8;margin-top:4px">Δ vs Prior ' + sgn(endVal-startVal,1) + 'M</div>' : ''); }
      var h = '<div style="font-weight:700;margin-bottom:4px">' + esc(s.name) + ' <span style="color:' + (s.value>=0?'#6ee7b7':'#fda4af') + ';font-family:monospace">' + sgn(s.value,1) + 'M</span></div>';
      if (s.note) h += '<div style="color:#fde68a;line-height:1.4">' + esc(s.note) + '</div>';
      (s.notes||[]).forEach(function(n){ h += '<div style="color:#cbd5e1;line-height:1.4;margin-top:3px">' + esc(n) + '</div>'; });
      if (s.timing) h += '<div style="color:#fbbf24;margin-top:4px">◷ Includes timing-shift items</div>';
      return h;
    }}),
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
window.addEventListener('resize', function(){ Object.keys(charts).forEach(function(k){ charts[k].resize(); }); renderBridge(view()); });
// Printing / Save as PDF always renders the light theme (charts included), then restores the screen theme.
window.addEventListener('beforeprint', function(){
  if (!lightNow()) { PRINT_LIGHT = true; }
  NO_ANIM = true;
  applyTheme();
  Object.keys(charts).forEach(function(k){ charts[k].resize(); });
  renderBridge(view());
  NO_ANIM = false;
});
window.addEventListener('afterprint', function(){
  if (PRINT_LIGHT) { PRINT_LIGHT = false; }
  applyTheme();
  Object.keys(charts).forEach(function(k){ charts[k].resize(); });
  renderBridge(view());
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
  var syn = q('.badge.syn'); if (syn) { if (M.synthetic === false) syn.style.display = 'none'; else if (M.badge) syn.textContent = M.badge; }
  if (D.scenarios) {
    var setTxt = function(id, txt){ var el=$(id); if (!el || !txt) return; for (var i=0;i<el.childNodes.length;i++){ var n=el.childNodes[i]; if (n.nodeType===3 && n.nodeValue.trim()) { n.nodeValue = txt; return; } } };
    setTxt('tgDelay', (D.scenarios.delay_debt||{}).label);
    setTxt('tgPause', (D.scenarios.pause_buybacks||{}).label);
    setTxt('slWrap', (D.scenarios.receipts_stress||{}).label);
  }
})();
if ($('bCur') && M.current_cycle) $('bCur').textContent = 'Current: ' + M.current_cycle;
if ($('bPri') && M.prior_cycle) $('bPri').textContent = 'Prior: ' + M.prior_cycle;
if (M.title) document.title = (M.desk ? M.desk.split(' \u2014 ')[0] + ' \u2014 ' : '') + M.title;
render();
} catch (e) { fail(e); }
})();
