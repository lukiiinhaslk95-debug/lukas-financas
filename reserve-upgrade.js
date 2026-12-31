(function () {
    const RESERVE_KEY = 'lukas_emergency_reserve_v1';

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
        const parts = iso.split('-');
        return parts.length === 3 ? (parts[2] + '/' + parts[1] + '/' + parts[0]) : iso;
    }

    // 1. Renomeia Manutenção normal para Manutenção Preventiva e adiciona Manutenção Corretiva (Reserva)
    function upgradeCategories() {
        if (typeof CATEGORIES === 'undefined' || !Array.isArray(CATEGORIES.expense)) return;
        const maint = CATEGORIES.expense.find(function (c) { return c.id === 'Manutenção'; });
        if (maint) {
            maint.label = 'Manutenção Preventiva';
        }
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

    // 2. Adiciona o campo "Guardar na Reserva de Emergência" no modal de Ganho
    function injectReserveInputInModal() {
        const form = document.getElementById('entryForm');
        const amountWrapper = document.getElementById('amountFieldWrapper');
        if (!form || !amountWrapper || document.getElementById('lkReserveIncomeBox')) return;

        const box = document.createElement('div');
        box.id = 'lkReserveIncomeBox';
        box.style.cssText = 'border-radius:16px;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.28);padding:12px;';
        box.innerHTML = [
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">',
            '  <label for="entryReserveAmount" style="font-size:12px;font-weight:700;color:#fbbf24;">Guardar na Reserva de Emergência (opcional)</label>',
            '  <div style="display:flex;gap:4px;">',
            '    <button type="button" data-pct="0.05" class="lk-pct-btn" style="padding:3px 7px;border-radius:8px;background:#1e293b;border:none;color:#fbbf24;font-size:10px;font-weight:800;cursor:pointer;">+5%</button>',
            '    <button type="button" data-pct="0.10" class="lk-pct-btn" style="padding:3px 7px;border-radius:8px;background:#1e293b;border:none;color:#fbbf24;font-size:10px;font-weight:800;cursor:pointer;">+10%</button>',
            '    <button type="button" data-pct="0.15" class="lk-pct-btn" style="padding:3px 7px;border-radius:8px;background:#1e293b;border:none;color:#fbbf24;font-size:10px;font-weight:800;cursor:pointer;">+15%</button>',
            '  </div>',
            '</div>',
            '<div style="position:relative;">',
            '  <span style="position:absolute;left:14px;top:50%;transform:translateY(-50%);font-size:13px;font-weight:700;color:#fbbf24;">R$</span>',
            '  <input type="number" id="entryReserveAmount" step="0.01" min="0" placeholder="0,00" inputmode="decimal" style="width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:12px;padding:10px 14px 10px 40px;font-size:16px;font-weight:800;color:#ffffff;outline:none;">',
            '</div>',
            '<p style="font-size:10px;color:#94a3b8;margin-top:6px;">Valor separado em cima do lucro do dia para manutenções pesadas.</p>'
        ].join('');

        amountWrapper.parentElement.insertBefore(box, amountWrapper.nextSibling);

        box.querySelectorAll('.lk-pct-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const total = parseFloat(document.getElementById('entryAmount').value) || 0;
                const pct = parseFloat(btn.getAttribute('data-pct')) || 0;
                if (total > 0) {
                    document.getElementById('entryReserveAmount').value = (total * pct).toFixed(2);
                }
            });
        });

        // Aviso quando selecionar Manutenção Corretiva nos Gastos
        const correctiveHint = document.createElement('div');
        correctiveHint.id = 'lkCorrectiveExpenseHint';
        correctiveHint.style.cssText = 'display:none;border-radius:16px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);padding:11px 12px;font-size:12px;color:#fde68a;';
        correctiveHint.textContent = 'Este gasto será descontado diretamente do saldo da sua Reserva de Emergência, sem alterar o caixa normal nem a Manutenção Preventiva.';
        const catGrid = document.getElementById('categoryGrid');
        if (catGrid && catGrid.parentElement) {
            catGrid.parentElement.appendChild(correctiveHint);
        }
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

    // 3. Card separado da Reserva de Emergência no Dashboard
    window.renderReserveCard = function () {
        const balanceCard = document.getElementById('balanceCard');
        if (!balanceCard) return;

        let card = document.getElementById('lukasReserveSection');
        if (!card) {
            card = document.createElement('section');
            card.id = 'lukasReserveSection';
            card.className = 'rounded-3xl p-4 bg-cardbg border border-amber-500/30 space-y-3 shadow-lg';
            balanceCard.parentElement.insertBefore(card, balanceCard.nextSibling);
        }

        const list = getReserveList();
        const totalSaved = list.filter(function (r) { return r.type === 'deposit'; }).reduce(function (acc, r) { return acc + (Number(r.amount) || 0); }, 0);
        const totalSpent = list.filter(function (r) { return r.type === 'expense'; }).reduce(function (acc, r) { return acc + (Number(r.amount) || 0); }, 0);
        const available = totalSaved - totalSpent;

        const isListOpen = card.getAttribute('data-open') === 'true';

        const historyRows = list.length === 0
            ? '<p style="font-size:11px;color:#94a3b8;text-align:center;padding:10px 0;">Nenhum valor guardado ou gasto na reserva ainda.</p>'
            : list.map(function (item) {
                const isDep = item.type === 'deposit';
                const color = isDep ? '#34d399' : '#f87171';
                const sign = isDep ? '+ ' : '- ';
                const label = isDep ? 'Guardado do lucro' : 'Manutenção Corretiva';
                return [
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:14px;background:#090d16;border:1px solid #1e293b;">',
                    '  <div style="min-width:0;">',
                    '    <p style="font-size:12px;font-weight:700;color:#ffffff;">' + label + '</p>',
                    '    <p style="font-size:11px;color:#94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (item.note ? item.note + ' • ' : '') + fmtDate(item.date) + '</p>',
                    '  </div>',
                    '  <div style="display:flex;align-items:center;gap:6px;shrink:0;">',
                    '    <span style="font-size:12px;font-weight:800;color:' + color + ';">' + sign + fmtBRL(item.amount) + '</span>',
                    '    <button type="button" onclick="deleteReserveItem(\'' + item.id + '\')" title="Excluir" style="background:transparent;border:none;color:#64748b;font-size:13px;font-weight:800;padding:4px 6px;cursor:pointer;">✕</button>',
                    '  </div>',
                    '</div>'
                ].join('');
            }).join('');

        card.innerHTML = [
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">',
            '  <div>',
            '    <span style="font-size:11px;font-weight:700;color:#fbbf24;text-transform:uppercase;letter-spacing:0.5px;">Reserva de Emergência</span>',
            '    <p style="font-size:22px;font-weight:900;color:' + (available >= 0 ? '#ffffff' : '#f87171') + ';margin-top:2px;">' + fmtBRL(available) + '</p>',
            '  </div>',
            '  <button type="button" onclick="openEntryModal(\'expense\', \'Manutenção Corretiva (Reserva)\')" style="padding:8px 11px;border-radius:12px;background:rgba(245,158,11,0.15);border:1px solid rgba(245,158,11,0.35);color:#fbbf24;font-size:11px;font-weight:800;cursor:pointer;">',
            '    - Usar na Corretiva',
            '  </button>',
            '</div>',
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">',
            '  <div style="border-radius:14px;background:#090d16;border:1px solid #1e293b;padding:9px 11px;">',
            '    <span style="font-size:10px;color:#94a3b8;display:block;">Total Guardado</span>',
          '    ' + fmtBRL(totalSaved) + '',
'  ',
'  ',
'    Gastos Corretivos',
'    ' + fmtBRL(totalSpent) + '',
'  ',
'',
'',
isListOpen ? 'Ocultar gastos e depósitos da reserva ▲' : 'Ver gastos e depósitos da reserva (' + list.length + ') ▼',
'',
'',
historyRows,
''
].join('');
};
window.toggleReserveHistory = function () {
const card = document.getElementById('lukasReserveSection');
if (!card) return;
const next = card.getAttribute('data-open') === 'true' ? 'false' : 'true';
card.setAttribute('data-open', next);
window.renderReserveCard();
};
window.deleteReserveItem = function (id) {
const updated = getReserveList().filter(function (item) { return item.id !== id; });
saveReserveList(updated);
window.renderReserveCard();
if (typeof showToast === 'function') showToast('Movimentação da reserva excluída.');
};
function hookApp() {
upgradeCategories();
injectReserveInputInModal();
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
// Caso 1: Gasto de Manutenção Corretiva (vai apenas para a Reserva de Emergência, sem afetar o caixa normal)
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
note: noteVal || 'Manutenção pesada'
});
saveReserveList(list);
if (typeof closeEntryModal === 'function') closeEntryModal();
window.renderReserveCard();
if (typeof showToast === 'function') showToast('Descontado da Reserva de Emergência!');
return;
}
// Executa o salvamento normal de Ganho / Gasto / KM
origSave.apply(this, arguments);
// Caso 2: Ganho com valor separado para a Reserva de Emergência
if (isNew && typeNow === 'income' && amountVal > 0 && reserveVal > 0) {
const list = getReserveList();
list.unshift({
id: 'rv_' + Date.now(),
type: 'deposit',
amount: reserveVal,
date: dateVal,
note: (catNow ? catNow + (noteVal ? ' — ' + noteVal : '') : noteVal)
});
saveReserveList(list);
window.renderReserveCard();
}
};
window.handleSaveEntry._reserveHooked = true;
}
if (typeof window.renderDashboard === 'function' && !window.renderDashboard._reserveHooked) {
const origDash = window.renderDashboard;
window.renderDashboard = function () {
origDash.apply(this, arguments);
window.renderReserveCard();
};
window.renderDashboard._reserveHooked = true;
}
window.renderReserveCard();
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', function () { setTimeout(hookApp, 120); });
} else {
setTimeout(hookApp, 120);
}
})();
