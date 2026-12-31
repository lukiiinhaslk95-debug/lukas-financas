 (function () {
    const VEH_KEY = 'lukas_vehicle_config_v1';
    const FUEL_KEY = 'lukas_fuel_price_per_liter_v1';
    const SB_URL = ['https:/', 'bhssxxumarpeysjklnfo' + '.supabase.co'].join('/');
    const SB_KEY = 'sb_publishable_k_P-rpqR7IXXFYJQ7BC7YQ_0_cpwZKn';

    let sbClient = null;
    let currentUserId = null;

    function getDefaultVehicle() {
        return {
            name: 'AZ160',
            type: 'combustao',
            ownership: 'alugada',
            odometer: 0,
            kmPerLiter: 31.5,
            tankLiters: 13,
            oilInterval: 1000,
            lastOilKm: 0
        };
    }

    function getVehicle() {
        try {
            const raw = JSON.parse(localStorage.getItem(VEH_KEY) || 'null');
            return raw && typeof raw === 'object' ? Object.assign(getDefaultVehicle(), raw) : getDefaultVehicle();
        } catch (e) {
            return getDefaultVehicle();
        }
    }

    function getOwnershipLabel(ownership) {
        if (ownership === 'financiada') return 'Parcela da Moto';
        if (ownership === 'propria') return 'Documentação / IPVA';
        return 'Aluguel da Moto';
    }

    function getOwnershipShort(ownership) {
        if (ownership === 'financiada') return 'Financiada';
        if (ownership === 'propria') return 'Própria';
        return 'Alugada';
    }

    function fmtNum(val) {
        return (Number(val) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    }

    function saveVehicle(data, skipCloud) {
        const clean = Object.assign(getDefaultVehicle(), data);
        localStorage.setItem(VEH_KEY, JSON.stringify(clean));
        applyVehicleAdaptations(clean);
        renderVehicleBanner();
        updateFuelEstimateBoxes();
        updateDisplayedRentLabels(clean);
        if (!skipCloud) pushVehicleToCloud(clean);
    }

    async function initCloudVehicle() {
        if (!window.supabase || typeof window.supabase.createClient !== 'function') {
            setTimeout(initCloudVehicle, 500);
            return;
        }
        try {
            sbClient = window.supabase.createClient(SB_URL, SB_KEY);
            const res = await sbClient.auth.getSession();
            if (res && res.data && res.data.session && res.data.session.user) {
                currentUserId = res.data.session.user.id;
                const cfg = await sbClient.from('configuracoes').select('veiculo').eq('user_id', currentUserId).maybeSingle();
                if (cfg && cfg.data && cfg.data.veiculo) {
                    saveVehicle(cfg.data.veiculo, true);
                    populateSettingsForm();
                }
            }
        } catch (e) {}
    }

    async function pushVehicleToCloud(veh) {
        if (!sbClient || !currentUserId) return;
        try {
            await sbClient.from('configuracoes').upsert({
                user_id: currentUserId,
                veiculo: veh,
                atualizado_em: new Date().toISOString()
            }, { onConflict: 'user_id' });
        } catch (e) {}
    }

    function applyVehicleAdaptations(veh) {
        if (typeof CATEGORIES !== 'undefined' && Array.isArray(CATEGORIES.expense)) {
            const fuelCat = CATEGORIES.expense.find(function (c) { return c.id === 'Combustível'; });
            if (fuelCat) {
                fuelCat.label = veh.type === 'eletrica' ? 'Recarga / Energia' : 'Combustível';
            }
            const rentCat = CATEGORIES.expense.find(function (c) { return c.id === 'Aluguel da Moto'; });
            if (rentCat) {
                rentCat.label = getOwnershipLabel(veh.ownership);
            }
        }
    }

    function updateDisplayedRentLabels(veh) {
        const targetLabel = getOwnershipLabel(veh.ownership);
        const candidates = document.querySelectorAll('p, span, div, h3, h4');
        candidates.forEach(function (node) {
            if (node.children.length > 0) return;
            const txt = (node.textContent || '').trim();
            if (txt === 'Aluguel da Moto' || txt === 'Parcela da Moto' || txt === 'Documentação / IPVA') {
                if (txt !== targetLabel) node.textContent = targetLabel;
            }
        });
    }

    function updateFuelEstimateBoxes() {
        const v = getVehicle();
        const candidates = document.querySelectorAll('p, div, span');
        candidates.forEach(function (node) {
            if (node.children.length > 0) return;
            const txt = node.textContent || '';
            const isTarget = node.getAttribute('data-lukas-est') === 'true' || txt.indexOf('Estimativa pela média informada') !== -1 || txt.indexOf('Modo Moto Elétrica (') !== -1;
            if (!isTarget) return;

            node.setAttribute('data-lukas-est', 'true');

            let drivenKm = 0;
            const matchKm = txt.match(/para\s+([\d.,]+)\s*km/i) || txt.match(/:\s*([\d.,]+)\s*km\s+rodados/i);
            if (matchKm && matchKm.at(1)) {
                drivenKm = parseFloat(matchKm.at(1).replace(/\./g, '').replace(',', '.')) || 0;
            }

            if (v.type === 'eletrica') {
                node.textContent = 'Modo Moto Elétrica (' + v.name + '): ' + fmtNum(drivenKm) + ' km rodados no período. Sem consumo de combustível; recargas ficam separadas.';
                return;
            }

            const kml = Number(v.kmPerLiter) > 0 ? Number(v.kmPerLiter) : 31.5;
            const tank = Number(v.tankLiters) > 0 ? Number(v.tankLiters) : 13;
            const estLiters = drivenKm / kml;
            const fullRange = tank * kml;

            node.textContent = 'Estimativa pela média informada da ' + v.name + ' (' + fmtNum(kml) + ' km/L): ' + fmtNum(estLiters) + ' L para ' + fmtNum(drivenKm) + ' km. Tanque de ' + fmtNum(tank) + ' L: cerca de ' + fmtNum(fullRange) + ' km cheio. O consumo real varia conforme o uso; abastecimentos ficam separados.';
        });
    }

    function cleanSettingsUI() {
        const modal = document.getElementById('settingsModal');
        if (!modal) return;

        modal.querySelectorAll('button').forEach(function (btn) {
            const txt = (btn.textContent || '').trim();
            if (
                txt.indexOf('Fazer Backup (JSON)') !== -1 ||
                txt.indexOf('Restaurar Backup (JSON)') !== -1 ||
                txt.indexOf('Restaurar Dados de Exemplo') !== -1
            ) {
                btn.style.display = 'none';
            }
        });

        modal.querySelectorAll('p').forEach(function (p) {
            const txt = (p.textContent || '').trim();
            if (
                txt.indexOf('Backup JSON') !== -1 ||
                txt.indexOf('salvos automaticamente neste aparelho') !== -1
            ) {
                p.style.display = 'none';
            }
        });
    }

    function el(tag, css, text) {
        const n = document.createElement(tag);
        if (css) n.style.cssText = css;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function closeSettingsAndGoHome() {
        if (typeof closeSettingsModal === 'function') {
            closeSettingsModal();
        } else {
            const modal = document.getElementById('settingsModal');
            if (modal) modal.classList.add('hidden');
        }
    }

    function injectSettingsSection() {
        cleanSettingsUI();
        const modal = document.getElementById('settingsModal');
        if (!modal || document.getElementById('lukasVehicleSettings')) return;

        const container = modal.querySelector('.space-y-2\\.5') || modal.querySelector('form') || modal.lastElementChild;
        if (!container) return;

        const box = el('div', 'padding-top:12px;border-top:1px solid #1e293b;margin-top:10px;');
        box.id = 'lukasVehicleSettings';

        const title = el('p', 'font-size:12px;font-weight:800;color:#fbbf24;text-transform:uppercase;letter-spacing:0.5px;margin:0 0 10px;', 'Meu Veículo');

        const gridType = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#090d16;padding:4px;border-radius:12px;border:1px solid #1e293b;margin-bottom:8px;');
        const btnComb = el('button', 'border:none;border-radius:9px;padding:8px;font-size:12px;font-weight:800;cursor:pointer;', 'Combustão');
        btnComb.type = 'button';
        const btnElec = el('button', 'border:none;border-radius:9px;padding:8px;font-size:12px;font-weight:700;cursor:pointer;', 'Moto Elétrica');
        btnElec.type = 'button';
        gridType.appendChild(btnComb);
        gridType.appendChild(btnElec);

        const lblOwn = el('label', 'display:block;font-size:11px;color:#94a3b8;margin-bottom:4px;', 'Situação da Moto');
        const gridOwn = el('div', 'display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:#090d16;padding:4px;border-radius:12px;border:1px solid #1e293b;margin-bottom:10px;');
        const btnOwnRent = el('button', 'border:none;border-radius:9px;padding:7px 4px;font-size:11px;font-weight:800;cursor:pointer;', 'Alugada');
        btnOwnRent.type = 'button';
        const btnOwnFin = el('button', 'border:none;border-radius:9px;padding:7px 4px;font-size:11px;font-weight:700;cursor:pointer;', 'Financiada');
        btnOwnFin.type = 'button';
        const btnOwnProp = el('button', 'border:none;border-radius:9px;padding:7px 4px;font-size:11px;font-weight:700;cursor:pointer;', 'Própria');
        btnOwnProp.type = 'button';
        gridOwn.appendChild(btnOwnRent);
        gridOwn.appendChild(btnOwnFin);
        gridOwn.appendChild(btnOwnProp);

        function createField(labelText, inputId, type, placeholder, step) {
            const wrap = el('div', 'margin-bottom:8px;');
            const lbl = el('label', 'display:block;font-size:11px;color:#94a3b8;margin-bottom:4px;', labelText);
            lbl.setAttribute('for', inputId);
         const inp = el('input', 'width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:11px;padding:9px 12px;font-size:13px;color:#ffffff;outline:none;');
inp.id = inputId;
inp.type = type;
if (placeholder) inp.placeholder = placeholder;
if (step) inp.step = step;
wrap.appendChild(lbl);
wrap.appendChild(inp);
return wrap;
}
const fName = createField('Modelo da Moto', 'vehNameInput', 'text', 'Ex: CG 160, Factor 150, AZ160');
const fOdo = createField('KM Atual do Painel', 'vehOdoInput', 'number', 'Ex: 25400', '1');
const fuelGrid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:8px;');
fuelGrid.appendChild(createField('Consumo Médio (km/L)', 'vehConsInput', 'number', '31.5', '0.1'));
fuelGrid.appendChild(createField('Tanque Cheio (Litros)', 'vehTankInput', 'number', '13', '0.5'));
const oilWrap = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:8px;');
oilWrap.appendChild(createField('Troca Óleo a cada (km)', 'vehOilIntInput', 'number', '1000', '100'));
oilWrap.appendChild(createField('KM da Última Troca', 'vehLastOilInput', 'number', '25000', '1'));
const btnRow = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;');
const saveBtn = el('button', 'border:none;border-radius:12px;padding:10px;font-size:12px;font-weight:800;background:#10b981;color:#052e16;cursor:pointer;', 'Salvar Moto');
saveBtn.type = 'button';
const resetOilBtn = el('button', 'border:1px solid rgba(245,158,11,0.4);border-radius:12px;padding:10px;font-size:11px;font-weight:800;background:rgba(245,158,11,0.14);color:#fbbf24;cursor:pointer;', 'Troquei o Óleo Hoje');
resetOilBtn.type = 'button';
btnRow.appendChild(saveBtn);
btnRow.appendChild(resetOilBtn);
box.appendChild(title);
box.appendChild(gridType);
box.appendChild(lblOwn);
box.appendChild(gridOwn);
box.appendChild(fName);
box.appendChild(fOdo);
box.appendChild(fuelGrid);
box.appendChild(oilWrap);
box.appendChild(btnRow);
const logoutBox = document.getElementById('lukasLogoutBox');
if (logoutBox && logoutBox.parentElement === container) {
container.insertBefore(box, logoutBox);
} else {
container.appendChild(box);
}
let tempType = getVehicle().type;
let tempOwnership = getVehicle().ownership;
function updateTypeUI(t) {
tempType = t;
const isElec = t === 'eletrica';
btnComb.style.background = !isElec ? '#f59e0b' : 'transparent';
btnComb.style.color = !isElec ? '#090d16' : '#94a3b8';
btnElec.style.background = isElec ? '#38bdf8' : 'transparent';
btnElec.style.color = isElec ? '#090d16' : '#94a3b8';
fuelGrid.style.display = isElec ? 'none' : 'grid';
oilWrap.style.display = isElec ? 'none' : 'grid';
resetOilBtn.style.display = isElec ? 'none' : 'block';
saveBtn.style.gridColumn = isElec ? 'span 2' : 'span 1';
}
function updateOwnershipUI(own) {
tempOwnership = own || 'alugada';
const opts = Array.of(
{ id: 'alugada', btn: btnOwnRent, color: '#a78bfa' },
{ id: 'financiada', btn: btnOwnFin, color: '#fbbf24' },
{ id: 'propria', btn: btnOwnProp, color: '#34d399' }
);
opts.forEach(function (item) {
const active = tempOwnership === item.id;
item.btn.style.background = active ? item.color : 'transparent';
item.btn.style.color = active ? '#090d16' : '#94a3b8';
item.btn.style.fontWeight = active ? '800' : '700';
});
}
btnComb.onclick = function () { updateTypeUI('combustao'); };
btnElec.onclick = function () { updateTypeUI('eletrica'); };
btnOwnRent.onclick = function () { updateOwnershipUI('alugada'); };
btnOwnFin.onclick = function () { updateOwnershipUI('financiada'); };
btnOwnProp.onclick = function () { updateOwnershipUI('propria'); };
saveBtn.onclick = function () {
const odoVal = Number(document.getElementById('vehOdoInput').value) || 0;
const lastOilVal = Number(document.getElementById('vehLastOilInput').value) || 0;
saveVehicle({
name: document.getElementById('vehNameInput').value.trim() || 'Minha Moto',
type: tempType,
ownership: tempOwnership,
odometer: odoVal,
kmPerLiter: Number(document.getElementById('vehConsInput').value) || 31.5,
tankLiters: Number(document.getElementById('vehTankInput').value) || 13,
oilInterval: Number(document.getElementById('vehOilIntInput').value) || 1000,
lastOilKm: lastOilVal > 0 ? lastOilVal : odoVal
});
closeSettingsAndGoHome();
if (typeof showToast === 'function') showToast('Configuração da moto salva!');
};
resetOilBtn.onclick = function () {
const odoNow = Number(document.getElementById('vehOdoInput').value) || getVehicle().odometer;
document.getElementById('vehLastOilInput').value = odoNow;
const current = getVehicle();
current.odometer = odoNow;
current.lastOilKm = odoNow;
saveVehicle(current);
closeSettingsAndGoHome();
if (typeof showToast === 'function') showToast('Troca de óleo zerada no KM ' + odoNow + '!');
};
window._updateVehTypeUI = updateTypeUI;
window._updateVehOwnershipUI = updateOwnershipUI;
populateSettingsForm();
}
function populateSettingsForm() {
const v = getVehicle();
const n = document.getElementById('vehNameInput');
if (!n) return;
n.value = v.name || '';
document.getElementById('vehOdoInput').value = v.odometer || 0;
document.getElementById('vehConsInput').value = v.kmPerLiter || 31.5;
document.getElementById('vehTankInput').value = v.tankLiters || 13;
document.getElementById('vehOilIntInput').value = v.oilInterval || 1000;
document.getElementById('vehLastOilInput').value = v.lastOilKm || 0;
if (typeof window._updateVehTypeUI === 'function') window._updateVehTypeUI(v.type);
if (typeof window._updateVehOwnershipUI === 'function') window._updateVehOwnershipUI(v.ownership);
}
function renderVehicleBanner() {
const balanceCard = document.getElementById('balanceCard');
if (!balanceCard || !balanceCard.parentElement) return;
let card = document.getElementById('lukasVehicleBanner');
if (!card) {
card = el('div', 'border-radius:20px;background:#111827;border:1px solid #1e293b;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;');
card.id = 'lukasVehicleBanner';
balanceCard.parentElement.insertBefore(card, balanceCard.nextSibling);
}
const v = getVehicle();
const fuelPrice = Number(localStorage.getItem(FUEL_KEY) || 0);
const costPerKm = (v.type === 'combustao' && fuelPrice > 0 && v.kmPerLiter > 0)
? (fuelPrice / v.kmPerLiter).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) + '/km'
: (v.type === 'eletrica' ? '100% Elétrica' : fmtNum(v.kmPerLiter) + ' km/L');
card.innerHTML = '';
const left = el('div', 'min-width:0;');
const top = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;');
top.appendChild(el('span', 'font-size:13px;font-weight:800;color:#ffffff;', v.name));
top.appendChild(el('span', 'font-size:10px;font-weight:700;padding:2px 7px;border-radius:8px;background:rgba(167,139,250,0.15);color:#c4b5fd;', getOwnershipShort(v.ownership)));
top.appendChild(el('span', 'font-size:10px;font-weight:700;padding:2px 7px;border-radius:8px;background:rgba(56,189,248,0.15);color:#7dd3fc;', costPerKm));
left.appendChild(top);
left.appendChild(el('p', 'font-size:11px;color:#94a3b8;margin:2px 0 0;', 'Painel: ' + Number(v.odometer || 0).toLocaleString('pt-BR') + ' km'));
card.appendChild(left);
if (v.type === 'combustao') {
const driven = Math.max(0, (Number(v.odometer) || 0) - (Number(v.lastOilKm) || 0));
const interval = Number(v.oilInterval) || 1000;
const remaining = interval - driven;
let badgeBg = 'rgba(16,185,129,0.15)';
let badgeColor = '#34d399';
let statusText = 'Óleo: faltam ' + remaining + ' km';
if (remaining <= 0) {
badgeBg = 'rgba(244,63,94,0.18)';
badgeColor = '#fda4af';
statusText = 'Trocar Óleo (' + Math.abs(remaining) + ' km atrasado)';
} else if (remaining <= 150) {
badgeBg = 'rgba(245,158,11,0.18)';
badgeColor = '#fbbf24';
statusText = 'Óleo: faltam ' + remaining + ' km';
}
const right = el('div', 'display:flex;align-items:center;gap:6px;');
right.appendChild(el('span', 'font-size:11px;font-weight:800;padding:5px 9px;border-radius:10px;background:' + badgeBg + ';color:' + badgeColor + ';', statusText));
if (remaining <= 150) {
const quickBtn = el('button', 'border:none;border-radius:9px;padding:5px 8px;font-size:10px;font-weight:800;background:#10b981;color:#052e16;cursor:pointer;', 'Já troquei');
quickBtn.type = 'button';
quickBtn.onclick = function () {
const cur = getVehicle();
cur.lastOilKm = cur.odometer;
saveVehicle(cur);
populateSettingsForm();
if (typeof showToast === 'function') showToast('Troca de óleo registrada!');
};
right.appendChild(quickBtn);
}
card.appendChild(right);
}
}
function hookVehicle() {
const v = getVehicle();
applyVehicleAdaptations(v);
injectSettingsSection();
renderVehicleBanner();
updateFuelEstimateBoxes();
updateDisplayedRentLabels(v);
initCloudVehicle();
if (typeof window.openSettingsModal === 'function' && !window.openSettingsModal._vehHooked) {
const origSettings = window.openSettingsModal;
window.openSettingsModal = function () {
injectSettingsSection();
populateSettingsForm();
origSettings.apply(this, arguments);
};
window.openSettingsModal._vehHooked = true;
}
if (typeof window.openEntryModal === 'function' && !window.openEntryModal._vehHooked) {
const origEntry = window.openEntryModal;
window.openEntryModal = function () {
applyVehicleAdaptations(getVehicle());
origEntry.apply(this, arguments);
};
window.openEntryModal._vehHooked = true;
}
if (typeof window.setFormType === 'function' && !window.setFormType._vehHooked) {
const origType = window.setFormType;
window.setFormType = function () {
applyVehicleAdaptations(getVehicle());
origType.apply(this, arguments);
};
window.setFormType._vehHooked = true;
}
if (typeof window.handleSaveEntry === 'function' && !window.handleSaveEntry._vehHooked) {
const origSave = window.handleSaveEntry;
window.handleSaveEntry = function (e) {
const isNew = typeof editingId === 'undefined' || !editingId;
const kmInput = document.getElementById('entryKm');
const addedKm = isNew && kmInput ? (parseFloat(kmInput.value) || 0) : 0;
origSave.apply(this, arguments);
if (addedKm > 0) {
const cur = getVehicle();
cur.odometer = Number(((Number(cur.odometer) || 0) + addedKm).toFixed(1));
saveVehicle(cur);
populateSettingsForm();
}
};
window.handleSaveEntry._vehHooked = true;
}
if (typeof window.renderAll === 'function' && !window.renderAll._vehHooked) {
const origAll = window.renderAll;
window.renderAll = function () {
const cur = getVehicle();
applyVehicleAdaptations(cur);
origAll.apply(this, arguments);
renderVehicleBanner();
updateFuelEstimateBoxes();
updateDisplayedRentLabels(cur);
};
window.renderAll._vehHooked = true;
}
if (typeof window.renderDashboard === 'function' && !window.renderDashboard._vehHooked) {
const origDash = window.renderDashboard;
window.renderDashboard = function () {
const cur = getVehicle();
applyVehicleAdaptations(cur);
origDash.apply(this, arguments);
renderVehicleBanner();
updateFuelEstimateBoxes();
updateDisplayedRentLabels(cur);
};
window.renderDashboard._vehHooked = true;
}
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', function () { setTimeout(hookVehicle, 180); });
} else {
setTimeout(hookVehicle, 180);
}
})();
