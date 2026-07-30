const { v4: uuidv4 } = require('uuid');
const pool = require('../../db');
const { formatPreciseDateTime } = require('../../utils/dateTime');

const LIFETIME_DAYS_THRESHOLD = 99999;

function escapeXml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function formatDateTime(value) {
    return formatPreciseDateTime(value, '-');
}

function parseCheckboxFilter(searchParams, name, defaultValue = false) {
    const values = searchParams.getAll(name);
    if (values.length === 0) {
        return defaultValue;
    }

    if (values.some(value => /^(1|true|yes|on)$/i.test(String(value || '').trim()))) {
        return true;
    }

    if (values.some(value => /^(0|false|no|off)$/i.test(String(value || '').trim()))) {
        return false;
    }

    return defaultValue;
}

function parseDateFilter(searchParams, name) {
    const rawValue = String(searchParams.get(name) || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(rawValue) ? rawValue : '';
}

function parsePositiveIntegerFilter(value) {
    const rawValue = String(value ?? '').trim();
    if (!rawValue) {
        return '';
    }

    const parsed = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return '';
    }

    return String(parsed);
}

function normalizeLegacyStatus(rawStatus) {
    const status = String(rawStatus || '').trim().toLowerCase();
    const allowed = new Set(['all', 'active', 'expired', 'unused', 'used']);
    return allowed.has(status) ? status : 'all';
}

function getStatusSelection(searchParams) {
    const hasModernStatus = ['status_enabled', 'status_active', 'status_expired', 'status_unused'].some(name => searchParams.has(name));
    if (hasModernStatus) {
        return {
            statusEnabled: parseCheckboxFilter(searchParams, 'status_enabled', true),
            statusActive: parseCheckboxFilter(searchParams, 'status_active', true),
            statusExpired: parseCheckboxFilter(searchParams, 'status_expired', true),
            statusUnused: parseCheckboxFilter(searchParams, 'status_unused', true),
            legacyStatus: 'all'
        };
    }

    const legacyStatus = normalizeLegacyStatus(searchParams.get('status'));
    switch (legacyStatus) {
    case 'active':
        return { statusEnabled: true, statusActive: true, statusExpired: false, statusUnused: false, legacyStatus };
    case 'expired':
        return { statusEnabled: true, statusActive: false, statusExpired: true, statusUnused: false, legacyStatus };
    case 'unused':
        return { statusEnabled: true, statusActive: false, statusExpired: false, statusUnused: true, legacyStatus };
    case 'used':
        return { statusEnabled: true, statusActive: true, statusExpired: true, statusUnused: false, legacyStatus };
    default:
        return { statusEnabled: false, statusActive: false, statusExpired: false, statusUnused: false, legacyStatus: 'all' };
    }
}

function classifyLicenseRow(row, now = Date.now()) {
    const isUsed = Boolean(row.is_used);
    const expiryTime = row.expiry_date ? new Date(row.expiry_date).getTime() : null;

    if (!isUsed) {
        return 'unused';
    }

    if (expiryTime !== null && expiryTime <= now) {
        return 'expired';
    }

    return 'active';
}

function getLicenseStatusLabel(row) {
    switch (classifyLicenseRow(row)) {
    case 'expired':
        return '만료됨';
    case 'unused':
        return '미사용';
    default:
        return '활성';
    }
}

function buildLicenseStats(licenseRows) {
    const counts = licenseRows.reduce((accumulator, row) => {
        const status = classifyLicenseRow(row);

        accumulator.total += 1;
        accumulator[status] += 1;
        return accumulator;
    }, {
        total: 0,
        active: 0,
        expired: 0,
        unused: 0
    });

    return [
        { label: '전체', value: counts.total, sub: '조회된 라이센스' },
        { label: '활성', value: counts.active, sub: '현재 유효한 키' },
        { label: '만료됨', value: counts.expired, sub: '만료된 키' },
        { label: '미사용', value: counts.unused, sub: '아직 적용되지 않음' }
    ];
}

