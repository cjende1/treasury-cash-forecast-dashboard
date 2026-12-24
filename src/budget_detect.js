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
