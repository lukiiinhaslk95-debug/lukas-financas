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

    const isUUID = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));

    // Intercepta alterações no localStorage para salvar automaticamente no Supabase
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

    function injectAuthUI() {
        if (document.getElementById('lukasAuthOverlay')) return;

        const overlay = document.createElement('div');
        overlay.id = 'lukasAuthOverlay';
        overlay.className = 'fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#0b0f19]';
        overlay.innerHTML = `
            <div class="w-full max-w-sm bg-[#111827] border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5">
                <div class="text-center space-y-1.5">
                    <div class="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto mb-2 text-2xl font-black">
                        L
                    </div>
                    <h1 class="text-xl font-extrabold text-white flex items-center justify-center gap-1.5">
                        Lukas <span class="text-xs font-extrabold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400">PRO</span>
                    </h1>
                    <p id="lukasAuthSubtitle" class="text-xs text-slate-400">Entre na sua conta para acessar seus dados salvos na nuvem.</p>
                </div>

                <div id="lukasAuthTabs" class="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-950 border border-slate-800">
                    <button type="button" id="lukasTabLogin" class="py-2.5 rounded-xl text-xs font-extrabold bg-amber-500 text-slate-950 shadow transition">
                        Entrar
                    </button>
                    <button type="button" id="lukasTabRegister" class="py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white transition">
                        Criar Conta
                    </button>
                </div>

                <form id="lukasAuthForm" class="space-y-3.5">
                    <div>
                        <label class="block text-xs font-semibold text-slate-300 mb-1.5">E-mail</label>
                        <input type="email" id="lukasAuthEmail" required placeholder="seuemail@gmail.com"
                            class="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-2xl px-4 py-3 text-sm text-white outline-none transition">
                    </div>
                    <div>
                        <label class="block text-xs font-semibold text-slate-300 mb-1.5">Senha</label>
                        <input type="password" id="lukasAuthPassword" required minlength="6" placeholder="Mínimo 6 caracteres"
                            class="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-2xl px-4 py-3 text-sm text-white outline-none transition">
                    </div>

                    <div id="lukasAuthMsg" class="hidden rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-300 font-medium"></div>

                    <button type="submit" id="lukasAuthSubmit" class="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-extrabold shadow-lg transition active:scale-95">
                        Entrar no App
                    </button>
                </form>
            </div>
        `;
        document.body.appendChild(overlay);

        const tabLogin = document.getElementById('lukasTabLogin');
        const tabRegister = document.getElementById('lukasTabRegister');
        const submitBtn = document.getElementById('lukasAuthSubmit');
        const msgBox = document.getElementById('lukasAuthMsg');

        function switchAuthMode(mode) {
            authMode = mode;
            msgBox.classList.add('hidden');
            if (mode === 'login') {
                tabLogin.className = 'py-2.5 rounded-xl text-xs font-extrabold bg-amber-500 text-slate-950 shadow transition';
                tabRegister.className = 'py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white transition';
                submitBtn.textContent = 'Entrar no App';
            } else {
                tabRegister.className = 'py-2.5 rounded-xl text-xs font-extrabold bg-emerald-500 text-slate-950 shadow transition';
                tabLogin.className = 'py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white transition';
                submitBtn.textContent = 'Criar Conta e Entrar';
            }
        }

        tabLogin.onclick = () => switchAuthMode('login');
        tabRegister.onclick = () => switchAuthMode('register');

        document.getElementById('lukasAuthForm').onsubmit = async (e) => {
            e.preventDefault();
            if (!sb) return;
            const email = document.getElementById('lukasAuthEmail').value.trim();
            const password = document.getElementById('lukasAuthPassword').value;

            msgBox.classList.add('hidden');
            submitBtn.disabled = true;
            submitBtn.textContent = 'Aguarde...';

            try {
                let res;
                if (authMode === 'login') {
                    res = await sb.auth.signInWithPassword({ email, password });
                } else {
                    res = await sb.auth.signUp({ email, password });
                }

                if (res.error) throw res.error;

                if (res.data && res.data.user) {
                    await onUserLoggedIn(res.data.user);
                }
            } catch (err) {
                let texto = err.message || 'Erro ao acessar conta.';
                if (texto.includes('Invalid login')) texto = 'E-mail ou senha incorretos.';
                if (texto.includes('already registered')) texto = 'Este e-mail já tem conta. Clique em "Entrar".';
                msgBox.textContent = texto;
                msgBox.classList.remove('hidden');
            } finally {
                submitBtn.disabled = false;
                switchAuthMode(authMode);
            }
        };

        injectLogoutButton();
    }

    function injectLogoutButton() {
        const settingsModal = document.getElementById('settingsModal');
        if (!settingsModal || document.getElementById('lukasLogoutBox')) return;
        const container = settingsModal.querySelector('.space-y-2\\.5');
        if (!container) return;

        const box = document.createElement('div');
        box.id = 'lukasLogoutBox';
        box.className = 'pt-2 border-t border-slate-800 space-y-2';
        box.innerHTML = `
            <p id="lukasLoggedUserEmail" class="text-[11px] text-slate-400 text-center truncate"></p>
            <button type="button" id="lukasLogoutBtn" class="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-bold transition active:scale-95">
                Sair da Conta
            </button>
        `;
        container.appendChild(box);

        document.getElementById('lukasLogoutBtn').onclick = async () => {
            if (sb) await sb.auth.signOut();
            currentUser = null;
            knownDbTxIds.clear();
            knownDbWorkDates.clear();
            isApplyingCloud = true;
            Object.values(KEYS).forEach((k) => origRemoveItem(k));
            isApplyingCloud = false;
            if (typeof closeSettingsModal === 'function') closeSettingsModal();
            document.getElementById('lukasAuthOverlay').classList.remove('hidden');
        };
    }

    async function onUserLoggedIn(user) {
        currentUser = user;
        const emailLabel = document.getElementById('lukasLoggedUserEmail');
        if (emailLabel) emailLabel.textContent = `Conectado: ${user.email}`;

        await loadCloudToLocal();
        document.getElementById('lukasAuthOverlay').classList.add('hidden');
    }

    async function loadCloudToLocal() {
        if (!sb || !currentUser) return;
        isApplyingCloud = true;

        try {
            const [txRes, workRes, cfgRes] = await Promise.all([
                sb.from('lancamentos').select('*').eq('user_id', currentUser.id).order('data', { ascending: false }).order('criado_em', { ascending: false }),
                sb.from('jornadas').select('*').eq('user_id', currentUser.id),
                sb.from('configuracoes').select('*').eq('user_id', currentUser.id).maybeSingle()
            ]);

            // 1. Lançamentos
            const dbTxs = txRes.data || [];
            knownDbTxIds = new Set(dbTxs.map((r) => r.id));
            const mappedTxs = dbTxs.map((r) => ({
id: r.id,
type: r.tipo === 'ganho' ? 'income' : (r.tipo === 'km' ? 'km' : 'expense'),
category: r.origem_categoria || 'Outros',
subcategory: r.subcategoria || '',
amount: Number(r.valor) || 0,
km: Number(r.km) || 0,
liters: Number(r.litros) || 0,
date: r.data,
note: r.observacao || ''
}));
origSetItem(KEYS.TX, JSON.stringify(mappedTxs));
// 2. Jornadas
const dbWork = workRes.data || [];
knownDbWorkDates = new Set(dbWork.map((r) => r.data));
const mappedWork = {};
dbWork.forEach((r) => {
mappedWork[r.data] = {
status: r.status === 'trabalhou' ? 'worked' : 'off',
startTime: r.hora_inicio ? String(r.hora_inicio).slice(0, 5) : '',
endTime: r.hora_termino ? String(r.hora_termino).slice(0, 5) : '',
deliveries: Number(r.entregas) || 0
};
});
origSetItem(KEYS.WORK, JSON.stringify(mappedWork));
// 3. Configurações
const cfg = cfgRes.data;
if (cfg) {
origSetItem(KEYS.GOAL, String(cfg.meta_diaria ?? 180));
origSetItem(KEYS.MGOAL, String(cfg.meta_mensal ?? 0));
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
// 1. Sincronizar Lançamentos
const rawTxs = JSON.parse(localStorage.getItem(KEYS.TX) || '[]');
const validTxs = rawTxs.filter((t) => !String(t.id || '').startsWith('ex'));
const currentUUIDs = new Set(validTxs.filter((t) => isUUID(t.id)).map((t) => t.id));
// Apagar excluídos
const deletedIds = [...knownDbTxIds].filter((id) => !currentUUIDs.has(id));
if (deletedIds.length > 0) {
await sb.from('lancamentos').delete().in('id', deletedIds);
deletedIds.forEach((id) => knownDbTxIds.delete(id));
}
// Atualizar existentes (com UUID)
const toUpdate = validTxs.filter((t) => isUUID(t.id)).map((t) => ({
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
}));
if (toUpdate.length > 0) {
await sb.from('lancamentos').upsert(toUpdate);
}
// Inserir novos (sem UUID ainda)
const newItems = validTxs.filter((t) => !isUUID(t.id));
if (newItems.length > 0) {
const payload = newItems.map((t) => ({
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
}));
const { data: inserted } = await sb.from('lancamentos').insert(payload).select();
if (inserted && inserted.length === newItems.length) {
isApplyingCloud = true;
const updatedList = JSON.parse(localStorage.getItem(KEYS.TX) || '[]');
newItems.forEach((oldItem, idx) => {
const newUuid = inserted[idx].id;
knownDbTxIds.add(newUuid);
const found = updatedList.find((x) => x.id === oldItem.id);
if (found) found.id = newUuid;
});
origSetItem(KEYS.TX, JSON.stringify(updatedList));
if (typeof window.init === 'function') window.init();
isApplyingCloud = false;
}
}
// 2. Sincronizar Jornadas
const rawWork = JSON.parse(localStorage.getItem(KEYS.WORK) || '{}');
const currentDates = new Set(Object.keys(rawWork));
const deletedDates = [...knownDbWorkDates].filter((d) => !currentDates.has(d));
if (deletedDates.length > 0) {
await sb.from('jornadas').delete().eq('user_id', currentUser.id).in('data', deletedDates);
deletedDates.forEach((d) => knownDbWorkDates.delete(d));
}
const workRows = Object.entries(rawWork).map(([date, info]) => {
const isWorked = info.status === 'worked' || info.status === 'trabalhou';
return {
user_id: currentUser.id,
data: date,
status: isWorked ? 'trabalhou' : 'folga',
hora_inicio: isWorked && (info.startTime || info.start) ? (info.startTime || info.start) : null,
hora_termino: isWorked && (info.endTime || info.end) ? (info.endTime || info.end) : null,
entregas: isWorked ? (Number(info.deliveries ?? info.entregas) || 0) : 0
};
});
if (workRows.length > 0) {
await sb.from('jornadas').upsert(workRows, { onConflict: 'user_id,data' });
workRows.forEach((r) => knownDbWorkDates.add(r.data));
}
// 3. Sincronizar Configurações
const metaDiaria = Number(localStorage.getItem(KEYS.GOAL) ?? 180);
const metaMensal = Number(localStorage.getItem(KEYS.MGOAL) ?? 0);
const ultimoPreco = Number(localStorage.getItem(KEYS.FUEL) || 0) || null;
const fotoPerfil = localStorage.getItem(KEYS.AVATAR) || null;
await sb.from('configuracoes').upsert({
user_id: currentUser.id,
meta_diaria: metaDiaria,
meta_mensal: metaMensal,
ultimo_preco_litro: ultimoPreco,
foto_perfil: fotoPerfil,
atualizado_em: new Date().toISOString()
}, { onConflict: 'user_id' });
} catch (err) {
console.error('Erro ao sincronizar com Supabase:', err);
}
}
function loadSupabaseSDK() {
injectAuthUI();
const script = document.createElement('script');
script.src = 'jsdelivr.net';
script.onload = async () => {
sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const { data } = await sb.auth.getSession();
if (data && data.session && data.session.user) {
await onUserLoggedIn(data.session.user);
}
};
document.head.appendChild(script);
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', loadSupabaseSDK);
} else {
loadSupabaseSDK();
}
})();
