// Discord Rate Limit 방지용 딜레이
const CHANNEL_CREATE_DELAY_MS = 1000;
const ROLE_CREATE_DELAY_MS = 500;
const CATEGORY_CREATE_DELAY_MS = 1000;
const CHANNEL_DELETE_DELAY_MS = 300;
const ROLE_DELETE_DELAY_MS = 300;
const CATEGORY_DELETE_DELAY_MS = 300;

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

const {
    runDiscordAction
} = require('./commandUtils');

const TEXT_CHANNEL_TYPES = new Set(['GUILD_TEXT', 'GUILD_NEWS']);
const VOICE_CHANNEL_TYPES = new Set(['GUILD_VOICE', 'GUILD_STAGE_VOICE']);

function getChannelPosition(channel) {
    return typeof channel.rawPosition === 'number'
        ? channel.rawPosition
        : channel.position || 0;
}

function isTextChannelType(type) {
    return TEXT_CHANNEL_TYPES.has(type);
}

function isVoiceChannelType(type) {
    return VOICE_CHANNEL_TYPES.has(type);
}

function serializePermissionOverwrites(channel, sourceGuildId) {
    return channel.permissionOverwrites.cache
        .filter(overwrite => overwrite.id === sourceGuildId || overwrite.type === 'role')
        .map(overwrite => ({
            sourceId: overwrite.id,
            type: overwrite.type,
            allow: overwrite.allow.bitfield.toString(),
            deny: overwrite.deny.bitfield.toString()
        }));
}

function resolvePermissionOverwrites(overwrites, sourceGuildId, targetGuildId, roleMap) {
    return overwrites
        .map(overwrite => {
            const mappedId = overwrite.sourceId === sourceGuildId
                ? targetGuildId
                : roleMap.get(overwrite.sourceId);

            if (!mappedId) return null;

            return {
                id: mappedId,
                type: overwrite.type,
                allow: overwrite.allow,
                deny: overwrite.deny
            };
        })
        .filter(Boolean);
}

function extractTemplateChannels(guild, channelTypes) {
    return guild.channels.cache
        .filter(channel => channelTypes.has(channel.type))
        .sort((left, right) => {
            const leftParent = left.parent ? getChannelPosition(left.parent) : Number.MAX_SAFE_INTEGER;
            const rightParent = right.parent ? getChannelPosition(right.parent) : Number.MAX_SAFE_INTEGER;

            if (leftParent !== rightParent) return leftParent - rightParent;

            const leftPosition = getChannelPosition(left);
            const rightPosition = getChannelPosition(right);
            if (leftPosition !== rightPosition) return leftPosition - rightPosition;

            return String(left.type).localeCompare(String(right.type));
        });
}

function extractTemplateFromGuild(guild) {
    const roles = guild.roles.cache
        .filter(role => role.id !== guild.id && !role.managed)
        .sort((left, right) => left.position - right.position)
        .map(role => ({
            sourceId: role.id,
            name: role.name,
            color: role.color,
            hoist: role.hoist,
            mentionable: role.mentionable,
            permissions: role.permissions.bitfield.toString(),
            position: role.position
        }));

    const categories = guild.channels.cache
        .filter(channel => channel.type === 'GUILD_CATEGORY')
        .sort((left, right) => getChannelPosition(left) - getChannelPosition(right))
        .map(channel => ({
            sourceId: channel.id,
            name: channel.name,
            position: getChannelPosition(channel),
            permissionOverwrites: serializePermissionOverwrites(channel, guild.id)
        }));

    const templateChannels = extractTemplateChannels(
        guild,
        new Set([...TEXT_CHANNEL_TYPES, ...VOICE_CHANNEL_TYPES])
    ).map(channel => ({
        sourceId: channel.id,
        name: channel.name,
        type: channel.type,
        parentSourceId: channel.parentId || null,
        position: getChannelPosition(channel),
        permissionOverwrites: serializePermissionOverwrites(channel, guild.id),
        ...(isTextChannelType(channel.type)
            ? {
                topic: channel.topic || '',
                nsfw: Boolean(channel.nsfw),
                rateLimitPerUser: channel.rateLimitPerUser || 0
            }
            : {
                bitrate: typeof channel.bitrate === 'number' ? channel.bitrate : null,
                userLimit: typeof channel.userLimit === 'number' ? channel.userLimit : 0,
                rtcRegion: channel.rtcRegion ?? null,
                topic: channel.type === 'GUILD_STAGE_VOICE' ? (channel.topic || '') : ''
            })
    }));

    return {
        sourceGuildId: guild.id,
        sourceGuildName: guild.name,
        roles,
        categories,
        textChannels: templateChannels.filter(channel => isTextChannelType(channel.type)),
        voiceChannels: templateChannels.filter(channel => isVoiceChannelType(channel.type))
    };
}

function getCategoryPositionMap(categories) {
    return new Map(categories.map(category => [category.sourceId, category.position]));
}

