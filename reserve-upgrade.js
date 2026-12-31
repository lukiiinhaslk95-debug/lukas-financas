 (function () {
    const RESERVE_KEY = 'lukas_emergency_reserve_v1';
    let reserveChartInstance = null;
    let reserveFilter = 'all';
    let activeTopView = 'dashboard';

    function getReserveList() {
        try {
            const parsed = JSON.parse(localStorage.getItem(RESERVE_KEY) || 'null');
            return Array.isArray(parsed) ? parsed : new Array();
        } catch (e) {
            return new Array();
        }
    }

    function saveReserveList(list) {
        localStorage.setItem(RESERVE_KEY, JSON.stringify(list));
    }

    function fmtBRL(val) {
        return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    function fmtDate(iso) {
        if (!iso) return '';
        const p = String(iso).split('-');
        return p.length === 3 ? (p.at(2) + '/' + p.at(1) + '/' + p.at(0)) : iso;
    }

    function todayISO() {
        const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function el(tag, css, text) {
        const node = document.createElement(tag);
        if (css) node.style.cssText = css;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    function upgradeCategories() {
        if (typeof CATEGORIES === 'undefined' || !Array.isArray(CATEGORIES.expense)) return;
        const maint = CATEGORIES.expense.find(function (c) { return c.id === 'Manutenção'; });
        if (maint) maint.label = 'Manutenção Preventiva';

        if (!CATEGORIES.expense.some(function (c) { return c.id === 'Manutenção Preventiva (Reserva)'; })) {
            CATEGORIES.expense.splice(2, 0, {
                id: 'Manutenção Preventiva (Reserva)',
                label: 'Manutenção Preventiva (Reserva)',
                icon: 'wrench',
                color: 'text-sky-400',
                bg: 'bg-sky-500/15',
                bar: 'bg-sky-400'
            });
        }

        if (!CATEGORIES.expense.some(function (c) { return c.id === 'Manutenção Corretiva (Reserva)'; })) {
            CATEGORIES.expense.splice(3, 0, {
                id: 'Manutenção Corretiva (Reserva)',
                label: 'Manutenção Corretiva (Reserva)',
                icon: 'shield-alert',
                color: 'text-amber-400',
                bg: 'bg-amber-500/15',
                bar: 'bg-amber-400'
            });
        }
    }

    function injectReserveInputInModal() {
        const form = document.getElementById('entryForm');
        const amountWrapper = document.getElementById('amountFieldWrapper');
        if (!form || !amountWrapper || document.getElementById('lkReserveIncomeBox')) return;

        const box = el('div', 'border-radius:16px;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.28);padding:12px;');
        box.id = 'lkReserveIncomeBox';

        const topRow = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;flex-wrap:wrap;');
        const lbl = el('label', 'font-size:12px;font-weight:700;color:#fbbf24;', 'Guardar na Reserva de Emergência');
        lbl.setAttribute('for', 'entryReserveAmount');

        const pctGroup = el('div', 'display:flex;gap:4px;');
        const presets = Array.of(
            { label: '+5%', pct: 0.05 },
            { label: '+10%', pct: 0.10 },
            { label: '+15%', pct: 0.15 }
        );
        presets.forEach(function (item) {
            const b = el('button', 'padding:4px 8px;border-radius:8px;background:#1e293b;border:none;color:#fbbf24;font-size:10px;font-weight:800;cursor:pointer;', item.label);
            b.type = 'button';
            b.onclick = function () {
                const total = parseFloat(document.getElementById('entryAmount').value) || 0;
                if (total > 0) document.getElementById('entryReserveAmount').value = (total * item.pct).toFixed(2);
            };
            pctGroup.appendChild(b);
        });

        topRow.appendChild(lbl);
        topRow.appendChild(pctGroup);

        const inputWrap = el('div', 'position:relative;');
        const prefix = el('span', 'position:absolute;left:14px;top:50%;transform:translateY(-50%);font-size:13px;font-weight:700;color:#fbbf24;', 'R$');
        const inp = el('input', 'width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:12px;padding:10px 14px 10px 40px;font-size:16px;font-weight:800;color:#ffffff;outline:none;');
        inp.type = 'number';
        inp.id = 'entryReserveAmount';
        inp.step = '0.01';
        inp.min = '0';
        inp.placeholder = '0,00';
        inp.inputMode = 'decimal';

        inputWrap.appendChild(prefix);
        inputWrap.appendChild(inp);

        const hint = el('p', 'font-size:10px;color:#94a3b8;margin-top:6px;', 'Opcional: separa esse valor em cima do lucro do dia para manutenções.');

        box.appendChild(topRow);
        box.appendChild(inputWrap);
        box.appendChild(hint);

        amountWrapper.parentElement.insertBefore(box, amountWrapper.nextSibling);

        const reserveHint = el('div', 'display:none;border-radius:16px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);padding:11px 12px;font-size:12px;color:#fde68a;margin-top:8px;', 'Este gasto será descontado apenas do saldo da Reserva de Emergência, sem alterar o caixa diário.');
        reserveHint.id = 'lkReserveExpenseHint';
        const catGrid = document.getElementById('categoryGrid');
        if (catGrid && catGrid.parentElement) catGrid.parentElement.appendChild(reserveHint);
    }

    function updateReserveModalVisibility() {
        const incomeBox = document.getElementById('lkReserveIncomeBox');
        const resHint = document.getElementById('lkReserveExpenseHint');
        const maintWrapper = document.getElementById('maintenanceSubWrapper');
        const isEditing = typeof editingId !== 'undefined' && Boolean(editingId);
        const typeNow = typeof formType !== 'undefined' ? formType : '';
        const catNow = typeof selectedCategory !== 'undefined' ? selectedCategory : '';

        if (incomeBox) {
            incomeBox.style.display = (typeNow === 'income' && !isEditing) ? 'block' : 'none';
        }
        const isReserveExpense = typeNow === 'expense' && (catNow === 'Manutenção Corretiva (Reserva)' || catNow === 'Manutenção Preventiva (Reserva)');
        if (resHint) {
            resHint.style.display = isReserveExpense ? 'block' : 'none';
        }
        if (maintWrapper && typeNow === 'expense' && catNow === 'Manutenção Preventiva (Reserva)') {
            maintWrapper.classList.remove('hidden');
            if (typeof renderMaintenanceSubGrid === 'function') renderMaintenanceSubGrid();
        }
    }

    function setupTopNavigation() {
        const filtersBar = document.getElementById('periodFilters');
        if (!filtersBar) return;

        const allPeriodBtn = filtersBar.querySelector('[data-period="all"]');
        if (allPeriodBtn) {
            allPeriodBtn.style.display = 'none';
        }

        if (!document.getElementById('tabLaunchesBtn')) {
            const btnLaunches = document.createElement('button');
            btnLaunches.type = 'button';
            btnLaunches.id = 'tabLaunchesBtn';
            btnLaunches.textContent = 'Lançamentos';
            btnLaunches.addEventListener('click', openLaunchesPage);
            filtersBar.appendChild(btnLaunches);
        }

        if (!document.getElementById('tabReserveBtn')) {
            const btnReserve = document.createElement('button');
            btnReserve.type = 'button';
            btnReserve.id = 'tabReserveBtn';
            btnReserve.textContent = 'Reserva de Emergência';
            btnReserve.addEventListener('click', openReservePage);
            filtersBar.appendChild(btnReserve);
        }

        filtersBar.querySelectorAll('.period-btn').forEach(function (pBtn) {
            if (pBtn.getAttribute('data-period') === 'all') return;
            if (!pBtn._lukasNavHooked) {
                pBtn.addEventListener('click', function () {
                    showDashboardView();
                });
                pBtn._lukasNavHooked = true;
            }
        });

        const historySubBtn = document.getElementById('tabHistory') || document.querySelector('[onclick*="switchTab(\'history\')"]');
        if (historySubBtn) {
            historySubBtn.style.display = 'none';
            const subBar = historySubBtn.parentElement;
            if (subBar && subBar.classList.contains('grid-cols-3')) {
                subBar.classList.remove('grid-cols-3');
                subBar.classList.add('grid-cols-2');
            }
        }

        updateTopButtonsStyle();
    }

    function updateTopButtonsStyle() {
        const filtersBar = document.getElementById('periodFilters');
        if (!filtersBar) return;

        const inactiveClass = 'px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition active:scale-95 bg-cardbg border border-cardborder text-slate-300';
        const activeAmberClass = 'px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-95 bg-amber-500 text-slate-950 border border-amber-400 shadow-lg shadow-amber-500/20';

        if (activeTopView !== 'dashboard') {
            filtersBar.querySelectorAll('.period-btn').forEach(function (b) {
                if (b.getAttribute('data-period') !== 'all') {
                    b.className = 'period-btn ' + inactiveClass;
                }
            });
        }

        const btnLaunches = document.getElementById('tabLaunchesBtn');
        if (btnLaunches) {
            btnLaunches.className = activeTopView === 'launches' ? activeAmberClass : inactiveClass;
        }

        const btnReserve = document.getElementById('tabReserveBtn');
        if (btnReserve) {
         btnReserve.className = activeTopView === 'reserve'
? activeAmberClass
: 'px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition active:scale-95 bg-cardbg border border-cardborder text-amber-400';
}
}
function showDashboardView() {
activeTopView = 'dashboard';
updateTopButtonsStyle();
const main = document.querySelector('main');
const reservePage = document.getElementById('sectionReservePage');
const historySection = document.getElementById('sectionHistory');
if (reservePage) reservePage.style.display = 'none';
if (main) {
Array.from(main.children).forEach(function (child) {
if (child.id === 'sectionReservePage' || child.id === 'sectionHistory') return;
child.style.display = '';
});
}
if (historySection) {
historySection.style.display = 'none';
historySection.classList.add('hidden');
}
const workSec = document.getElementById('sectionWork');
const isWorkOpen = workSec && !workSec.classList.contains('hidden');
if (!isWorkOpen && typeof window.switchTab === 'function') {
window.switchTab('analysis');
}
}
function openLaunchesPage() {
activeTopView = 'launches';
updateTopButtonsStyle();
if (typeof window.setPeriod === 'function') {
window.setPeriod('all');
activeTopView = 'launches';
updateTopButtonsStyle();
}
const main = document.querySelector('main');
const reservePage = document.getElementById('sectionReservePage');
const historySection = document.getElementById('sectionHistory');
if (reservePage) reservePage.style.display = 'none';
if (main) {
Array.from(main.children).forEach(function (child) {
if (child.id === 'periodFilters' || child.id === 'sectionHistory') return;
child.style.display = 'none';
});
}
if (historySection) {
historySection.classList.remove('hidden');
historySection.style.display = 'block';
}
if (typeof window.renderHistory === 'function') {
window.renderHistory();
}
}
function openReservePage() {
activeTopView = 'reserve';
updateTopButtonsStyle();
const main = document.querySelector('main');
const historySection = document.getElementById('sectionHistory');
if (historySection) historySection.style.display = 'none';
if (main) {
Array.from(main.children).forEach(function (child) {
if (child.id === 'periodFilters' || child.id === 'sectionReservePage') return;
child.style.display = 'none';
});
}
const page = ensureReservePageContainer();
page.style.display = 'block';
window.renderReserveCard();
}
function ensureReservePageContainer() {
let page = document.getElementById('sectionReservePage');
if (!page) {
page = document.createElement('section');
page.id = 'sectionReservePage';
page.style.display = 'none';
const main = document.querySelector('main');
if (main) main.appendChild(page);
}
return page;
}
function openQuickDepositModal() {
if (document.getElementById('lkQuickDepositModal')) return;
const overlay = el('div', 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.8);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;');
overlay.id = 'lkQuickDepositModal';
const box = el('div', 'width:100%;max-width:340px;background:#111827;border:1px solid #1e293b;border-radius:24px;padding:22px;box-shadow:0 25px 50px rgba(0,0,0,0.75);');
const header = el('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;');
const title = el('h3', 'font-size:16px;font-weight:800;color:#ffffff;margin:0;', 'Guardar na Reserva');
const closeBtn = el('button', 'background:#1e293b;border:none;color:#cbd5e1;border-radius:10px;padding:6px 10px;font-weight:800;cursor:pointer;', '✕');
closeBtn.type = 'button';
closeBtn.onclick = function () { overlay.remove(); };
header.appendChild(title);
header.appendChild(closeBtn);
const form = el('form', '');
const lblVal = el('label', 'display:block;font-size:12px;font-weight:600;color:#cbd5e1;margin-bottom:6px;', 'Valor para guardar (R$)');
const inpVal = el('input', 'width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:14px;padding:12px 14px;font-size:20px;font-weight:800;color:#ffffff;outline:none;margin-bottom:12px;');
inpVal.type = 'number';
inpVal.step = '0.01';
inpVal.min = '0.01';
inpVal.required = true;
inpVal.placeholder = '0,00';
inpVal.inputMode = 'decimal';
const lblDate = el('label', 'display:block;font-size:12px;font-weight:600;color:#cbd5e1;margin-bottom:6px;', 'Data');
const inpDate = el('input', 'width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:14px;padding:11px 14px;font-size:14px;color:#ffffff;outline:none;margin-bottom:12px;');
inpDate.type = 'date';
inpDate.required = true;
inpDate.value = todayISO();
const lblNote = el('label', 'display:block;font-size:12px;font-weight:600;color:#cbd5e1;margin-bottom:6px;', 'Observação (opcional)');
const inpNote = el('input', 'width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:14px;padding:11px 14px;font-size:14px;color:#ffffff;outline:none;margin-bottom:16px;');
inpNote.type = 'text';
inpNote.placeholder = 'Ex: Reserva da semana';
const saveBtn = el('button', 'width:100%;border:none;border-radius:14px;padding:14px;font-size:14px;font-weight:800;background:#10b981;color:#052e16;cursor:pointer;', 'Salvar na Reserva');
saveBtn.type = 'submit';
form.onsubmit = function (e) {
e.preventDefault();
const val = parseFloat(inpVal.value) || 0;
if (val <= 0) return;
const list = getReserveList();
list.unshift({
id: 'rv_' + Date.now(),
type: 'deposit',
amount: val,
date: inpDate.value || todayISO(),
note: inpNote.value.trim() || 'Depósito manual'
});
saveReserveList(list);
overlay.remove();
window.renderReserveCard();
if (typeof showToast === 'function') showToast('Valor guardado na reserva!');
};
form.appendChild(lblVal);
form.appendChild(inpVal);
form.appendChild(lblDate);
form.appendChild(inpDate);
form.appendChild(lblNote);
form.appendChild(inpNote);
form.appendChild(saveBtn);
box.appendChild(header);
box.appendChild(form);
overlay.appendChild(box);
document.body.appendChild(overlay);
setTimeout(function () { inpVal.focus(); }, 80);
}
function drawReservePieChart(canvas, available, prevSpent, corrSpent) {
if (!canvas || typeof Chart === 'undefined') return;
if (reserveChartInstance) {
reserveChartInstance.destroy();
reserveChartInstance = null;
}
const safeAvailable = Math.max(0, available);
const safePrev = Math.max(0, prevSpent);
const safeCorr = Math.max(0, corrSpent);
const hasValues = safeAvailable > 0 || safePrev > 0 || safeCorr > 0;
const dataValues = hasValues ? Array.of(safeAvailable, safePrev, safeCorr) : Array.of(1);
const bgColors = hasValues ? Array.of('#10b981', '#38bdf8', '#f43f5e') : Array.of('#1e293b');
const labels = hasValues ? Array.of('Disponível Guardado', 'Manutenção Preventiva', 'Manutenção Corretiva') : Array.of('Sem movimentações');
reserveChartInstance = new Chart(canvas.getContext('2d'), {
type: 'pie',
data: {
labels: labels,
datasets: Array.of({
data: dataValues,
backgroundColor: bgColors,
borderColor: '#111827',
borderWidth: 3,
hoverOffset: hasValues ? 8 : 0
})
},
options: {
responsive: true,
maintainAspectRatio: false,
plugins: {
legend: {
position: 'bottom',
labels: {
color: '#cbd5e1',
font: { size: 11, weight: 'bold' },
padding: 12,
usePointStyle: true
}
},
tooltip: {
enabled: hasValues,
callbacks: {
label: function (ctx) {
const total = safeAvailable + safePrev + safeCorr;
const val = Number(ctx.raw) || 0;
const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
return ' ' + ctx.label + ': ' + fmtBRL(val) + ' (' + pct + '%)';
}
}
}
}
}
});
}
window.renderReserveCard = function () {
const page = ensureReservePageContainer();
if (activeTopView !== 'reserve') return;
const list = getReserveList();
const totalSaved = list.filter(function (r) { return r.type === 'deposit'; }).reduce(function (acc, r) { return acc + (Number(r.amount) || 0); }, 0);
const prevSpent = list.filter(function (r) { return r.type === 'expense' && r.subtype === 'preventiva'; }).reduce(function (acc, r) { return acc + (Number(r.amount) || 0); }, 0);
const corrSpent = list.filter(function (r) { return r.type === 'expense' && r.subtype !== 'preventiva'; }).reduce(function (acc, r) { return acc + (Number(r.amount) || 0); }, 0);
const available = totalSaved - (prevSpent + corrSpent);
page.innerHTML = '';
const topCard = el('div', 'border-radius:24px;background:linear-gradient(145deg,rgba(245,158,11,0.14),#111827 55%);border:1px solid rgba(245,158,11,0.35);padding:20px;margin-bottom:16px;box-shadow:0 12px 30px rgba(0,0,0,0.4);');
const badgeRow = el('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;');
const lbl = el('span', 'font-size:11px;font-weight:800;color:#fbbf24;text-transform:uppercase;letter-spacing:0.6px;', 'Saldo da Reserva de Emergência');
const pctTag = el('span', 'font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.15);color:#34d399;border:1px solid rgba(16,185,129,0.3);', totalSaved > 0 ? Math.max(0, Math.round((available / totalSaved) * 100)) + '% livre' : 'Fundo Moto');
badgeRow.appendChild(lbl);
badgeRow.appendChild(pctTag);
const bigVal = el('h2', 'font-size:32px;font-weight:900;margin:4px 0 16px;color:' + (available >= 0 ? '#ffffff' : '#f87171') + ';', fmtBRL(available));
const statsGrid = el('div', 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;');
const savedBox = el('div', 'border-radius:14px;background:#090d16;border:1px solid #1e293b;padding:10px;');
savedBox.appendChild(el('span', 'display:block;font-size:10px;color:#94a3b8;margin-bottom:3px;', 'Guardado'));
savedBox.appendChild(el('strong', 'font-size:13px;font-weight:800;color:#34d399;', fmtBRL(totalSaved)));
const prevBox = el('div', 'border-radius:14px;background:#090d16;border:1px solid #1e293b;padding:10px;');
prevBox.appendChild(el('span', 'display:block;font-size:10px;color:#94a3b8;margin-bottom:3px;', 'Preventiva'));
prevBox.appendChild(el('strong', 'font-size:13px;font-weight:800;color:#38bdf8;', fmtBRL(prevSpent)));
const corrBox = el('div', 'border-radius:14px;background:#090d16;border:1px solid #1e293b;padding:10px;');
corrBox.appendChild(el('span', 'display:block;font-size:10px;color:#94a3b8;margin-bottom:3px;', 'Corretiva'));
corrBox.appendChild(el('strong', 'font-size:13px;font-weight:800;color:#f87171;', fmtBRL(corrSpent)));
statsGrid.appendChild(savedBox);
statsGrid.appendChild(prevBox);
statsGrid.appendChild(corrBox);
const btnDeposit = el('button', 'width:100%;border:none;border-radius:14px;padding:12px;font-size:13px;font-weight:800;background:#10b981;color:#052e16;cursor:pointer;margin-bottom:8px;', '+ Guardar na Reserva');
btnDeposit.type = 'button';
btnDeposit.onclick = openQuickDepositModal;
const actionsGrid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:8px;');
const btnPrev = el('button', 'border:1px solid rgba(56,189,248,0.45);border-radius:14px;padding:11px 8px;font-size:11px;font-weight:800;background:rgba(56,189,248,0.15);color:#7dd3fc;cursor:pointer;', '- Preventiva (Básica)');
btnPrev.type = 'button';
btnPrev.onclick = function () {
if (typeof openEntryModal === 'function') openEntryModal('expense', 'Manutenção Preventiva (Reserva)');
};
const btnCorr = el('button', 'border:1px solid rgba(244,63,94,0.45);border-radius:14px;padding:11px 8px;font-size:11px;font-weight:800;background:rgba(244,63,94,0.16);color:#fda4af;cursor:pointer;', '- Corretiva (Pesada)');
btnCorr.type = 'button';
btnCorr.onclick = function () {
if (typeof openEntryModal === 'function') openEntryModal('expense', 'Manutenção Corretiva (Reserva)');
};
actionsGrid.appendChild(btnPrev);
actionsGrid.appendChild(btnCorr);
topCard.appendChild(badgeRow);
topCard.appendChild(bigVal);
topCard.appendChild(statsGrid);
topCard.appendChild(btnDeposit);
topCard.appendChild(actionsGrid);
const chartCard = el('div', 'border-radius:24px;background:#111827;border:1px solid #1e293b;padding:18px;margin-bottom:16px;');
const chartHeader = el('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;');
chartHeader.appendChild(el('h3', 'font-size:14px;font-weight:800;color:#ffffff;margin:0;', 'Distribuição da Reserva'));
chartHeader.appendChild(el('span', 'font-size:11px;color:#94a3b8;', 'Toque nas fatias'));
const canvasWrap = el('div', 'position:relative;height:220px;width:100%;');
const canvas = document.createElement('canvas');
canvasWrap.appendChild(canvas);
chartCard.appendChild(chartHeader);
chartCard.appendChild(canvasWrap);
const histCard = el('div', 'border-radius:24px;background:#111827;border:1px solid #1e293b;padding:18px;');
const histHeader = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px;flex-wrap:wrap;');
histHeader.appendChild(el('h3', 'font-size:14px;font-weight:800;color:#ffffff;margin:0;', 'Movimentações da Reserva'));
const filterPills = el('div', 'display:flex;gap:4px;background:#090d16;padding:4px;border-radius:12px;border:1px solid #1e293b;flex-wrap:wrap;');
const filterOpts = Array.of(
{ id: 'all', label: 'Todos' },
{ id: 'deposit', label: 'Guardados' },
{ id: 'preventiva', label: 'Preventiva' },
{ id: 'corretiva', label: 'Corretiva' }
);
filterOpts.forEach(function (f) {
const active = reserveFilter === f.id;
const pill = el('button', 'border:none;border-radius:9px;padding:5px 8px;font-size:10px;font-weight:700;cursor:pointer;background:' + (active ? '#334155' : 'transparent') + ';color:' + (active ? '#ffffff' : '#94a3b8') + ';', f.label);
pill.type = 'button';
pill.onclick = function () {
reserveFilter = f.id;
window.renderReserveCard();
};
filterPills.appendChild(pill);
});
histHeader.appendChild(filterPills);
histCard.appendChild(histHeader);
const filteredList = list.filter(function (item) {
if (reserveFilter === 'all') return true;
if (reserveFilter === 'deposit') return item.type === 'deposit';
if (reserveFilter === 'preventiva') return item.type === 'expense' && item.subtype === 'preventiva';
if (reserveFilter === 'corretiva') return item.type === 'expense' && item.subtype !== 'preventiva';
return true;
});
if (filteredList.length === 0) {
histCard.appendChild(el('p', 'font-size:12px;color:#64748b;text-align:center;padding:18px 0;', 'Nenhuma movimentação encontrada neste filtro.'));
} else {
const listWrap = el('div', 'display:flex;flex-direction:column;gap:8px;');
filteredList.forEach(function (item) {
const isDep = item.type === 'deposit';
const isPrev = !isDep && item.subtype === 'preventiva';
const row = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 12px;border-radius:14px;background:#090d16;border:1px solid #1e293b;');
const left = el('div', 'min-width:0;');
const titleText = isDep
? 'Guardado na Reserva'
: (isPrev ? 'Preventiva' + (item.subcategory ? ' (' + item.subcategory + ')' : '') : 'Manutenção Corretiva');
const title = el('p', 'font-size:13px;font-weight:700;color:#ffffff;margin:0;', titleText);
const sub = el('p', 'font-size:11px;color:#94a3b8;margin:2px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', (item.note ? item.note + ' • ' : '') + fmtDate(item.date));
left.appendChild(title);
left.appendChild(sub);
const right = el('div', 'display:flex;align-items:center;gap:8px;flex-shrink:0;');
const valColor = isDep ? '#34d399' : (isPrev ? '#38bdf8' : '#f87171');
const valEl = el('span', 'font-size:13px;font-weight:800;color:' + valColor + ';', (isDep ? '+ ' : '- ') + fmtBRL(item.amount));
const delBtn = el('button', 'background:rgba(244,63,94,0.12);border:none;color:#fda4af;border-radius:8px;padding:5px 8px;font-size:11px;font-weight:800;cursor:pointer;', 'Excluir');
delBtn.type = 'button';
delBtn.onclick = function () {
const updated = getReserveList().filter(function (x) { return x.id !== item.id; });
saveReserveList(updated);
window.renderReserveCard();
if (typeof showToast === 'function') showToast('Item removido da reserva.');
};
right.appendChild(valEl);
right.appendChild(delBtn);
row.appendChild(left);
row.appendChild(right);
listWrap.appendChild(row);
});
histCard.appendChild(listWrap);
}
page.appendChild(topCard);
page.appendChild(chartCard);
page.appendChild(histCard);
drawReservePieChart(canvas, available, prevSpent, corrSpent);
};
function hookApp() {
upgradeCategories();
injectReserveInputInModal();
setupTopNavigation();
showDashboardView();
if (typeof window.openEntryModal === 'function' && !window.openEntryModal._reserveHooked) {
const origOpen = window.openEntryModal;
window.openEntryModal = function () {
upgradeCategories();
origOpen.apply(this, arguments);
const resInput = document.getElementById('entryReserveAmount');
if (resInput) resInput.value = '';
updateReserveModalVisibility();
};
window.openEntryModal._reserveHooked = true;
}
if (typeof window.setFormType === 'function' && !window.setFormType._reserveHooked) {
const origSetType = window.setFormType;
window.setFormType = function () {
upgradeCategories();
origSetType.apply(this, arguments);
updateReserveModalVisibility();
};
window.setFormType._reserveHooked = true;
}
if (typeof window.selectCategory === 'function' && !window.selectCategory._reserveHooked) {
const origSelectCat = window.selectCategory;
window.selectCategory = function () {
origSelectCat.apply(this, arguments);
updateReserveModalVisibility();
};
window.selectCategory._reserveHooked = true;
}
if (typeof window.renderAll === 'function' && !window.renderAll._navHooked) {
const origRenderAll = window.renderAll;
window.renderAll = function () {
origRenderAll.apply(this, arguments);
if (activeTopView === 'launches') {
openLaunchesPage();
} else if (activeTopView === 'reserve') {
openReservePage();
} else {
const historySection = document.getElementById('sectionHistory');
if (historySection) historySection.style.display = 'none';
}
};
window.renderAll._navHooked = true;
}
if (typeof window.handleSaveEntry === 'function' && !window.handleSaveEntry._reserveHooked) {
const origSave = window.handleSaveEntry;
window.handleSaveEntry = function (e) {
const isNew = typeof editingId === 'undefined' || !editingId;
const typeNow = typeof formType !== 'undefined' ? formType : '';
const catNow = typeof selectedCategory !== 'undefined' ? selectedCategory : '';
const subNow = typeof selectedSubcategory !== 'undefined' ? selectedSubcategory : '';
const amountVal = parseFloat(document.getElementById('entryAmount').value) || 0;
const reserveVal = parseFloat((document.getElementById('entryReserveAmount') || {}).value) || 0;
const dateVal = document.getElementById('entryDate').value;
const noteVal = document.getElementById('entryNote').value.trim();
if (isNew && typeNow === 'expense' && (catNow === 'Manutenção Corretiva (Reserva)' || catNow === 'Manutenção Preventiva (Reserva)')) {
e.preventDefault();
if (amountVal <= 0) {
if (typeof showToast === 'function') showToast('Informe o valor da manutenção.');
return;
}
const isPrev = catNow === 'Manutenção Preventiva (Reserva)';
const list = getReserveList();
list.unshift({
id: 'rv_' + Date.now(),
type: 'expense',
subtype: isPrev ? 'preventiva' : 'corretiva',
subcategory: isPrev ? subNow : '',
amount: amountVal,
date: dateVal,
note: noteVal || (isPrev ? 'Manutenção preventiva' : 'Manutenção corretiva')
});
saveReserveList(list);
if (typeof closeEntryModal === 'function') closeEntryModal();
if (activeTopView === 'reserve') window.renderReserveCard();
if (typeof showToast === 'function') showToast('Descontado da Reserva de Emergência!');
return;
}
origSave.apply(this, arguments);
if (isNew && typeNow === 'income' && amountVal > 0 && reserveVal > 0) {
const list = getReserveList();
list.unshift({
id: 'rv_' + Date.now(),
type: 'deposit',
amount: reserveVal,
date: dateVal,
note: catNow ? catNow + (noteVal ? ' — ' + noteVal : '') : noteVal
});
saveReserveList(list);
if (activeTopView === 'reserve') window.renderReserveCard();
}
};
window.handleSaveEntry._reserveHooked = true;
}
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', function () { setTimeout(hookApp, 150); });
} else {
setTimeout(hookApp, 150);
}
})();
