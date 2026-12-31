 (function () {
    const guard = document.createElement('style');
    guard.id = 'lukasGuardStyle';
    guard.textContent = 'body { opacity: 0 !important; pointer-events: none !important; }';
    document.head.appendChild(guard);

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function (r) { r.forEach(function (w) { w.unregister(); }); }).catch(function () {});
    }

    const SB_URL = ['https:/', 'bhssxxumarpeysjklnfo.supabase.co'].join('/');
    const SB_KEY = 'sb_publishable_k_P-rpqR7IXXFYJQ7BC7YQ_0_cpwZKn';
    const SDK_SRC = ['https:/', 'cdn.jsdelivr.net', 'npm', '@supabase', 'supabase-js@2'].join('/');

    // Tempo limite fora ou sem mexer no app (5 minutos = 300000 ms)
    const TIMEOUT_MS = 5 * 60 * 1000;
    const LAST_ACTIVE_KEY = 'lukas_last_active_at';

    const KEYS = {
        TX: 'saldomoto_transactions_v1',
        WORK: 'lukas_work_days_v1',
        AVATAR: 'lukas_profile_avatar_v1',
        GOAL: 'lukas_daily_goal_v1',
        MGOAL: 'lukas_monthly_goal_v1',
        FUEL: 'lukas_fuel_price_per_liter_v1'
    };

    let sb = null;
    let user = null;
    let syncing = false;
    let isLoggingOut = false;
    let timer = null;
    let idleTimer = null;
    let dbTxIds = new Set();
    let dbWorkDates = new Set();

    const isUUID = function (s) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || '')); };
    const origSet = localStorage.setItem.bind(localStorage);
    const origDel = localStorage.removeItem.bind(localStorage);

    localStorage.setItem = function (k, v) {
        origSet(k, v);
        if (!syncing && user && Object.values(KEYS).includes(k)) {
            clearTimeout(timer);
            timer = setTimeout(pushCloud, 700);
        }
    };

    localStorage.removeItem = function (k) {
        origDel(k);
        if (!syncing && user && Object.values(KEYS).includes(k)) {
            clearTimeout(timer);
            timer = setTimeout(pushCloud, 700);
        }
    };

    function markActivity() {
        if (!user || isLoggingOut) return;
        origSet(LAST_ACTIVE_KEY, String(Date.now()));
        clearTimeout(idleTimer);
        idleTimer = setTimeout(function () {
            saveAndLogout();
        }, TIMEOUT_MS);
    }

    function isSessionExpired() {
        const last = Number(localStorage.getItem(LAST_ACTIVE_KEY) || 0);
        return last > 0 && (Date.now() - last) >= TIMEOUT_MS;
    }

    async function saveAndLogout() {
        if (isLoggingOut) return;
        isLoggingOut = true;
        clearTimeout(timer);
        clearTimeout(idleTimer);

        try {
            if (sb && user) {
                await pushCloud();
                await sb.auth.signOut();
            }
        } catch (e) {
            console.error(e);
        } finally {
            syncing = true;
            Object.values(KEYS).forEach(function (k) { origDel(k); });
            origDel(LAST_ACTIVE_KEY);
            syncing = false;
            window.location.replace('./login.html');
        }
    }

    function setupAutoLogoutListeners() {
        ['click', 'touchstart', 'keydown', 'scroll'].forEach(function (evt) {
            window.addEventListener(evt, markActivity, { passive: true });
        });

        document.addEventListener('visibilitychange', function () {
            if (!user || isLoggingOut) return;
            if (document.visibilityState === 'hidden') {
                origSet(LAST_ACTIVE_KEY, String(Date.now()));
                clearTimeout(timer);
                pushCloud();
            } else if (document.visibilityState === 'visible') {
                if (isSessionExpired()) {
                    saveAndLogout();
                } else {
                    markActivity();
                }
            }
        });

        window.addEventListener('pagehide', function () {
            if (!user || isLoggingOut) return;
            origSet(LAST_ACTIVE_KEY, String(Date.now()));
            clearTimeout(timer);
            pushCloud();
        });

        markActivity();
    }

    function addLogout(email) {
        const modal = document.getElementById('settingsModal');
        if (!modal || document.getElementById('lukasLogoutBox')) return;
        const btns = Array.from(modal.querySelectorAll('button'));
        const last = btns.at(-1);
        if (!last || !last.parentElement) return;

        const box = document.createElement('div');
        box.id = 'lukasLogoutBox';
        box.style.cssText = 'padding-top:12px;border-top:1px solid #1e293b;margin-top:10px;';

        const p = document.createElement('p');
        p.style.cssText = 'font-size:11px;color:#94a3b8;text-align:center;margin:0 0 8px;';
        p.textContent = 'Conta: ' + email;

        const b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = 'width:100%;padding:12px;border-radius:14px;background:#090d16;border:1px solid #334155;color:#f8fafc;font-size:13px;font-weight:700;cursor:pointer;';
        b.textContent = 'Salvar e Sair da Conta';
        b.onclick = function () {
            b.disabled = true;
            b.textContent = 'Salvando dados...';
            saveAndLogout();
        };

        box.appendChild(p);
        box.appendChild(b);
        last.parentElement.appendChild(box);
    }

    function hasLocalData() {
        try {
            const rawTxs = JSON.parse(localStorage.getItem(KEYS.TX) || '[]');
            const realTxs = Array.isArray(rawTxs) ? rawTxs.filter(function (t) { return !String(t.id || '').startsWith('ex'); }) : [];
            const rawWork = JSON.parse(localStorage.getItem(KEYS.WORK) || '{}');
            const hasWork = rawWork && typeof rawWork === 'object' && Object.keys(rawWork).length > 0;
            return realTxs.length > 0 || hasWork;
        } catch (e) {
            return false;
        }
    }

    async function pullCloud() {
        syncing = true;
        try {
            const txRes = await sb.from('lancamentos').select('*').eq('user_id', user.id).order('data', { ascending: false }).order('criado_em', { ascending: false });
            const wkRes = await sb.from('jornadas').select('*').eq('user_id', user.id);
            const cfRes = await sb.from('configuracoes').select('*').eq('user_id', user.id).maybeSingle();

            const txs = Array.isArray(txRes.data) ? txRes.data : [];
            const wks = Array.isArray(wkRes.data) ? wkRes.data : [];
            const cfg = cfRes.data;

            if (txs.length === 0 && wks.length === 0 && !cfg && hasLocalData()) {
                syncing = false;
                await pushCloud();
                if (typeof window.init === 'function') window.init();
                return;
            }

            dbTxIds = new Set(txs.map(function (r) { return r.id; }));
            origSet(KEYS.TX, JSON.stringify(txs.map(function (r) {
                return { id: r.id, type: r.tipo === 'ganho' ? 'income' : (r.tipo === 'km' ? 'km' : 'expense'), category: r.origem_categoria || 'Outros', subcategory: r.subcategoria || '', amount: Number(r.valor) || 0, km: Number(r.km) || 0, liters: Number(r.litros) || 0, date: r.data, note: r.observacao || '' };
            })));

            dbWorkDates = new Set(wks.map(function (r) { return r.data; }));
            const wkObj = {};
            wks.forEach(function (r) {
                wkObj[r.data] = { status: r.status === 'trabalhou' ? 'worked' : 'off', startTime: r.hora_inicio ? String(r.hora_inicio).slice(0, 5) : '', endTime: r.hora_termino ? String(r.hora_termino).slice(0, 5) : '', deliveries: Number(r.entregas) || 0 };
            });
            origSet(KEYS.WORK, JSON.stringify(wkObj));

            origSet(KEYS.GOAL, String(cfg && cfg.meta_diaria != null ? cfg.meta_diaria : 180));
            origSet(KEYS.MGOAL, String(cfg && cfg.meta_mensal != null ? cfg.meta_mensal : 0));
            if (cfg && cfg.ultimo_preco_litro) origSet(KEYS.FUEL, String(cfg.ultimo_preco_litro)); else origDel(KEYS.FUEL);
            if (cfg && cfg.foto_perfil) origSet(KEYS.AVATAR, cfg.foto_perfil); else origDel(KEYS.AVATAR);

            if (typeof window.init === 'function') window.init();
        } finally {
            syncing = false;
        }
    }

    async function pushCloud() {
        if (!sb || !user) return;
        try {
            const rawTxs = JSON.parse(localStorage.getItem(KEYS.TX) || '[]');
            const validTxs = Array.isArray(rawTxs) ? rawTxs.filter(function (t) { return !String(t.id || '').startsWith('ex'); }) : [];
            const uuids = new Set(validTxs.filter(function (t) { return isUUID(t.id); }).map(function (t) { return t.id; }));

            const delIds = Array.from(dbTxIds).filter(function (id) { return !uuids.has(id); });
            if (delIds.length) { await sb.from('lancamentos').delete().in('id', delIds); delIds.forEach(function (id) { dbTxIds.delete(id); }); }

            const upd = validTxs.filter(function (t) { return isUUID(t.id); }).map(function (t) {
                return { id: t.id, user_id: user.id, tipo: t.type === 'income' ? 'ganho' : (t.type === 'km' ? 'km' : 'gasto'), valor: Number(t.amount) || 0, km: Number(t.km) || 0, origem_categoria: t.category || 'Outros', subcategoria: t.subcategory || null, litros: Number(t.liters) || null, preco_litro: (Number(t.liters) > 0 && Number(t.amount) > 0) ? Number((t.amount / t.liters).toFixed(2)) : null, data: t.date, observacao: t.note || null };
            });
            if (upd.length) await sb.from('lancamentos').upsert(upd);

            const news = validTxs.filter(function (t) { return !isUUID(t.id); });
            if (news.length) {
                const ins = await sb.from('lancamentos').insert(news.map(function (t) {
 return { user_id: user.id, tipo: t.type === 'income' ? 'ganho' : (t.type === 'km' ? 'km' : 'gasto'), valor: Number(t.amount) || 0, km: Number(t.km) || 0, origem_categoria: t.category || 'Outros', subcategoria: t.subcategory || null, litros: Number(t.liters) || null, preco_litro: (Number(t.liters) > 0 && Number(t.amount) > 0) ? Number((t.amount / t.liters).toFixed(2)) : null, data: t.date, observacao: t.note || null };
})).select();
if (ins.data && ins.data.length === news.length) {
syncing = true;
const cur = JSON.parse(localStorage.getItem(KEYS.TX) || '[]');
news.forEach(function (o, i) { const row = ins.data.at(i); if (row) { dbTxIds.add(row.id); const f = cur.find(function (x) { return x.id === o.id; }); if (f) f.id = row.id; } });
origSet(KEYS.TX, JSON.stringify(cur));
if (typeof window.init === 'function') window.init();
syncing = false;
}
}
const rawW = JSON.parse(localStorage.getItem(KEYS.WORK) || '{}');
const delW = Array.from(dbWorkDates).filter(function (d) { return !Object.prototype.hasOwnProperty.call(rawW, d); });
if (delW.length) { await sb.from('jornadas').delete().eq('user_id', user.id).in('data', delW); delW.forEach(function (d) { dbWorkDates.delete(d); }); }
const wRows = Object.keys(rawW).map(function (d) {
const inf = rawW[d] || {};
const ok = inf.status === 'worked' || inf.status === 'trabalhou';
return { user_id: user.id, data: d, status: ok ? 'trabalhou' : 'folga', hora_inicio: ok && (inf.startTime || inf.start) ? (inf.startTime || inf.start) : null, hora_termino: ok && (inf.endTime || inf.end) ? (inf.endTime || inf.end) : null, entregas: ok ? (Number(inf.deliveries != null ? inf.deliveries : inf.entregas) || 0) : 0 };
});
if (wRows.length) { await sb.from('jornadas').upsert(wRows, { onConflict: 'user_id,data' }); wRows.forEach(function (r) { dbWorkDates.add(r.data); }); }
await sb.from('configuracoes').upsert({ user_id: user.id, meta_diaria: Number(localStorage.getItem(KEYS.GOAL) || 180), meta_mensal: Number(localStorage.getItem(KEYS.MGOAL) || 0), ultimo_preco_litro: Number(localStorage.getItem(KEYS.FUEL) || 0) || null, foto_perfil: localStorage.getItem(KEYS.AVATAR) || null, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id' });
} catch (e) { console.error(e); }
}
const sdk = document.createElement('script');
sdk.src = SDK_SRC;
sdk.onload = async function () {
try {
sb = window.supabase.createClient(SB_URL, SB_KEY);
const res = await sb.auth.getSession();
if (!res.data || !res.data.session || !res.data.session.user) {
origDel(LAST_ACTIVE_KEY);
window.location.replace('./login.html');
return;
}
user = res.data.session.user;
if (isSessionExpired()) {
await saveAndLogout();
return;
}
addLogout(user.email);
await pullCloud();
setupAutoLogoutListeners();
const g = document.getElementById('lukasGuardStyle');
if (g) g.remove();
} catch (e) {
window.location.replace('./login.html');
}
};
sdk.onerror = function () { window.location.replace('./login.html'); };
document.head.appendChild(sdk);
})();
