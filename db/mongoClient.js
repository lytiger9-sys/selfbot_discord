const { MongoClient } = require('mongodb');
require('dotenv').config();

const databaseName = process.env.MONGODB_DB_NAME || 'bot_db';
const uri = process.env.MONGODB_URI;

if (!uri) {
    throw new Error('MONGODB_URI must be configured before starting the bot.');
}

const client = new MongoClient(uri);
let databasePromise;

async function getDatabase() {
    if (!databasePromise) {
        databasePromise = client.connect().then(async () => {
            const database = client.db(databaseName);
            await ensureIndexes(database);
            return database;
        }).catch(error => {
            databasePromise = null;
            throw error;
        });
    }

    return databasePromise;
}

async function ensureIndexes(database) {
    await Promise.all([
        database.collection('licenses').createIndex({ expiry_date: 1 }),
        database.collection('licenses').createIndex({ user_id: 1 }),
        database.collection('partner_servers').createIndex({ user_id: 1, channel_id: 1 }, { unique: true }),
        database.collection('partner_servers').createIndex({ user_id: 1 }),
        database.collection('panel_messages').createIndex({ last_refreshed_at: 1 }),
        database.collection('admin_accounts').createIndex({ is_active: 1 })
    ]);
}

async function closeDatabase() {
    await client.close();
    databasePromise = null;
}

async function startSession() {
    await getDatabase();
    return client.startSession();
}

module.exports = {
    closeDatabase,
    getDatabase,
    startSession
};
