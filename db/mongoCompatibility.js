const { getDatabase, startSession } = require('./mongoClient');

const PRIMARY_KEYS = {
    admin_accounts: 'user_id',
    app_settings: 'setting_key',
    guild_templates: 'owner_id',
    licenses: 'id',
    panel_messages: 'message_id',
    partner_automation_settings: 'user_id',
    partner_servers: 'id',
    role_templates: 'owner_id',
    user_settings: 'user_id'
};

function normalize(sql) {
    return String(sql).replace(/\s+/g, ' ').trim();
}

function primaryKeyFor(table) {
    const key = PRIMARY_KEYS[table];
    if (!key) throw new Error(`Unsupported MongoDB collection: ${table}`);
    return key;
}

function parseValue(value, params, state) {
    const trimmed = value.trim();
    if (trimmed === '?') return params[state.index++];
    if (/^(TRUE|FALSE)$/i.test(trimmed)) return /^TRUE$/i.test(trimmed);
    if (/^(UTC_TIMESTAMP\(\)|CURRENT_TIMESTAMP)$/i.test(trimmed)) return new Date();
    if (/^NULL$/i.test(trimmed)) return null;
    if (/^'.*'$/s.test(trimmed)) return trimmed.slice(1, -1);
    return undefined;
}

function buildEqualityFilter(where, params, state) {
    const filter = {};
    const clauses = where.replace(/^WHERE\s+/i, '').split(/\s+AND\s+/i);
    for (const clause of clauses) {
        const equals = clause.match(/^`?(\w+)`?\s*=\s*\?$/i);
        if (equals) {
            filter[equals[1]] = params[state.index++];
            continue;
        }
        const bool = clause.match(/^`?(\w+)`?\s*=\s*(TRUE|FALSE)$/i);
        if (bool) {
            filter[bool[1]] = /^TRUE$/i.test(bool[2]);
            continue;
        }
        const nullable = clause.match(/^`?(\w+)`?\s+IS\s+(NOT\s+)?NULL$/i);
        if (nullable) {
            filter[nullable[1]] = nullable[2] ? { $ne: null } : null;
            continue;
        }
        throw new Error(`Unsupported MongoDB WHERE clause: ${clause}`);
    }
    return filter;
}

