const pool = require('../db');

const MAINTENANCE_SETTING_KEY = 'maintenance_mode';

function toBoolean(value) {
    return /^(1|true|yes|on)$/i.test(String(value ?? '').trim());
}

async function getMaintenanceModeEnabled() {
    await pool.ensureCoreSchema?.();

    const [rows] = await pool.execute(
        'SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1',
        [MAINTENANCE_SETTING_KEY]
    );

    return toBoolean(rows[0]?.setting_value);
}

async function setMaintenanceModeEnabled(enabled) {
    await pool.ensureCoreSchema?.();

    const value = enabled ? '1' : '0';
    await pool.execute(
        `INSERT INTO app_settings (setting_key, setting_value)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        [MAINTENANCE_SETTING_KEY, value]
    );

    return enabled;
}

module.exports = {
    getMaintenanceModeEnabled,
    setMaintenanceModeEnabled
};
