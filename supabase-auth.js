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

    function showAuthForm() {
        const loadingBox = document.getElementById('lkLoadingBox');
        const formWrapper = document.getElementById('lkFormWrapper');
        if (loadingBox) loadingBox.style.display = 'none';
        if (formWrapper) formWrapper.style.display = 'block';
    }

    function injectStylesAndAuthUI() {
        if (!document.getElementById('lukasAuthStyles')) {
            const style = document.createElement('style');
            style.id = 'lukasAuthStyles';
            style.textContent = [
                '#lukasAuthScreen { position: fixed; inset: 0; z-index: 99999; background: radial-gradient(circle at top, #172033 0%, #0b0f19 65%); display: flex; align-items: center; justify-content: center; padding: 20px; font-family: system-ui, -apple-system, sans-serif; overflow-y: auto; }',
                '.lk-card { width: 100%; max-width: 390px; background: #111827; border: 1px solid #1e293b; border-radius: 26px; padding: 28px 24px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.75); }',
                '.lk-logo { width: 58px; height: 58px; margin: 0 auto 14px; border-radius: 18px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.22), rgba(245, 158, 11, 0.06)); border: 1px solid rgba(245, 158, 11, 0.4); color: #fbbf24; font-size: 26px; font-weight: 900; display: flex; align-items: center; justify-content: center; }',
                '.lk-title { margin: 0; font-size: 22px; font-weight: 800; color: #ffffff; display: flex; align-items: center; justify-content: center; gap: 8px; }',
                '.lk-badge { font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 8px; background: rgba(245, 158, 11, 0.18); color: #fbbf24; letter-spacing: 0.5px; }',
                '.lk-subtitle { margin: 8px 0 22px; font-size: 13px; line-height: 1.45; color: #94a3b8; text-align: center; }',
                '.lk-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; background: #090d16; border: 1px solid #1e293b; padding: 5px; border-radius: 16px; margin-bottom: 18px; }',
                '.lk-tab { border: none; border-radius: 12px; padding: 10px; font-size: 13px; font-weight: 700; cursor: pointer; transition: all 0.2s; background: transparent; color: #94a3b8; }',
                '.lk-tab.active-login { background: #f59e0b; color: #090d16; font-weight: 800; }',
                '.lk-tab.active-register { background: #10b981; color: #090d16; font-weight: 800; }',
                '.lk-field { margin-bottom: 14px; }',
                '.lk-label { display: block; font-size: 12px; font-weight: 600; color: #cbd5e1; margin-bottom: 6px; }',
                '.lk-input { width: 100%; box-sizing: border-box; background: #090d16; border: 1px solid #334155; border-radius: 14px; padding: 13px 15px; font-size: 14px; color: #ffffff; outline: none; }',
                '.lk-input:focus { border-color: #f59e0b; }',
                '.lk-error { display: none; background: rgba(244, 63, 94, 0.14); border: 1px solid rgba(244, 63, 94, 0.35); color: #fda4af; font-size: 12px; font-weight: 600; padding: 10px 12px; border-radius: 12px; margin-bottom: 14px; text-align: center; }',
                '.lk-submit { width: 100%; border: none; border-radius: 15px; padding: 14px; font-size: 14px; font-weight: 800; cursor: pointer; background: #f59e0b; color: #090d16; margin-top: 4px; }',
                '.lk-submit:disabled { opacity: 0.6; cursor: wait; }'
            ].join('\n');
            document.head.appendChild(style);
        }

        if (!document.getElementById('lukasAuthScreen')) {
            const screen = document.createElement('div');
            screen.id = 'lukasAuthScreen';
            screen.innerHTML = [
                '<div class="lk-card">',
                '  <div class="lk-logo">L</div>',
                '  <h1 class="lk-title">Lukas <span class="lk-badge">PRO</span></h1>',
                '  <p class="lk-subtitle">Controle do Entregador.<br>Entre ou crie sua conta para salvar seus dados na nuvem.</p>',
                '  <div id="lkLoadingBox" style="text-align:center; padding: 18px 0; color: #94a3b8; font-size: 13px;">Conectando ao servidor...</div>',
                '  <div id="lkFormWrapper" style="display:none;">',
                '    <div class="lk-tabs">',
                '      <button type="button" id="lukasTabLogin" class="lk-tab active-login">Entrar</button>',
                '      <button type="button" id="lukasTabRegister" class="lk-tab">Criar Conta</button>',
                '    </div>',
                '    <form id="lukasAuthForm">',
                '      <div class="lk-field">',
                '        <label class="lk-label" for="lukasAuthEmail">Seu E-mail</label>',
                '        <input class="lk-input" type="email" id="lukasAuthEmail" required placeholder="exemplo@gmail.com">',
                '      </div>',
                '      <div class="lk-field">',
                '        <label class="lk-label" for="lukasAuthPassword">Sua Senha</label>',
                '        <input class="lk-input" type="password" id="lukasAuthPassword" required minlength="6" placeholder="Mínimo 6 caracteres">',
                '      </div>',
                '      <div id="lukasAuthMsg" class="lk-error"></div>',
                '      <button type="submit" id="lukasAuthSubmit" class="lk-submit">Entrar no App</button>',
                '    </form>',
                '  </div>',
                '</div>'
            ].join('');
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
                if (!sb) {
                    msgBox.textContent = 'Aguarde a conexão terminar e tente novamente.';
                    msgBox.style.display = 'block';
                    return;
                }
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