function createChannelCreationOptions(channelData, template, guildId, roleMap, categoryMap) {
    const baseOptions = {
        type: channelData.type,
        position: channelData.position,
        parent: channelData.parentSourceId ? categoryMap.get(channelData.parentSourceId) : undefined,
        permissionOverwrites: resolvePermissionOverwrites(
            channelData.permissionOverwrites,
            template.sourceGuildId,
            guildId,
            roleMap
        ),
        reason: 'Applying saved server template'
    };

    if (isTextChannelType(channelData.type)) {
        return {
            ...baseOptions,
            topic: channelData.topic || undefined,
            nsfw: channelData.nsfw,
            rateLimitPerUser: channelData.rateLimitPerUser
        };
    }

    return {
        ...baseOptions,
        topic: channelData.type === 'GUILD_STAGE_VOICE' ? (channelData.topic || undefined) : undefined,
        bitrate: typeof channelData.bitrate === 'number' ? channelData.bitrate : undefined,
        userLimit: typeof channelData.userLimit === 'number' ? channelData.userLimit : undefined,
        rtcRegion: channelData.rtcRegion ?? undefined
    };
}

async function applyTemplateToGuild(guild, template) {
    const removableChannels = guild.channels.cache
        .filter(channel => [
            'GUILD_TEXT',
            'GUILD_NEWS',
            'GUILD_VOICE',
            'GUILD_STAGE_VOICE'
        ].includes(channel.type))
        .sort((left, right) => getChannelPosition(right) - getChannelPosition(left));

    const removableCategories = guild.channels.cache
        .filter(channel => channel.type === 'GUILD_CATEGORY')
        .sort((left, right) => getChannelPosition(right) - getChannelPosition(left));

    for (let i = 0; i < removableChannels.length; i++) {
        if (i > 0) await delay(CHANNEL_DELETE_DELAY_MS);
        await runDiscordAction(() => removableChannels[i].delete('Applying saved server template').catch(() => null));
    }

    for (let i = 0; i < removableCategories.length; i++) {
        if (i > 0) await delay(CATEGORY_DELETE_DELAY_MS);
        await runDiscordAction(() => removableCategories[i].delete('Applying saved server template').catch(() => null));
    }

    const removableRoles = guild.roles.cache
        .filter(role => role.id !== guild.id && !role.managed)
        .sort((left, right) => left.position - right.position);

    for (let i = 0; i < removableRoles.length; i++) {
        if (i > 0) await delay(ROLE_DELETE_DELAY_MS);
        await runDiscordAction(() => removableRoles[i].delete('Applying saved server template').catch(() => null));
    }

    const roleMap = new Map();

    for (let i = 0; i < (template.roles || []).length; i++) {
        const roleData = template.roles[i];
        if (i > 0) await delay(ROLE_CREATE_DELAY_MS);
        const createdRole = await runDiscordAction(() => guild.roles.create({
            name: roleData.name,
            color: roleData.color,
            hoist: roleData.hoist,
            mentionable: roleData.mentionable,
            permissions: roleData.permissions,
            reason: 'Applying saved server template'
        }));

        roleMap.set(roleData.sourceId, createdRole.id);
    }

    const rolePositions = (template.roles || [])
        .map(roleData => ({
            role: roleMap.get(roleData.sourceId),
            position: roleData.position
        }))
        .filter(role => role.role);

    if (rolePositions.length > 0) {
        await runDiscordAction(() => guild.roles.setPositions(rolePositions));
    }

    const categoryMap = new Map();

    for (let i = 0; i < (template.categories || []).length; i++) {
        if (i > 0) await delay(CATEGORY_CREATE_DELAY_MS);
        const categoryData = template.categories[i];
        const createdCategory = await runDiscordAction(() => guild.channels.create(categoryData.name, {
            type: 'GUILD_CATEGORY',
            position: categoryData.position,
            permissionOverwrites: resolvePermissionOverwrites(
                categoryData.permissionOverwrites,
                template.sourceGuildId,
                guild.id,
                roleMap
            ),
            reason: 'Applying saved server template'
        }));

        categoryMap.set(categoryData.sourceId, createdCategory.id);
    }

    const categoryPositionMap = getCategoryPositionMap(template.categories || []);
    const templateChannels = [
        ...(template.textChannels || []).map((channelData, index) => ({ ...channelData, __kind: 'text', __index: index })),
        ...(template.voiceChannels || []).map((channelData, index) => ({ ...channelData, __kind: 'voice', __index: index }))
    ].sort((left, right) => {
        const leftParent = left.parentSourceId
            ? categoryPositionMap.get(left.parentSourceId) ?? Number.MAX_SAFE_INTEGER
            : Number.MAX_SAFE_INTEGER;
        const rightParent = right.parentSourceId
            ? categoryPositionMap.get(right.parentSourceId) ?? Number.MAX_SAFE_INTEGER
            : Number.MAX_SAFE_INTEGER;

        if (leftParent !== rightParent) return leftParent - rightParent;

        if (left.position !== right.position) return left.position - right.position;

        if (left.__kind !== right.__kind) {
            return left.__kind === 'text' ? -1 : 1;
        }

        return left.__index - right.__index;
    });

    for (let i = 0; i < templateChannels.length; i++) {
        if (i > 0) await delay(CHANNEL_CREATE_DELAY_MS);
        const channelData = templateChannels[i];
        await runDiscordAction(() => guild.channels.create(
            channelData.name,
            createChannelCreationOptions(channelData, template, guild.id, roleMap, categoryMap)
        ));
    }
}

module.exports = {
    applyTemplateToGuild,
    extractTemplateFromGuild
};