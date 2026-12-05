const database = require('./db/mongoCompatibility');
const { getDatabase } = require('./db/mongoClient');

async function ensureCoreSchema() {
    await getDatabase();
}

module.exports = {
    ...database,
    ensureCoreSchema
};
