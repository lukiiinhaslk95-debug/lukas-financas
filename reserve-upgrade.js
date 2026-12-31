 (function () {
    const RESERVE_KEY = 'lukas_emergency_reserve_v1';
    let reserveChartInstance = null;
    let reserveFilter = 'all';
    let isReserveTabOpen = false;

    function getReserveList() {
        try {
            const parsed = JSON.parse(localStorage.getItem(RESERVE_KEY) || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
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
        return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : iso;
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

    // 1. Renomeia Manutenção para Preventiva e cria Manutenção Corretiva (Reserva)
    function upgradeCategories() {
        if (typeof CATEGORIES === 'undefined' || !Array.isArray(CATEGORIES.expense)) return;
        const maint = CATEGORIES.expense.find(function (c) { return c.id === 'Manutenção'; });
        if (maint) maint.label = 'Manutenção Preventiva';

        const hasCorrective = CATEGORIES.expense.some(function (c) { return c.id === 'Manutenção Corretiva (Reserva)'; });
        if (!hasCorrective) {
            CATEGORIES.expense.splice(2, 0, {
                id: 'Manutenção Corretiva (Reserva)',
                label: 'Manutenção Corretiva (Reserva)',
                icon: 'shield-alert',
                color: 'text-amber-400',
                bg: 'bg-amber-500/15',
                bar: 'bg-amber-400'
            });
        }
    }

    // 2. Campo de guardar na reserva dentro do modal de Ganho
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
        [
            { label: '+5%', pct: 0.05 },
            { label: '+10%', pct: 0.10 },
            { label: '+15%', pct: 0.15 }
        ].forEach(function (item) {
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

        const hint = el('p', 'font-size:10px;color:#94a3b8;margin-top:6px;', 'Opcional: separa esse valor em cima do lucro do dia para emergências.');

        box.appendChild(topRow);
        box.appendChild(inputWrap);
        box.appendChild(hint);

        amountWrapper.parentElement.insertBefore(box, amountWrapper.nextSibling);

        const correctiveHint = el('div', 'display:none;border-radius:16px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);padding:11px 12px;font-size:12px;color:#fde68a;margin-top:8px;', 'Este gasto será descontado apenas do saldo da Reserva de Emergência, sem alterar o caixa diário nem a Manutenção Preventiva.');
        correctiveHint.id = 'lkCorrectiveExpenseHint';
        const catGrid = document.getElementById('categoryGrid');
        if (catGrid && catGrid.parentElement) catGrid.parentElement.appendChild(correctiveHint);
    }

    function updateReserveModalVisibility() {
        const incomeBox = document.getElementById('lkReserveIncomeBox');
        const corrHint = document.getElementById('lkCorrectiveExpenseHint');
        const isEditing = typeof editingId !== 'undefined' && Boolean(editingId);

        if (incomeBox) {
            incomeBox.style.display = (typeof formType !== 'undefined' && formType === 'income' && !isEditing) ? 'block' : 'none';
        }
        if (corrHint) {
            corrHint.style.display = (typeof formType !== 'undefined' && formType === 'expense' && typeof selectedCategory !== 'undefined' && selectedCategory === 'Manutenção Corretiva (Reserva)') ? 'block' : 'none';
        }
    }

    // 3. Cria o botão "Reserva de Emergência" ao lado de "Todos"
    function injectReserveTabButton() {
        const filtersBar = document.getElementById('periodFilters');
        if (!filtersBar || document.getElementById('tabReserveBtn')) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'tabReserveBtn';
        btn.className = 'px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition active:scale-95 bg-cardbg border border-cardborder text-amber-400';
        btn.textContent = 'Reserva de Emergência';

        btn.addEventListener('click', function () {
            openReservePage();
        });

        filtersBar.appendChild(btn);

        // Quando clicar nos filtros normais (Hoje, Semana, Mês, Todos), volta para o Dashboard normal
        filtersBar.querySelectorAll('.period-btn').forEach(function (pBtn) {
            pBtn.addEventListener('click', function () {
                closeReservePage();
            });
        });
    }

    function setMainSectionsDisplay(showNormal) {
        const main = document.querySelector('main');
        if (!main) return;
        Array.from(main.children).forEach(function (child) {
            if (child.id === 'periodFilters' || child.id === 'sectionReservePage') return;
            if (showNormal) {
                child.style.display = '';
            } else {
                child.style.display = 'none';
            }
        });
        if (showNormal && typeof switchTab === 'function') {
            switchTab('history');
        }
    }

    function openReservePage() {
        isReserveTabOpen = true;
        const filtersBar = document.getElementById('periodFilters');
        if (filtersBar) {
            filtersBar.querySelectorAll('.period-btn').forEach(function (b) {
                b.className = 'period-btn px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition active:scale-95 bg-cardbg border border-cardborder text-slate-300';
            });
        }
        const tabBtn = document.getElementById('tabReserveBtn');
        if (tabBtn) {
            tabBtn.className = 'px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-95 bg-amber-500 text-slate-950 border border-amber-400 shadow-lg shadow-amber-500/20';
        }

        setMainSectionsDisplay(false);
        const page = ensureReservePageContainer();
        page.style.display = 'block';
        window.renderReserveCard();
    }

    function closeReservePage() {
        if (!isReserveTabOpen) return;
        isReserveTabOpen = false;
        const tabBtn = document.getElementById('tabReserveBtn');
        if (tabBtn) {
            tabBtn.className = 'px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition active:scale-95 bg-cardbg border border-cardborder text-amber-400';
        }
        const page = document.getElementById('sectionReservePage');
        if (page) page.style.display = 'none';
        setMainSectionsDisplay(true);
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
function drawReservePieChart(canvas, available, totalSpent) {
if (!canvas || typeof Chart === 'undefined') return;
if (reserveChartInstance) {
reserveChartInstance.destroy();
reserveChartInstance = null;
}
const safeAvailable = Math.max(0, available);
const safeSpent = Math.max(0, totalSpent);
const hasValues = safeAvailable > 0 || safeSpent > 0;
const dataValues = hasValues ? [safeAvailable, safeSpent] :;
const bgColors = hasValues ? ['#10b981', '#f43f5e'] : ['#1e293b'];
const labels = hasValues ? ['Disponível Guardado', 'Usado em Corretiva'] : ['Sem movimentações'];
reserveChartInstance = new Chart(canvas.getContext('2d'), {
type: 'pie',
data: {
labels: labels,
datasets: [{
data: dataValues,
backgroundColor: bgColors,
borderColor: '#111827',
borderWidth: 3,
hoverOffset: hasValues ? 8 : 0
}]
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
padding: 14,
usePointStyle: true
}
},
tooltip: {
enabled: hasValues,
callbacks: {
label: function (ctx) {
const total = safeAvailable + safeSpent;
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
// 4. Renderiza a interface completa da aba Reserva de Emergência
window.renderReserveCard = function () {
const page = ensureReservePageContainer();
if (!isReserveTabOpen) return;
const list = getReserveList();
const totalSaved = list.filter(function (r) { return r.type === 'deposit'; }).reduce(function (acc, r) { return acc + (Number(r.amount) || 0); }, 0);
const totalSpent = list.filter(function (r) { return r.type === 'expense'; }).reduce(function (acc, r) { return acc + (Number(r.amount) || 0); }, 0);
const available = totalSaved - totalSpent;
page.innerHTML = '';
// Card 1: Saldo + Botões de ação rápida
const topCard = el('div', 'border-radius:24px;background:linear-gradient(145deg,rgba(245,158,11,0.14),#111827 55%);border:1px solid rgba(245,158,11,0.35);padding:20px;margin-bottom:16px;box-shadow:0 12px 30px rgba(0,0,0,0.4);');
const badgeRow = el('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;');
const lbl = el('span', 'font-size:11px;font-weight:800;color:#fbbf24;text-transform:uppercase;letter-spacing:0.6px;', 'Saldo da Reserva de Emergência');
const pctTag = el('span', 'font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.15);color:#34d399;border:1px solid rgba(16,185,129,0.3);', totalSaved > 0 ? Math.max(0, Math.round((available / totalSaved) * 100)) + '% livre' : 'Fundo Moto');
badgeRow.appendChild(lbl);
badgeRow.appendChild(pctTag);
const bigVal = el('h2', 'font-size:32px;font-weight:900;margin:4px 0 16px;color:' + (available >= 0 ? '#ffffff' : '#f87171') + ';', fmtBRL(available));
// 2 Mini Cards (Total Guardado x Gastos Corretivos)
const statsGrid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;');
const savedBox = el('div', 'border-radius:16px;background:#090d16;border:1px solid #1e293b;padding:12px;');
savedBox.appendChild(el('span', 'display:block;font-size:11px;color:#94a3b8;margin-bottom:4px;', 'Total Guardado'));
savedBox.appendChild(el('strong', 'font-size:16px;font-weight:800;color:#34d399;', fmtBRL(totalSaved)));
const spentBox = el('div', 'border-radius:16px;background:#090d16;border:1px solid #1e293b;padding:12px;');
spentBox.appendChild(el('span', 'display:block;font-size:11px;color:#94a3b8;margin-bottom:4px;', 'Usado em Corretiva'));
spentBox.appendChild(el('strong', 'font-size:16px;font-weight:800;color:#f87171;', fmtBRL(totalSpent)));
statsGrid.appendChild(savedBox);
statsGrid.appendChild(spentBox);
// Botões interativos (+ Guardar e - Usar na Corretiva)
const actionsGrid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px;');
const btnDeposit = el('button', 'border:none;border-radius:14px;padding:12px 10px;font-size:12px;font-weight:800;background:#10b981;color:#052e16;cursor:pointer;', '+ Guardar Valor');
btnDeposit.type = 'button';
btnDeposit.onclick = openQuickDepositModal;
const btnWithdraw = el('button', 'border:1px solid rgba(244,63,94,0.45);border-radius:14px;padding:12px 10px;font-size:12px;font-weight:800;background:rgba(244,63,94,0.16);color:#fda4af;cursor:pointer;', '- Usar na Corretiva');
btnWithdraw.type = 'button';
btnWithdraw.onclick = function () {
if (typeof openEntryModal === 'function') {
openEntryModal('expense', 'Manutenção Corretiva (Reserva)');
}
};
actionsGrid.appendChild(btnDeposit);
actionsGrid.appendChild(btnWithdraw);
topCard.appendChild(badgeRow);
topCard.appendChild(bigVal);
topCard.appendChild(statsGrid);
topCard.appendChild(actionsGrid);
// Card 2: Gráfico de Pizza Interativo
const chartCard = el('div', 'border-radius:24px;background:#111827;border:1px solid #1e293b;padding:18px;margin-bottom:16px;');
const chartHeader = el('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;');
chartHeader.appendChild(el('h3', 'font-size:14px;font-weight:800;color:#ffffff;margin:0;', 'Distribuição da Reserva'));
chartHeader.appendChild(el('span', 'font-size:11px;color:#94a3b8;', 'Toque nas fatias'));
const canvasWrap = el('div', 'position:relative;height:215px;width:100%;');
const canvas = document.createElement('canvas');
canvasWrap.appendChild(canvas);
chartCard.appendChild(chartHeader);
chartCard.appendChild(canvasWrap);
// Card 3: Histórico Interativo da Reserva
const histCard = el('div', 'border-radius:24px;background:#111827;border:1px solid #1e293b;padding:18px;');
const histHeader = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px;flex-wrap:wrap;');
histHeader.appendChild(el('h3', 'font-size:14px;font-weight:800;color:#ffffff;margin:0;', 'Movimentações da Reserva'));
const filterPills = el('div', 'display:flex;gap:4px;background:#090d16;padding:4px;border-radius:12px;border:1px solid #1e293b;');
[
{ id: 'all', label: 'Todos' },
{ id: 'deposit', label: 'Guardados' },
{ id: 'expense', label: 'Corretivas' }
].forEach(function (f) {
const active = reserveFilter === f.id;
const pill = el('button', 'border:none;border-radius:9px;padding:5px 9px;font-size:11px;font-weight:700;cursor:pointer;background:' + (active ? '#334155' : 'transparent') + ';color:' + (active ? '#ffffff' : '#94a3b8') + ';', f.label);
pill.type = 'button';
pill.onclick = function () {
reserveFilter = f.id;
window.renderReserveCard();
};
filterPills.appendChild(pill);
});
histHeader.appendChild(filterPills);
histCard.appendChild(histHeader);
const filteredList = reserveFilter === 'all'
? list
: list.filter(function (item) { return item.type === reserveFilter; });
if (filteredList.length === 0) {
histCard.appendChild(el('p', 'font-size:12px;color:#64748b;text-align:center;padding:18px 0;', 'Nenhuma movimentação encontrada neste filtro.'));
} else {
const listWrap = el('div', 'display:flex;flex-direction:column;gap:8px;');
filteredList.forEach(function (item) {
const isDep = item.type === 'deposit';
const row = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 12px;border-radius:14px;background:#090d16;border:1px solid #1e293b;');
const left = el('div', 'min-width:0;');
const title = el('p', 'font-size:13px;font-weight:700;color:#ffffff;margin:0;', isDep ? 'Guardado na Reserva' : 'Manutenção Corretiva');
const sub = el('p', 'font-size:11px;color:#94a3b8;margin:2px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', (item.note ? item.note + ' • ' : '') + fmtDate(item.date));
left.appendChild(title);
left.appendChild(sub);
const right = el('div', 'display:flex;align-items:center;gap:8px;flex-shrink:0;');
const valEl = el('span', 'font-size:13px;font-weight:800;color:' + (isDep ? '#34d399' : '#f87171') + ';', (isDep ? '+ ' : '- ') + fmtBRL(item.amount));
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
drawReservePieChart(canvas, available, totalSpent);
};
function hookApp() {
upgradeCategories();
injectReserveInputInModal();
injectReserveTabButton();
if (typeof window.openEntryModal === 'function' && !window.openEntryModal._reserveHooked) {
const origOpen = window.openEntryModal;
window.openEntryModal = function () {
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
if (typeof window.handleSaveEntry === 'function' && !window.handleSaveEntry._reserveHooked) {
const origSave = window.handleSaveEntry;
window.handleSaveEntry = function (e) {
const isNew = typeof editingId === 'undefined' || !editingId;
const typeNow = typeof formType !== 'undefined' ? formType : '';
const catNow = typeof selectedCategory !== 'undefined' ? selectedCategory : '';
const amountVal = parseFloat(document.getElementById('entryAmount').value) || 0;
const reserveVal = parseFloat((document.getElementById('entryReserveAmount') || {}).value) || 0;
const dateVal = document.getElementById('entryDate').value;
const noteVal = document.getElementById('entryNote').value.trim();
// Caso 1: Manutenção Corretiva (desconta apenas da Reserva de Emergência)
if (isNew && typeNow === 'expense' && catNow === 'Manutenção Corretiva (Reserva)') {
e.preventDefault();
if (amountVal <= 0) {
if (typeof showToast === 'function') showToast('Informe o valor da manutenção corretiva.');
return;
}
const list = getReserveList();
list.unshift({
id: 'rv_' + Date.now(),
type: 'expense',
amount: amountVal,
date: dateVal,
note: noteVal || 'Manutenção corretiva'
});
saveReserveList(list);
if (typeof closeEntryModal === 'function') closeEntryModal();
if (isReserveTabOpen) window.renderReserveCard();
if (typeof showToast === 'function') showToast('Descontado da Reserva de Emergência!');
return;
}
// Salvamento normal
origSave.apply(this, arguments);
// Caso 2: Ganho com reserva de emergência separada junto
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
if (isReserveTabOpen) window.renderReserveCard();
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
