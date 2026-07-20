const pool = require('../../db');

async function resolveBotGuildCount() {
    const { getPanelBotGuildCount: getCount } = require('./panelBot');
    if (typeof getCount !== 'function') {
        return 0;
    }
    try {
        return getCount();
    } catch (error) {
        return 0;
    }
}

async function getPanelStatsSnapshot() {
    try {
        const [[licenseRow]] = await pool.execute(
            `SELECT
                COUNT(*) AS total_licenses,
                SUM(CASE WHEN is_used = TRUE AND expiry_date IS NOT NULL AND expiry_date > NOW() THEN 1 ELSE 0 END) AS active_licenses,
                COUNT(DISTINCT CASE WHEN is_used = TRUE AND user_id IS NOT NULL THEN user_id END) AS total_users
             FROM licenses`
        );

        const botGuildCount = await resolveBotGuildCount();

        return {
            botGuildCount,
            activeLicenses: Number(licenseRow?.active_licenses) || 0,
            totalLicenses: Number(licenseRow?.total_licenses) || 0,
            totalUsers: Number(licenseRow?.total_users) || 0,
            updatedAt: new Date()
        };
    } catch (error) {
        const botGuildCount = await resolveBotGuildCount();

        return {
            botGuildCount,
            activeLicenses: 0,
            totalLicenses: 0,
            totalUsers: 0,
            updatedAt: new Date()
        };
    }
}

module.exports = {
    getPanelStatsSnapshot
};