function getLicenseFilters(searchParams) {
    const q = String(searchParams.get('q') || '').trim();
    const durationEnabled = parseCheckboxFilter(searchParams, 'duration_enabled', false);
    const durationPermanentOnly = parseCheckboxFilter(searchParams, 'duration_permanent_only', false);
    const durationDays = parsePositiveIntegerFilter(searchParams.get('duration_days'));
    const expiryEnabled = parseCheckboxFilter(searchParams, 'expiry_enabled', false);
    const expiryDate = parseDateFilter(searchParams, 'expiry_date');
    const createdEnabled = parseCheckboxFilter(searchParams, 'created_enabled', false);
    const createdDate = parseDateFilter(searchParams, 'created_date');
    const statusSelection = getStatusSelection(searchParams);

    return {
        q,
        durationEnabled,
        durationPermanentOnly,
        durationDays,
        expiryEnabled,
        expiryDate,
        createdEnabled,
        createdDate,
        statusEnabled: statusSelection.statusEnabled,
        statusActive: statusSelection.statusActive,
        statusExpired: statusSelection.statusExpired,
        statusUnused: statusSelection.statusUnused,
        queryString: searchParams.toString(),
        legacyStatus: statusSelection.legacyStatus,
        status: statusSelection.legacyStatus
    };
}

function appendBooleanSearchParam(params, name, value) {
    if (typeof value !== 'boolean') {
        return;
    }

    params.set(name, value ? '1' : '0');
}

function buildLicenseSearchParams(filters = {}) {
    if (filters.queryString) {
        return new URLSearchParams(String(filters.queryString).replace(/^\?/, ''));
    }

    const params = new URLSearchParams();

    if (filters.q) {
        params.set('q', String(filters.q));
    }

    appendBooleanSearchParam(params, 'duration_enabled', filters.durationEnabled);
    appendBooleanSearchParam(params, 'duration_permanent_only', filters.durationPermanentOnly);

    if (typeof filters.durationDays === 'string' && filters.durationDays) {
        params.set('duration_days', filters.durationDays);
    }

    appendBooleanSearchParam(params, 'expiry_enabled', filters.expiryEnabled);
    if (filters.expiryDate) {
        params.set('expiry_date', filters.expiryDate);
    }

    appendBooleanSearchParam(params, 'status_enabled', filters.statusEnabled);
    appendBooleanSearchParam(params, 'status_active', filters.statusActive);
    appendBooleanSearchParam(params, 'status_expired', filters.statusExpired);
    appendBooleanSearchParam(params, 'status_unused', filters.statusUnused);

    appendBooleanSearchParam(params, 'created_enabled', filters.createdEnabled);
    if (filters.createdDate) {
        params.set('created_date', filters.createdDate);
    }

    if (filters.status && filters.status !== 'all') {
        params.set('status', String(filters.status));
    }

    return params;
}

function buildLicensePageUrl(filters = {}) {
    const queryString = buildLicenseSearchParams(filters).toString();
    return queryString ? `/admin/licenses?${queryString}` : '/admin/licenses';
}

function buildLicenseExportUrl(filters = {}) {
    const queryString = buildLicenseSearchParams(filters).toString();
    return queryString ? `/admin/licenses/export.xls?${queryString}` : '/admin/licenses/export.xls';
}

