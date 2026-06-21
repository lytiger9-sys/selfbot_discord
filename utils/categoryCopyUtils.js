const { runDiscordAction } = require('./commandUtils');

function getChannelPosition(channel) {
    if (typeof channel?.rawPosition === 'number') {
        return channel.rawPosition;
    }

    if (typeof channel?.position === 'number') {
        return channel.position;
    }

    return 0;
}

function serializeCategoryPermissionOverwrites(category) {
    return [...(category.permissionOverwrites?.cache || [])].map(overwrite => ({
        id: overwrite.id,
        type: overwrite.type,
        allow: overwrite.allow.bitfield.toString(),
        deny: overwrite.deny.bitfield.toString()
    }));
}

async function cloneCategoryChannel(category) {
    if (!category || category.type !== 'GUILD_CATEGORY' || !category.guild) {
        return null;
    }

    const guild = category.guild;
    const sourcePosition = getChannelPosition(category);

    const createdCategory = await runDiscordAction(() => guild.channels.create(category.name, {
        type: 'GUILD_CATEGORY',
        position: sourcePosition + 1,
        permissionOverwrites: serializeCategoryPermissionOverwrites(category),
        reason: 'Cloning category'
    }));

    return createdCategory;
}

module.exports = {
    cloneCategoryChannel
};
