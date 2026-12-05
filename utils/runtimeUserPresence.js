const { refreshAdminClientPresence } = require('./adminClientManager');
const { refreshLicensedUserPresence } = require('./licensedUserManager');

async function refreshRuntimeUserPresence(userId) {
    if (await refreshAdminClientPresence(userId)) {
        return true;
    }

    return refreshLicensedUserPresence(userId);
}

module.exports = {
    refreshRuntimeUserPresence
};