async function fetchRecentLicenses(filters = {}) {
    const whereClauses = [];
    const params = [];

    if (filters.q) {
        const like = `%${filters.q}%`;
        whereClauses.push('(id LIKE ? OR user_id LIKE ?)');
        params.push(like, like);
    }

    if (filters.durationEnabled) {
        if (filters.durationPermanentOnly) {
            whereClauses.push(`duration_days >= ${LIFETIME_DAYS_THRESHOLD}`);
        } else if (filters.durationDays) {
            whereClauses.push('duration_days = ?');
            params.push(Number.parseInt(filters.durationDays, 10));
        }
    }

    if (filters.expiryEnabled && filters.expiryDate) {
        whereClauses.push('DATE(expiry_date) = ?');
        params.push(filters.expiryDate);
    }

    if (filters.createdEnabled && filters.createdDate) {
        whereClauses.push('DATE(created_at) = ?');
        params.push(filters.createdDate);
    }

    if (filters.statusEnabled !== false) {
        const statusClauses = [];
        if (filters.statusActive) {
            statusClauses.push('(is_used = TRUE AND expiry_date IS NOT NULL AND expiry_date > NOW())');
        }
        if (filters.statusExpired) {
            statusClauses.push('(is_used = TRUE AND expiry_date IS NOT NULL AND expiry_date <= NOW())');
        }
        if (filters.statusUnused) {
            statusClauses.push('(is_used = FALSE)');
        }

        if (statusClauses.length === 1) {
            whereClauses.push(statusClauses[0]);
        } else if (statusClauses.length > 1) {
            whereClauses.push(`(${statusClauses.join(' OR ')})`);
        }
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
        `SELECT id, duration_days, is_used, user_id, start_date, expiry_date, created_at
         FROM licenses
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT 300`,
        params
    );

    return rows;
}

function createLicenseWorkbook(licenseRows) {
    const rows = [
        ['라이센스 ID', '기간', '상태', '적용 사용자', '시작일', '만료일', '생성일'],
        ...licenseRows.map(row => [
            row.id,
            Number(row.duration_days) >= LIFETIME_DAYS_THRESHOLD ? '영구' : `${row.duration_days}일`,
            getLicenseStatusLabel(row),
            row.user_id || '',
            formatDateTime(row.start_date),
            formatDateTime(row.expiry_date),
            formatDateTime(row.created_at)
        ])
    ];

    const xmlRows = rows.map(columns => `
      <Row>
        ${columns.map(value => `<Cell><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`).join('')}
      </Row>
    `).join('');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
  <Worksheet ss:Name="Licenses">
    <Table>
      ${xmlRows}
    </Table>
  </Worksheet>
</Workbook>`;

    return Buffer.from(xml, 'utf8');
}

async function createLicenses(durationValue, countValue) {
    const count = Number.parseInt(String(countValue || '').trim(), 10);
    if (Number.isNaN(count) || count <= 0) {
        throw new Error('LICENSE_COUNT_INVALID');
    }

    const durationRaw = String(durationValue || '').trim();
    let durationDays;

    if (durationRaw === '영구') {
        durationDays = LIFETIME_DAYS_THRESHOLD;
    } else {
        durationDays = Number.parseInt(durationRaw, 10);
        if (Number.isNaN(durationDays) || durationDays <= 0) {
            throw new Error('LICENSE_DURATION_INVALID');
        }
    }

    for (let index = 0; index < count; index += 1) {
        const id = uuidv4().split('-')[0].toUpperCase();
        await pool.execute('INSERT INTO licenses (id, duration_days) VALUES (?, ?)', [id, durationDays]);
    }

    return { count, durationDays };
}

async function deleteLicenseById(licenseId) {
    const normalizedId = String(licenseId || '').trim();
    if (!normalizedId) {
        throw new Error('LICENSE_ID_REQUIRED');
    }

    const [result] = await pool.execute('DELETE FROM licenses WHERE id = ?', [normalizedId]);
    if (!result?.affectedRows) {
        throw new Error('LICENSE_NOT_FOUND');
    }
}

module.exports = {
    buildLicenseExportUrl,
    buildLicensePageUrl,
    buildLicenseStats,
    createLicenseWorkbook,
    createLicenses,
    deleteLicenseById,
    fetchRecentLicenses,
    formatDateTime,
    getLicenseFilters,
    getLicenseStatusLabel
};