function parseColumns(value) {
    return value.split(',').map(column => column.trim().replace(/`/g, ''));
}

function splitSqlList(value) {
    const parts = [];
    let depth = 0;
    let current = '';

    for (const character of value) {
        if (character === '(') depth += 1;
        if (character === ')') depth = Math.max(0, depth - 1);

        if (character === ',' && depth === 0) {
            parts.push(current.trim());
            current = '';
            continue;
        }

        current += character;
    }

    if (current.trim()) parts.push(current.trim());
    return parts;
}

function buildDuplicateUpdate(statement, document) {
    const marker = statement.match(/\sON DUPLICATE KEY UPDATE\s+(.+)$/i);
    if (!marker) return null;

    const update = {};
    for (const assignment of splitSqlList(marker[1])) {
        const match = assignment.match(/^`?(\w+)`?\s*=\s*(.+)$/i);
        if (!match) continue;

        const [, field, expression] = match;
        const incoming = document[field];
        const coalesce = expression.match(/^COALESCE\(VALUES\(`?(\w+)`?\),\s*`?(\w+)`?\)$/i);

        if (coalesce) {
            const incomingField = coalesce[1];
            if (document[incomingField] !== null && document[incomingField] !== undefined) {
                update[field] = document[incomingField];
            }
            continue;
        }

        const valuesReference = expression.match(/^VALUES\(`?(\w+)`?\)$/i);
        if (valuesReference) {
            update[field] = document[valuesReference[1]];
            continue;
        }

        const literal = parseValue(expression, [], { index: 0 });
        if (literal !== undefined) update[field] = literal;
        else if (incoming !== undefined) update[field] = incoming;
    }

    return update;
}

function parseAssignments(value, params, state) {
    const set = {};
    for (const assignment of value.split(',')) {
        const match = assignment.trim().match(/^`?(\w+)`?\s*=\s*(.+)$/i);
        if (!match) throw new Error(`Unsupported MongoDB SET assignment: ${assignment}`);
        const parsed = parseValue(match[2], params, state);
        if (parsed !== undefined) set[match[1]] = parsed;
    }
    return set;
}

async function executeSelect(database, statement, params, options) {
    if (/^SELECT COUNT\(DISTINCT user_id\) AS active_users FROM licenses WHERE is_used = TRUE AND user_id IS NOT NULL AND expiry_date IS NOT NULL AND expiry_date > NOW\(\)$/i.test(statement)) {
        const userIds = await database.collection('licenses').distinct('user_id', {
            is_used: true,
            user_id: { $ne: null },
            expiry_date: { $gt: new Date() }
        }, { session: options.session });
        return [{ active_users: userIds.length }];
    }

    if (statement.includes('FROM user_settings us JOIN licenses l')) {
        const state = { index: 0 };
        const match = { token: { $ne: null } };
        if (/WHERE us\.user_id = \?/i.test(statement)) match.user_id = params[state.index++];
        return database.collection('user_settings').aggregate([
            { $match: match },
            {
                $lookup: {
                    from: 'licenses',
                    let: { userId: '$user_id' },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$user_id', '$$userId'] },
                                is_used: true,
                                expiry_date: { $gt: new Date() }
                            }
                        },
                        { $group: { _id: null, latest_expiry_date: { $max: '$expiry_date' } } }
                    ],
                    as: 'license_summary'
                }
            },
            { $unwind: '$license_summary' },
            { $project: { _id: 0, user_id: 1, token: 1, latest_expiry_date: '$license_summary.latest_expiry_date' } }
        ], { session: options.session }).toArray();
    }

    if (/^SELECT message_id, channel_id FROM panel_messages WHERE last_refreshed_at IS NULL OR last_refreshed_at <= \? ORDER BY COALESCE\(last_refreshed_at, created_at\) ASC$/i.test(statement)) {
        return database.collection('panel_messages').aggregate([
            {
                $match: {
                    $or: [
                        { last_refreshed_at: null },
                        { last_refreshed_at: { $lte: params[0] } }
                    ]
                }
            },
            { $addFields: { refresh_order: { $ifNull: ['$last_refreshed_at', '$created_at'] } } },
            { $sort: { refresh_order: 1 } },
            { $project: { _id: 0, message_id: 1, channel_id: 1 } }
        ], { session: options.session }).toArray();
    }

    const from = statement.match(/^SELECT (.+?) FROM (\w+)(?: WHERE (.+?))?(?: ORDER BY (.+?))?(?: LIMIT (\d+))?$/i);
    if (!from) throw new Error(`Unsupported MongoDB SELECT: ${statement}`);

    const [, fields, table, where = '', order = '', limit] = from;
    const state = { index: 0 };
    const filter = where ? buildEqualityFilter(where, params, state) : {};
    const projection = fields === '*' ? undefined : Object.fromEntries(
        parseColumns(fields).map(field => [field.replace(/^\w+\./, ''), 1])
    );
    const cursor = database.collection(table).find(filter, { projection, session: options.session });

    let priorityUserId = null;
    let normalizedOrder = order;
    const priorityOrder = order.match(/^CASE WHEN user_id = \? THEN 0 ELSE 1 END(?:,\s*(.+))?$/i);
    if (priorityOrder) {
        priorityUserId = String(params[state.index++]);
        normalizedOrder = priorityOrder[1] || '';
    }

    if (normalizedOrder) {
        const sort = {};
        for (const part of normalizedOrder.split(',')) {
            const match = part.trim().match(/^(\w+)(?:\s+(ASC|DESC))?$/i);
            if (!match) throw new Error(`Unsupported MongoDB ORDER BY: ${part}`);
            sort[match[1]] = String(match[2] || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
        }
        cursor.sort(sort);
    }
    if (limit) cursor.limit(Number(limit));
    const rows = await cursor.toArray();
    if (priorityUserId !== null) {
        rows.sort((left, right) => Number(right.user_id === priorityUserId) - Number(left.user_id === priorityUserId));
    }
    return rows;
}

async function executeInsert(database, statement, params, options) {
    const match = statement.match(/^INSERT INTO (\w+) \((.+?)\) VALUES \((.+?)\)(?: ON DUPLICATE KEY UPDATE .+)?$/i);
    if (!match) throw new Error(`Unsupported MongoDB INSERT: ${statement}`);

    const [, table, columns, values] = match;
    const state = { index: 0 };
    const document = {};
    const columnNames = parseColumns(columns);
    const valueExpressions = values.split(',');
    for (const [index, column] of columnNames.entries()) {
        const value = parseValue(valueExpressions[index], params, state);
        if (value !== undefined) document[column] = value;
    }

    const key = primaryKeyFor(table);
    if (document[key] === undefined) throw new Error(`Insert into ${table} requires ${key}.`);
    document._id = String(document[key]);
    const duplicateUpdate = /ON DUPLICATE KEY UPDATE/i.test(statement);
    const update = buildDuplicateUpdate(statement, document);
    if (update) {
        update[key] = document[key];
    }
    const result = await database.collection(table).updateOne(
        { _id: document._id },
        duplicateUpdate
            ? { $set: update || document, $setOnInsert: { created_at: new Date() } }
            : { $setOnInsert: document },
        { upsert: true, session: options.session }
    );
    return { affectedRows: result.upsertedCount || result.modifiedCount, insertId: document[key] };
}

async function executeUpdate(database, statement, params, options) {
    const match = statement.match(/^UPDATE (\w+) SET (.+?) WHERE (.+)$/i);
    if (!match) throw new Error(`Unsupported MongoDB UPDATE: ${statement}`);

    const [, table, assignments, where] = match;
    const state = { index: 0 };
    const set = parseAssignments(assignments, params, state);
    const filter = buildEqualityFilter(where, params, state);
    const result = await database.collection(table).updateMany(filter, { $set: set }, { session: options.session });
    return { affectedRows: result.modifiedCount };
}

async function executeDelete(database, statement, params, options) {
    const match = statement.match(/^DELETE FROM (\w+) WHERE (.+)$/i);
    if (!match) throw new Error(`Unsupported MongoDB DELETE: ${statement}`);

    const state = { index: 0 };
    const result = await database.collection(match[1]).deleteMany(
        buildEqualityFilter(match[2], params, state),
        { session: options.session }
    );
    return { affectedRows: result.deletedCount };
}

async function execute(sql, params = [], options = {}) {
    const statement = normalize(sql).replace(/ FOR UPDATE$/i, '');
    const database = await getDatabase();
    let result;
    if (/^SELECT /i.test(statement)) result = await executeSelect(database, statement, params, options);
    else if (/^INSERT /i.test(statement)) result = await executeInsert(database, statement, params, options);
    else if (/^UPDATE /i.test(statement)) result = await executeUpdate(database, statement, params, options);
    else if (/^DELETE /i.test(statement)) result = await executeDelete(database, statement, params, options);
    else throw new Error(`Unsupported MongoDB SQL compatibility command: ${statement}`);
    return [result];
}

async function getConnection() {
    const session = await startSession();
    let inTransaction = false;
    return {
        async beginTransaction() {
            session.startTransaction();
            inTransaction = true;
        },
        execute(sql, params) {
            return execute(sql, params, { session });
        },
        async commit() {
            if (inTransaction) await session.commitTransaction();
        },
        async rollback() {
            if (inTransaction) await session.abortTransaction();
        },
        release() {
            session.endSession();
        }
    };
}

module.exports = { execute, getConnection };
