 (function () {
    const SUPABASE_URL = 'https://supabase.co';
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
    let authMode = 'login';
    let isApplyingCloud = false;
    let syncTimer = null;
    let knownDbTxIds = new Set();
    let knownDbWorkDates = new Set();

    function isUUID(str) {
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));
    }

    // Atualiza o cache do PWA automaticamente se houver versão nova
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
            regs.forEach(function (r) { r.update(); });
        }).catch(function () {});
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

    function setAppVisibility(showApp) {
        const appRoot = document.querySelector('.max-w-lg');
        const floatingBtns = document.querySelector('.fixed.bottom-5');
        const authScreen = document.getElementById('lukasAuthScreen');

        if (appRoot) appRoot.style.display = showApp ? '' : 'none';
        if (floatingBtns) floatingBtns.style.display = showApp ? '' : 'none';
        if (authScreen) authScreen.style.display = showApp ? 'none' : 'flex';
    }

    function injectStylesAndAuthUI() {
        if (!document.getElementById('lukasAuthStyles')) {
            const style = document.createElement('style');
            style.id = 'lukasAuthStyles';
            style.textContent = `
                #lukasAuthScreen {
                    position: fixed;
                    inset: 0;
                    z-index: 99999;
                    background: radial-gradient(circle at top, #172033 0%, #0b0f19 65%);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 20px;
                    font-family: system-ui, -apple-system, sans-serif;
                    overflow-y: auto;
                }
                .lk-card {
                    width: 100%;
                    max-width: 390px;
                    background: #111827;
                    border: 1px solid #1e293b;
                    border-radius: 26px;
                    padding: 28px 24px;
                    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.75);
                }
                .lk-logo {
                    width: 58px;
                    height: 58px;
                    margin: 0 auto 14px;
                    border-radius: 18px;
                    background: linear-gradient(135deg, rgba(245, 158, 11, 0.22), rgba(245, 158, 11, 0.06));
                    border: 1px solid rgba(245, 158, 11, 0.4);
                    color: #fbbf24;
                    font-size: 26px;
                    font-weight: 900;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .lk-title {
                    margin: 0;
                    font-size: 22px;
                    font-weight: 800;
                    color: #ffffff;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                }
                .lk-badge {
                    font-size: 11px;
                    font-weight: 800;
                    padding: 3px 8px;
                    border-radius: 8px;
                    background: rgba(245, 158, 11, 0.18);
                    color: #fbbf24;
                    letter-spacing: 0.5px;
                }
                .lk-subtitle {
                    margin: 8px 0 22px;
                    font-size: 13px;
                    line-height: 1.45;
                    color: #94a3b8;
                    text-align: center;
                }
                .lk-tabs {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 6px;
                    background: #090d16;
                    border: 1px solid #1e293b;
                    padding: 5px;
                    border-radius: 16px;
                    margin-bottom: 18px;
                }
                .lk-tab {
                    border: none;
                    border-radius: 12px;
                    padding: 10px;
                    font-size: 13px;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s;
                    background: transparent;
                    color: #94a3b8;
                }
                .lk-tab.active-login {
                    background: #f59e0b;
                    color: #090d16;
                    font-weight: 800;
                }
                .lk-tab.active-register {
                    background: #10b981;
                    color: #090d16;
                    font-weight: 800;
                }
                .lk-field {
                    margin-bottom: 14px;
                }
                .lk-label {
                    display: block;
                    font-size: 12px;
                    font-weight: 600;
                    color: #cbd5e1;
                    margin-bottom: 6px;
                }
                .lk-input {
                    width: 100%;
                    box-sizing: border-box;
                    background: #090d16;
                    border: 1px solid #334155;
                    border-radius: 14px;
                    padding: 13px 15px;
                    font-size: 14px;
                    color: #ffffff;
                    outline: none;
                }
                .lk-input:focus {
                    border-color: #f59e0b;
                }
                .lk-error {
                    display: none;
                    background: rgba(244, 63, 94, 0.14);
                    border: 1px solid rgba(244, 63, 94, 0.35);
                    color: #fda4af;
                    font-size: 12px;
                    font-weight: 600;
                    padding: 10px 12px;
                    border-radius: 12px;
                    margin-bottom: 14px;
                    text-align: center;
                }
                .lk-submit {
                    width: 100%;
                    border: none;
                    border-radius: 15px;
                    padding: 14px;
                    font-size: 14px;
                    font-weight: 800;
                    cursor: pointer;
                    background: #f59e0b;
                    color: #090d16;
                    margin-top: 4px;
                }
                .lk-submit:disabled {
                    opacity: 0.6;
                    cursor: wait;
                }
            `;
            document.head.appendChild(style);
        }

        if (!document.getElementById('lukasAuthScreen')) {
            const screen = document.createElement('div');
            screen.id = 'lukasAuthScreen';
            screen.innerHTML = `
                <div class="lk-card">
                    <div class="lk-logo">L</div>
                    <h1 class="lk-title">Lukas <span class="lk-badge">PRO</span></h1>
                    <p class="lk-subtitle">Controle do Entregador.<br>Entre ou crie sua conta para salvar seus dados na nuvem.</p>

                    <div id="lkLoadingBox" style="text-align:center; padding: 18px 0; color: #94a3b8; font-size: 13px;">
                        Conectando ao servidor...
                    </div>

                    <div id="lkFormWrapper" style="display:none;">
                        <div class="lk-tabs">
                            <button type="button" id="lukasTabLogin" class="lk-tab active-login">Entrar</button>
                            <button type="button" id="lukasTabRegister" class="lk-tab">Criar Conta</button>
                        </div>

                        <form id="lukasAuthForm">
                            <div class="lk-field">
                                <label class="lk-label" for="lukasAuthEmail">Seu E-mail</label>
                                <input class="lk-input" type="email" id="lukasAuthEmail" required placeholder="exemplo@gmail.com">
                            </div>
                            <div class="lk-field">
                                <label class="lk-label" for="lukasAuthPassword">Sua Senha</label>
                                <input class="lk-input" type="password" id="lukasAuthPassword" required minlength="6" placeholder="Mínimo 6 caracteres">
                            </div>

                            <div id="lukasAuthMsg" class="lk-error"></div>

                            <button type="submit" id="lukasAuthSubmit" class="lk-submit">Entrar no App</button>
                        </form>
                    </div>
                </div>
            `;
            document.body.appendChild(screen);

const tabLogin = document.getElementById('lukasTabLogin');
const tabRegister = document.getElementById('lukasTabRegister');
const submitBtn = document.getElementById('lukasAuthSubmit');
const msgBox = document.getElementById('lukasAuthMsg');
function switchAuthMode(mode) {
authMode = mode;
msgBox.style.display = 'none';
if (mode === 'login') {
tabLogin.className = 'lk-tab active-login';
tabRegister.className = 'lk-tab';
submitBtn.style.background = '#f59e0b';
submitBtn.textContent = 'Entrar no App';
} else {
tabRegister.className = 'lk-tab active-register';
tabLogin.className = 'lk-tab';
submitBtn.style.background = '#10b981';
submitBtn.textContent = 'Criar Conta e Entrar';
}
}
tabLogin.onclick = function () { switchAuthMode('login'); };
tabRegister.onclick = function () { switchAuthMode('register'); };
document.getElementById('lukasAuthForm').onsubmit = async function (e) {
e.preventDefault();
if (!sb) return;
const email = document.getElementById('lukasAuthEmail').value.trim();
const password = document.getElementById('lukasAuthPassword').value;
msgBox.style.display = 'none';
submitBtn.disabled = true;
submitBtn.textContent = 'Aguarde...';
try {
const res = authMode === 'login'
? await sb.auth.signInWithPassword({ email: email, password: password })
: await sb.auth.signUp({ email: email, password: password });
if (res.error) throw res.error;
if (res.data && res.data.user) {
await onUserLoggedIn(res.data.user);
}
} catch (err) {
let texto = (err && err.message) ? err.message : 'Erro ao acessar conta.';
if (texto.includes('Invalid login')) texto = 'E-mail ou senha incorretos.';
if (texto.includes('already registered')) texto = 'Este e-mail já tem conta. Clique em "Entrar".';
msgBox.textContent = texto;
msgBox.style.display = 'block';
} finally {
submitBtn.disabled = false;
switchAuthMode(authMode);
}
};
}
setAppVisibility(false);
injectLogoutButton();
}
function injectLogoutButton() {
const settingsModal = document.getElementById('settingsModal');
if (!settingsModal || document.getElementById('lukasLogoutBox')) return;
const buttons = settingsModal.querySelectorAll('button');
const lastBtn = buttons[buttons.length - 1];
if (!lastBtn || !lastBtn.parentElement) return;
const box = document.createElement('div');
box.id = 'lukasLogoutBox';
box.style.cssText = 'padding-top: 12px; border-top: 1px solid #1e293b; margin-top: 10px;';
box.innerHTML = '' +
'Sair da Conta';
lastBtn.parentElement.appendChild(box);
document.getElementById('lukasLogoutBtn').onclick = async function () {
if (sb) await sb.auth.signOut();
currentUser = null;
knownDbTxIds.clear();
knownDbWorkDates.clear();
isApplyingCloud = true;
Object.values(KEYS).forEach(function (k) { origRemoveItem(k); });
isApplyingCloud = false;
if (typeof closeSettingsModal === 'function') closeSettingsModal();
document.getElementById('lkLoadingBox').style.display = 'none';
document.getElementById('lkFormWrapper').style.display = 'block';
setAppVisibility(false);
};
}
async function onUserLoggedIn(user) {
currentUser = user;
const emailLabel = document.getElementById('lukasLoggedUserEmail');
if (emailLabel) emailLabel.textContent = 'Conta: ' + user.email;
await loadCloudToLocal();
setAppVisibility(true);
}
async function loadCloudToLocal() {
if (!sb || !currentUser) return;
isApplyingCloud = true;
try {
const txRes = await sb.from('lancamentos').select('').eq('user_id', currentUser.id).order('data', { ascending: false }).order('criado_em', { ascending: false });
const workRes = await sb.from('jornadas').select('').eq('user_id', currentUser.id);
const cfgRes = await sb.from('configuracoes').select('*').eq('user_id', currentUser.id).maybeSingle();
const dbTxs = Array.isArray(txRes.data) ? txRes.data : [];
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
const dbWork = Array.isArray(workRes.data) ? workRes.data : [];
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
const rawTxs = Array.isArray(parsedTxs) ? parsedTxs : [];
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
const updatedList = Array.isArray(updatedParsed) ? updatedParsed : [];
newItems.forEach(function (oldItem, idx) {
const newUuid = inserted[idx].id;
knownDbTxIds.add(newUuid);
const found = updatedList.find(function (x) { return x.id === oldItem.id; });
if (found) found.id = newUuid;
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
const workRows = Object.entries(rawWork).map(function (entry) {
const date = entry[0];
const info = entry[1] || {};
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
function startAuthFlow() {
injectStylesAndAuthUI();
const script = document.createElement('script');
script.src = 'jsdelivr.net';
script.onload = async function () {
sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const resSession = await sb.auth.getSession();
const session = resSession.data ? resSession.data.session : null;
if (session && session.user) {
await onUserLoggedIn(session.user);
} else {
document.getElementById('lkLoadingBox').style.display = 'none';
document.getElementById('lkFormWrapper').style.display = 'block';
}
};
script.onerror = function () {
document.getElementById('lkLoadingBox').textContent = 'Sem conexão com o servidor. Verifique sua internet e recarregue.';
};
document.head.appendChild(script);
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', startAuthFlow);
} else {
startAuthFlow();
}
})();
