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
