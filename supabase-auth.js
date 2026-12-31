 (function () {
    const guardStyle = document.createElement('style');
    guardStyle.id = 'lukasGuardStyle';
    guardStyle.textContent = 'body { opacity: 0 !important; pointer-events: none !important; }';
    document.head.appendChild(guardStyle);

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
            regs.forEach(function (r) { r.unregister(); });
        }).catch(function () {});
    }

    const SUPABASE_URL = 'https://bhssxxumarpeysjklnfo.supabase.co';
    const SUPABASE_KEY = 'sb_publishable_k_P-rpqR7IXXFYJQ7BC7YQ_0_cpwZKn';

    const KEYS = {
        TX: 'saldomoto_transactions_v1',
        WORK: 'lukas_work_days_v1',
        AVATAR: 'lukas_profile_avatar_v1',
        GOAL: 'lukas_daily_goal_v1',
        MGOAL: 'lukas_monthly_goal_v1',
        FUEL: 'lukas_fuel_price_per_liter_v1'
    };

    let sb = null;
    let currentUser = null;
    let isApplyingCloud = false;
    let syncTimer = null;
    let knownDbTxIds = new Set();
    let knownDbWorkDates = new Set();

    function isUUID(str) {
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));
    }

    const origSetItem = localStorage.setItem.bind(localStorage);
    const origRemoveItem = localStorage.removeItem.bind(localStorage);

    localStorage.setItem = function (key, value) {
        origSetItem(key, value);
        if (!isApplyingCloud && currentUser && Object.values(KEYS).includes(key)) {
            scheduleCloudSync();
        }
    };

    localStorage.removeItem = function (key) {
        origRemoveItem(key);
        if (!isApplyingCloud && currentUser && Object.values(KEYS).includes(key)) {
            scheduleCloudSync();
        }
    };

    function scheduleCloudSync() {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(syncLocalToCloud, 700);
    }

    function revealApp() {
        const style = document.getElementById('lukasGuardStyle');
        if (style) style.remove();
    }

    function injectLogoutButton(userEmail) {
        const settingsModal = document.getElementById('settingsModal');
        if (!settingsModal || document.getElementById('lukasLogoutBox')) return;
        const buttons = Array.from(settingsModal.querySelectorAll('button'));
        const lastBtn = buttons.at(-1);
        if (!lastBtn || !lastBtn.parentElement) return;

        const box = document.createElement('div');
        box.id = 'lukasLogoutBox';
        box.style.cssText = 'padding-top:12px;border-top:1px solid #1e293b;margin-top:10px;';

        const emailInfo = document.createElement('p');
        emailInfo.style.cssText = 'font-size:11px;color:#94a3b8;text-align:center;margin:0 0 8px;';
        emailInfo.textContent = 'Conectado: ' + userEmail;

        const logoutBtn = document.createElement('button');
        logoutBtn.type = 'button';
        logoutBtn.style.cssText = 'width:100%;padding:12px;border-radius:14px;background:#090d16;border:1px solid #334155;color:#f8fafc;font-size:13px;font-weight:700;cursor:pointer;';
        logoutBtn.textContent = 'Sair da Conta';

        logoutBtn.onclick = async function () {
            if (sb) await sb.auth.signOut();
            isApplyingCloud = true;
            Object.values(KEYS).forEach(function (k) { origRemoveItem(k); });
            isApplyingCloud = false;
            window.location.replace('./login.html');
        };

        box.appendChild(emailInfo);
        box.appendChild(logoutBtn);
        lastBtn.parentElement.appendChild(box);
    }

    async function loadCloudToLocal() {
        if (!sb || !currentUser) return;
        isApplyingCloud = true;

        try {
            const txRes = await sb.from('lancamentos').select('*').eq('user_id', currentUser.id).order('data', { ascending: false }).order('criado_em', { ascending: false });
            const workRes = await sb.from('jornadas').select('*').eq('user_id', currentUser.id);
            const cfgRes = await sb.from('configuracoes').select('*').eq('user_id', currentUser.id).maybeSingle();

            const dbTxs = Array.isArray(txRes.data) ? txRes.data : new Array();
            knownDbTxIds = new Set(dbTxs.map(function (r) { return r.id; }));
            const mappedTxs = dbTxs.map(function (r) {
                return {
                    id: r.id,
                    type: r.tipo === 'ganho' ? 'income' : (r.tipo === 'km' ? 'km' : 'expense'),
                    category: r.origem_categoria || 'Outros',
                    subcategory: r.subcategoria || '',
                    amount: Number(r.valor) || 0,
                    km: Number(r.km) || 0,
                    liters: Number(r.litros) || 0,
                    date: r.data,
                    note: r.observacao || ''
                };
            });
            origSetItem(KEYS.TX, JSON.stringify(mappedTxs));

            const dbWork = Array.isArray(workRes.data) ? workRes.data : new Array();
            knownDbWorkDates = new Set(dbWork.map(function (r) { return r.data; }));
            const mappedWork = {};
            dbWork.forEach(function (r) {
                mappedWork[r.data] = {
                    status: r.status === 'trabalhou' ? 'worked' : 'off',
                    startTime: r.hora_inicio ? String(r.hora_inicio).slice(0, 5) : '',
                    endTime: r.hora_termino ? String(r.hora_termino).slice(0, 5) : '',
                    deliveries: Number(r.entregas) || 0
                };
            });
            origSetItem(KEYS.WORK, JSON.stringify(mappedWork));

            const cfg = cfgRes.data;
            if (cfg) {
                origSetItem(KEYS.GOAL, String(cfg.meta_diaria != null ? cfg.meta_diaria : 180));
                origSetItem(KEYS.MGOAL, String(cfg.meta_mensal != null ? cfg.meta_mensal : 0));
                if (cfg.ultimo_preco_litro) origSetItem(KEYS.FUEL, String(cfg.ultimo_preco_litro));
                else origRemoveItem(KEYS.FUEL);
                if (cfg.foto_perfil) origSetItem(KEYS.AVATAR, cfg.foto_perfil);
                else origRemoveItem(KEYS.AVATAR);
            } else {
                origSetItem(KEYS.GOAL, '180');
                origSetItem(KEYS.MGOAL, '0');
                origRemoveItem(KEYS.FUEL);
                origRemoveItem(KEYS.AVATAR);
            }

            if (typeof window.init === 'function') {
                window.init();
            }
        } finally {
            isApplyingCloud = false;
        }
    }

    async function syncLocalToCloud() {
        if (!sb || !currentUser) return;

        try {
            const parsedTxs = JSON.parse(localStorage.getItem(KEYS.TX) || 'null');
            const rawTxs = Array.isArray(parsedTxs) ? parsedTxs : new Array();
            const validTxs = rawTxs.filter(function (t) { return !String(t.id || '').startsWith('ex'); });
            const currentUUIDs = new Set(validTxs.filter(function (t) { return isUUID(t.id); }).map(function (t) { return t.id; }));

            const deletedIds = Array.from(knownDbTxIds).filter(function (id) { return !currentUUIDs.has(id); });
            if (deletedIds.length > 0) {
                await sb.from('lancamentos').delete().in('id', deletedIds);
                deletedIds.forEach(function (id) { knownDbTxIds.delete(id); });
            }

            const toUpdate = validTxs.filter(function (t) { return isUUID(t.id); }).map(function (t) {
                return {
                    id: t.id,
                    user_id: currentUser.id,
                    tipo: t.type === 'income' ? 'ganho' : (t.type === 'km' ? 'km' : 'gasto'),
                    valor: Number(t.amount) || 0,
                    km: Number(t.km) || 0,
                    origem_categoria: t.category || 'Outros',
                    subcategoria: t.subcategory || null,
                    litros: Number(t.liters) || null,
                    preco_litro: (Number(t.liters) > 0 && Number(t.amount) > 0) ? Number((t.amount / t.liters).toFixed(2)) : null,
                    data: t.date,
                    observacao: t.note || null
                };
            });

            if (toUpdate.length > 0) {
                await sb.from('lancamentos').upsert(toUpdate);
            }

            const newItems = validTxs.filter(function (t) { return !isUUID(t.id); });
            if (newItems.length > 0) {
                const payload = newItems.map(function (t) {
                    return {
                        user_id: currentUser.id,
                        tipo: t.type === 'income' ? 'ganho' : (t.type === 'km' ? 'km' : 'gasto'),
                        valor: Number(t.amount) || 0,
                        km: Number(t.km) || 0,
                        origem_categoria: t.category || 'Outros',
                        subcategoria: t.subcategory || null,
                        litros: Number(t.liters) || null,
                        preco_litro: (Number(t.liters) > 0 && Number(t.amount) > 0) ? Number((t.amount / t.liters).toFixed(2)) : null,
                        data: t.date,
                        observacao: t.note || null
                    };
                });

                const resInsert = await sb.from('lancamentos').insert(payload).select();
                const inserted = resInsert.data;
                if (inserted && inserted.length === newItems.length) {
                    isApplyingCloud = true;
                    const updatedParsed = JSON.parse(localStorage.getItem(KEYS.TX) || 'null');
                    const updatedList = Array.isArray(updatedParsed) ? updatedParsed : new Array();
                    newItems.forEach(function (oldItem, idx) {
const row = inserted.at(idx);
if (row) {
knownDbTxIds.add(row.id);
const found = updatedList.find(function (x) { return x.id === oldItem.id; });
if (found) found.id = row.id;
}
});
origSetItem(KEYS.TX, JSON.stringify(updatedList));
if (typeof window.init === 'function') window.init();
isApplyingCloud = false;
}
}
const rawWork = JSON.parse(localStorage.getItem(KEYS.WORK) || '{}');
const currentDates = new Set(Object.keys(rawWork));
const deletedDates = Array.from(knownDbWorkDates).filter(function (d) { return !currentDates.has(d); });
if (deletedDates.length > 0) {
await sb.from('jornadas').delete().eq('user_id', currentUser.id).in('data', deletedDates);
deletedDates.forEach(function (d) { knownDbWorkDates.delete(d); });
}
const workRows = Object.keys(rawWork).map(function (date) {
const info = rawWork[date] || {};
const isWorked = info.status === 'worked' || info.status === 'trabalhou';
return {
user_id: currentUser.id,
data: date,
status: isWorked ? 'trabalhou' : 'folga',
hora_inicio: isWorked && (info.startTime || info.start) ? (info.startTime || info.start) : null,
hora_termino: isWorked && (info.endTime || info.end) ? (info.endTime || info.end) : null,
entregas: isWorked ? (Number(info.deliveries != null ? info.deliveries : info.entregas) || 0) : 0
};
});
if (workRows.length > 0) {
await sb.from('jornadas').upsert(workRows, { onConflict: 'user_id,data' });
workRows.forEach(function (r) { knownDbWorkDates.add(r.data); });
}
await sb.from('configuracoes').upsert({
user_id: currentUser.id,
meta_diaria: Number(localStorage.getItem(KEYS.GOAL) || 180),
meta_mensal: Number(localStorage.getItem(KEYS.MGOAL) || 0),
ultimo_preco_litro: Number(localStorage.getItem(KEYS.FUEL) || 0) || null,
foto_perfil: localStorage.getItem(KEYS.AVATAR) || null,
atualizado_em: new Date().toISOString()
}, { onConflict: 'user_id' });
} catch (err) {
console.error('Erro ao sincronizar:', err);
}
}
function initGuard() {
const script = document.createElement('script');
script.src = 'jsdelivr.net';
script.onload = async function () {
try {
sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const resSession = await sb.auth.getSession();
const session = resSession.data ? resSession.data.session : null;
if (!session || !session.user) {
window.location.replace('./login.html');
return;
}
currentUser = session.user;
injectLogoutButton(currentUser.email);
await loadCloudToLocal();
revealApp();
} catch (e) {
window.location.replace('./login.html');
}
};
script.onerror = function () {
window.location.replace('./login.html');
};
document.head.appendChild(script);
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', initGuard);
} else {
initGuard();
}
})();
