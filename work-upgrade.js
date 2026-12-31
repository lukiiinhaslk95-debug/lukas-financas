(function () {
    function injectUpgradeStyles() {
        if (document.getElementById('lukasWorkUpgradeStyle')) return;
        const style = document.createElement('style');
        style.id = 'lukasWorkUpgradeStyle';
        style.textContent = [
            '.lk-work-worked { border-color: rgba(16, 185, 129, 0.55) !important; background-color: rgba(16, 185, 129, 0.14) !important; color: #34d399 !important; }',
            '.lk-work-off { border-color: rgba(239, 68, 68, 0.6) !important; background-color: rgba(239, 68, 68, 0.16) !important; color: #f87171 !important; }',
            '.lk-dot-worked { display: inline-block; width: 7px; height: 7px; border-radius: 999px; background: #10b981; }',
            '.lk-dot-off { display: inline-block; width: 7px; height: 7px; border-radius: 999px; background: #ef4444; }',
            '.lk-goal-day-dot { position: absolute; bottom: 3px; left: 50%; transform: translateX(-50%); width: 6px; height: 6px; border-radius: 999px; }',
            '.lk-clear-work-btn { width: 100%; margin-top: 8px; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.12); color: #fca5a5; font-size: 12px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; }',
            '.lk-clear-work-btn:active { transform: scale(0.98); }'
        ].join('\n');
        document.head.appendChild(style);
    }

    function updateWorkLegend() {
        const sectionWork = document.getElementById('sectionWork');
        if (!sectionWork) return;
        const violetDot = sectionWork.querySelector('.bg-violet-400');
        if (violetDot) {
            violetDot.classList.remove('bg-violet-400');
            violetDot.style.backgroundColor = '#ef4444';
        }
    }

    function ensureClearWorkButton() {
        const form = document.getElementById('workDayForm');
        if (!form) return;

        let clearBtn = document.getElementById('clearWorkDayBtn');
        if (!clearBtn) {
            clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.id = 'clearWorkDayBtn';
            clearBtn.className = 'lk-clear-work-btn';
            clearBtn.textContent = 'Apagar registro de trabalho / folga deste dia';

            const firstGrid = form.querySelector('.grid.grid-cols-2');
            if (firstGrid && firstGrid.nextSibling) {
                form.insertBefore(clearBtn, firstGrid.nextSibling);
            } else {
                form.appendChild(clearBtn);
            }

            clearBtn.addEventListener('click', function () {
                if (typeof workDays === 'undefined' || typeof selectedWorkDate === 'undefined') return;
                if (!workDays[selectedWorkDate]) return;

                delete workDays[selectedWorkDate];
                if (typeof saveToStorage === 'function') saveToStorage();
                if (typeof renderAll === 'function') renderAll();
                if (typeof showToast === 'function') showToast('Registro do dia apagado!');
            });
        }

        const hasEntry = typeof workDays !== 'undefined' && typeof selectedWorkDate !== 'undefined' && Boolean(workDays[selectedWorkDate]);
        clearBtn.style.display = hasEntry ? 'flex' : 'none';
    }

    function applyWorkTabColors() {
        const entry = (typeof workDays !== 'undefined' && typeof selectedWorkDate !== 'undefined') ? workDays[selectedWorkDate] : null;
        const status = entry ? entry.status : '';

        const workedBtn = document.getElementById('markWorkedBtn');
        const offBtn = document.getElementById('markDayOffBtn');
        const statusBadge = document.getElementById('workSelectedStatus');

        if (workedBtn) {
            workedBtn.style.borderColor = status === 'worked' ? '#10b981' : 'rgba(16, 185, 129, 0.35)';
            workedBtn.style.backgroundColor = status === 'worked' ? '#10b981' : 'rgba(16, 185, 129, 0.12)';
            workedBtn.style.color = status === 'worked' ? '#052e16' : '#34d399';
            workedBtn.style.fontWeight = '800';
        }

        if (offBtn) {
            offBtn.style.borderColor = status === 'off' ? '#ef4444' : 'rgba(239, 68, 68, 0.35)';
            offBtn.style.backgroundColor = status === 'off' ? '#ef4444' : 'rgba(239, 68, 68, 0.12)';
            offBtn.style.color = status === 'off' ? '#ffffff' : '#f87171';
            offBtn.style.fontWeight = '800';
        }

        if (statusBadge) {
            if (status === 'worked') {
                statusBadge.style.backgroundColor = 'rgba(16, 185, 129, 0.18)';
                statusBadge.style.color = '#34d399';
                statusBadge.style.border = '1px solid rgba(16, 185, 129, 0.4)';
            } else if (status === 'off') {
                statusBadge.style.backgroundColor = 'rgba(239, 68, 68, 0.18)';
                statusBadge.style.color = '#f87171';
                statusBadge.style.border = '1px solid rgba(239, 68, 68, 0.4)';
            } else {
                statusBadge.style.backgroundColor = '';
                statusBadge.style.color = '';
                statusBadge.style.border = '';
            }
        }

        const workCal = document.getElementById('workCalendar');
        if (workCal && typeof workDays !== 'undefined' && typeof workCalendarMonth !== 'undefined') {
            const buttons = workCal.querySelectorAll('button');
            buttons.forEach(function (btn) {
                const dayNum = parseInt(btn.textContent.trim(), 10);
                if (Number.isNaN(dayNum)) return;
                const iso = workCalendarMonth + '-' + String(dayNum).padStart(2, '0');
                const info = workDays[iso];
                btn.classList.remove('lk-work-worked', 'lk-work-off');
                if (info && info.status === 'worked') {
                    btn.classList.add('lk-work-worked');
                } else if (info && info.status === 'off') {
                    btn.classList.add('lk-work-off');
                }
            });
        }
    }

    function ensureGoalCalendarLegend() {
        const cal = document.getElementById('monthlyDailyGoalCalendar');
        if (!cal || document.getElementById('lkGoalWorkLegend')) return;

        const legend = document.createElement('div');
        legend.id = 'lkGoalWorkLegend';
        legend.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;font-size:10px;color:#94a3b8;padding:2px 0;';
        legend.innerHTML = [
            '<span style="display:flex;align-items:center;gap:4px;"><span style="color:#34d399;font-weight:800;">✓</span> Meta batida</span>',
            '<span style="display:flex;align-items:center;gap:4px;"><span class="lk-dot-worked"></span> Trabalhou</span>',
            '<span style="display:flex;align-items:center;gap:4px;"><span class="lk-dot-off"></span> Folga</span>'
        ].join('');

        cal.parentElement.insertBefore(legend, cal);
    }

    function enhanceMonthlyGoalCalendar() {
        ensureGoalCalendarLegend();
        const cal = document.getElementById('monthlyDailyGoalCalendar');
        if (!cal || typeof workDays === 'undefined' || typeof goalCalendarMonth === 'undefined') return;

        const buttons = cal.querySelectorAll('button');
        buttons.forEach(function (btn) {
            const match = btn.textContent.trim().match(/^(\d+)/);
            if (!match) return;
            const dayNum = parseInt(match[1], 10);
            const iso = goalCalendarMonth + '-' + String(dayNum).padStart(2, '0');
            const info = workDays[iso];

            const oldDot = btn.querySelector('.lk-goal-day-dot');
            if (oldDot) oldDot.remove();

            if (info && (info.status === 'worked' || info.status === 'off')) {
                const dot = document.createElement('span');
                dot.className = 'lk-goal-day-dot';
                dot.style.backgroundColor = info.status === 'worked' ? '#10b981' : '#ef4444';
                btn.appendChild(dot);

                if (info.status === 'off' && !btn.textContent.includes('✓')) {
                    btn.style.borderColor = 'rgba(239, 68, 68, 0.5)';
                    btn.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
                    btn.style.color = '#fca5a5';
                }
            }
        });

        const detailEl = document.getElementById('selectedGoalDaySummary');
        if (detailEl && typeof selectedGoalDate !== 'undefined') {
            const selInfo = workDays[selectedGoalDate];
            const baseText = detailEl.textContent.split(' • Jornada:')[0];
            if (selInfo && selInfo.status === 'worked') {
                const extra = (selInfo.startTime && selInfo.endTime)
                    ? ' (' + selInfo.startTime + ' às ' + selInfo.endTime + ', ' + (selInfo.deliveries || 0) + ' entregas)'
                    : '';
                detailEl.textContent = baseText + ' • Jornada: Trabalhou' + extra;
            } else if (selInfo && selInfo.status === 'off') {
                detailEl.textContent = baseText + ' • Jornada: Folga';
            }
        }
    }

    function hookFunctions() {
        injectUpgradeStyles();
        updateWorkLegend();

        if (typeof window.renderWorkTab === 'function' && !window.renderWorkTab._lukasUpgraded) {
            const origRenderWork = window.renderWorkTab;
            window.renderWorkTab = function () {
                origRenderWork.apply(this, arguments);
                ensureClearWorkButton();
                applyWorkTabColors();
            };
            window.renderWorkTab._lukasUpgraded = true;
        }

        if (typeof window.renderMonthlyDailyGoalCalendar === 'function' && !window.renderMonthlyDailyGoalCalendar._lukasUpgraded) {
            const origRenderGoalCal = window.renderMonthlyDailyGoalCalendar;
            window.renderMonthlyDailyGoalCalendar = function () {

              origRenderGoalCal.apply(this, arguments);
enhanceMonthlyGoalCalendar();
};
window.renderMonthlyDailyGoalCalendar._lukasUpgraded = true;
}
if (typeof window.renderAll === 'function') {
window.renderAll();
}
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', function () { setTimeout(hookFunctions, 100); });
} else {
setTimeout(hookFunctions, 100);
}
})();
