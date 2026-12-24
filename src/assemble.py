#!/usr/bin/env python3
"""Rebuild src/dash_app.js = published dashboard logic (repo copy) + drill-down patches + src/drill.js."""
from pathlib import Path
HERE = Path(__file__).resolve().parent
s = (HERE / "dash_app_base.js").read_text()
def rep(old, new):
    global s
    assert old in s, old[:90]
    s = s.replace(old, new, 1)
rep("function chart(id){ if (!charts[id]) charts[id] = echarts.init($(id), null, {renderer:'svg'}); return charts[id]; }",
    "function chart(id){ var el = $(id); if (charts[id] && charts[id].getDom() !== el) { try { charts[id].dispose(); } catch (e) {} delete charts[id]; } if (!charts[id]) charts[id] = echarts.init(el, null, {renderer:'svg'}); return charts[id]; }")
rep("  Object.keys(RAW_OPTS).forEach(function(id){ chart(id).setOption(themed(RAW_OPTS[id]), true); });",
    "  Object.keys(RAW_OPTS).forEach(function(id){ if (!$(id)) { if (charts[id]) { try { charts[id].dispose(); } catch (e) {} delete charts[id]; } delete RAW_OPTS[id]; return; } chart(id).setOption(themed(RAW_OPTS[id]), true); });")
rep("if (Math.abs(val) >= 0.05) steps.push({ name:SHORT[k], value:val,", "if (Math.abs(val) >= 0.05) steps.push({ name:SHORT[k], key:k, value:val,")
rep("function renderBridge(v){\n  var b = bridgeSteps(v), e = v.e, last = b.last;",
    "function renderBridge(v){\n  if (S.bridgeMode === 'levels') { renderLevels(v); bindBridgeClicks(); renderDrill(v); return; }\n  var b = bridgeSteps(v), e = v.e, last = b.last;")
rep("  var stepsMeta = [null].concat(b.steps, [null]);\n  var narrow",
    "  var stepsMeta = [null].concat(b.steps, [null]);\n  BRIDGE_BARS = stepsMeta.map(function(s){ return s && s.kind !== 'carry' ? { key:s.key || keyOfName(s.name), basis:'var', value:s.value } : null; });\n  var narrow")
a = s.index("    tooltip: Object.assign({}, TIP, { trigger:'item', formatter:function(p){\n      var i = p.dataIndex, s = stepsMeta[i];")
b = s.index("    xAxis:{ type:'category', data:cats", a)
s = s[:a] + "    tooltip: Object.assign({}, TIP, { trigger:'item', formatter:function(p){ return bridgeTip(v, p.dataIndex, stepsMeta, cats, startVal, endVal); }}),\n" + s[b:]
rep("  $('bridgeTitle').textContent = 'Variance Waterfall — Prior → ' + (v.active?'What-If':'Current') + ' Ending Cash';\n",
    "  $('bridgeTitle').textContent = 'Variance Waterfall — Prior → ' + (v.active?'What-If':'Current') + ' Ending Cash';\n  bindBridgeClicks();\n  renderDrill(v);\n")
rep("// ---------------------------------------------------------------- main render", (HERE / "budget_detect.js").read_text() + "\n" + (HERE / "drill.js").read_text() + "\n" + (HERE / "budget_views.js").read_text() + "\n// ---------------------------------------------------------------- main render")
s = s.replace("  renderBridge(view());\n", "  renderBridge(view());\n  if (DRILL) renderDrill(view());\n")
s = s.replace("charts[k].resize(); }); renderBridge(view()); });", "charts[k].resize(); }); renderBridge(view()); if (DRILL) renderDrill(view()); });")
# keep applyTheme from re-enabling chart animation during printing (drill bars vanished in PDF otherwise)
_old = """  NO_ANIM = true;
  Object.keys(RAW_OPTS).forEach(function(id){ if (!$(id)) { if (charts[id]) { try { charts[id].dispose(); } catch (e) {} delete charts[id]; } delete RAW_OPTS[id]; return; } chart(id).setOption(themed(RAW_OPTS[id]), true); });
  NO_ANIM = false;"""
_new = _old.replace("  NO_ANIM = true;", "  var prevNoAnim = NO_ANIM;\n  NO_ANIM = true;").replace("  NO_ANIM = false;", "  NO_ANIM = prevNoAnim;")
assert s.count(_old) == 1
s = s.replace(_old, _new)
_b = "if ($('bCur') && M.current_cycle) $('bCur').textContent = 'Current: ' + M.current_cycle;"
assert s.count(_b) == 1
s = s.replace(_b, "if ($('bCur') && M.current_cycle) $('bCur').textContent = BUDGET ? BUDGET_LABEL : 'Current: ' + M.current_cycle;")
_sb = "variance bridge, liquidity trajectory, timing vs. permanent split &amp; driver commentary';"
assert s.count(_sb) == 1
s = s.replace(_sb, "variance bridge, liquidity trajectory, timing vs. permanent split &amp; driver commentary';\n  if (BUDGET && sb) sb.innerHTML = esc(BUDGET_LABEL) + ' · rolling 12-month cash forecast (' + esc(ML[0]) + '\\u2013' + esc(ML[11]) + ' ' + esc(YR) + ') · USD millions · cash flow waterfall with drill-down, liquidity trajectory &amp; monthly cash flows · single budget, no prior comparison';")
(HERE / "dash_app.js").write_text(s)
print("assembled dash_app.js")
