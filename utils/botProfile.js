const pool = require('../db');

const ACTIVE_LICENSE_REFRESH_MS = 60 * 1000;

let activeLicenseUserCount = 0;
let activeLicenseCountLoadedAt = 0;
let lastAppliedAt = 0;
let lastAppliedSignature = '';
const APPLY_MIN_INTERVAL_MS = 2 * 60 * 1000;

function resolvePanelBotClient() {
    try {
        const panelModule = require('../sales/panels/panelBot');
        if (typeof panelModule.getPanelBotClient !== 'function') {
            return null;
        }
        return panelModule.getPanelBotClient();
    } catch (error) {
        return null;
    }
}

async function loadActiveLicenseUserCount() {
    try {
        const [rows] = await pool.execute(
            `SELECT COUNT(DISTINCT user_id) AS active_users
             FROM licenses
             WHERE is_used = TRUE
               AND user_id IS NOT NULL
               AND expiry_date IS NOT NULL
               AND expiry_date > NOW()`
        );

        activeLicenseUserCount = Number(rows?.[0]?.active_users) || 0;
        activeLicenseCountLoadedAt = Date.now();
    } catch (error) {
        console.error('[BotProfile] active license count fetch failed:', error.message);
    }
}

async function getActiveLicenseUserCount() {
    if (Date.now() - activeLicenseCountLoadedAt > ACTIVE_LICENSE_REFRESH_MS) {
        await loadActiveLicenseUserCount();
    }
    return activeLicenseUserCount;
}

async function applyBotProfilePresence() {
    const client = resolvePanelBotClient();
    if (!client || !client.user) {
        return false;
    }

        const count = await getActiveLicenseUserCount();
    const status = 'online';

    const signature = `${count}|${status}`;
    const recentlyApplied = (Date.now() - lastAppliedAt) < APPLY_MIN_INTERVAL_MS
        && lastAppliedSignature === signature;

    if (recentlyApplied) {
        return false;
    }

    try {
        await client.user.setPresence({
            status,
            activities: [
                {
                    type: 1,
                    name: `Supporting ${count} users`
                }
            ]
        });

        lastAppliedAt = Date.now();
        lastAppliedSignature = signature;
        console.log(`[BotProfile] 패널 봇 RPC 적용됨 — Supporting ${count} users`);
        return true;
    } catch (error) {
        console.error('[BotProfile] setPresence 실패:', error.message);
        return false;
    }
}

async function primeBotProfile() {
    await loadActiveLicenseUserCount();
}

function startBotProfileSync(intervalMs = 5 * 60 * 1000) {
    primeBotProfile()
        .then(() => applyBotProfilePresence())
        .catch(error => {
            console.error('[BotProfile] 초기 적용 실패:', error.message);
        });

    const interval = setInterval(() => {
        applyBotProfilePresence().catch(error => {
            console.error('[BotProfile] 주기 적용 실패:', error.message);
        });
    }, intervalMs);

    return interval;
}

module.exports = {
    getActiveLicenseUserCount,
    applyBotProfilePresence,
    primeBotProfile,
    startBotProfileSync
};
