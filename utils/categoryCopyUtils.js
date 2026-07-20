const { runDiscordAction } = require('./commandUtils');

// Discord Rate Limit 방지용 딜레이
const CHANNEL_CREATE_DELAY_MS = 1000; // 채널당 1초 딜레이

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function getChannelPosition(channel) {
    if (typeof channel?.rawPosition === 'number') {
        return channel.rawPosition;
    }
    if (typeof channel?.position === 'number') {
        return channel.position;
    }
    return 0;
}

function serializePermissionOverwrites(channel) {
    return [...(channel.permissionOverwrites?.cache?.values() || [])].map(overwrite => ({
        id: overwrite.id,
        type: overwrite.type,
        allow: overwrite.allow.bitfield ? overwrite.allow.bitfield.toString() : '0',
        deny: overwrite.deny.bitfield ? overwrite.deny.bitfield.toString() : '0'
    }));
}

async function cloneCategoryChannel(category) {
    if (!category || category.type !== 'GUILD_CATEGORY' || !category.guild) {
        return null;
    }

    const guild = category.guild;
    const sourcePosition = getChannelPosition(category);

    const createdCategory = await runDiscordAction(() =>
        guild.channels.create(category.name, {
            type: 'GUILD_CATEGORY',
            position: sourcePosition,
            permissionOverwrites: serializePermissionOverwrites(category),
            reason: 'Cloning category'
        })
    );

    return createdCategory;
}

function buildChildCreatePayload(sourceChild, position) {
    const payload = {
        type: sourceChild.type,
        permissionOverwrites: serializePermissionOverwrites(sourceChild),
        position
    };

    if (sourceChild.topic) payload.topic = sourceChild.topic;
    if (sourceChild.nsfw) payload.nsfw = true;
    if (typeof sourceChild.bitrate === 'number') payload.bitrate = sourceChild.bitrate;
    if (typeof sourceChild.userLimit === 'number') payload.userLimit = sourceChild.userLimit;
    if (typeof sourceChild.rateLimitPerUser === 'number') payload.rateLimitPerUser = sourceChild.rateLimitPerUser;

    return payload;
}

async function cloneCategoryWithChildren(category) {
    if (!category || category.type !== 'GUILD_CATEGORY' || !category.guild) {
        return null;
    }

    const guild = category.guild;

    const sourceChildren = [...guild.channels.cache.values()]
        .filter(channel => channel.parentId === category.id)
        .sort((a, b) => getChannelPosition(a) - getChannelPosition(b));

    const createdCategory = await cloneCategoryChannel(category);
    if (!createdCategory) {
        return null;
    }

    const createdChildren = [];

    for (let i = 0; i < sourceChildren.length; i++) {
        const sourceChild = sourceChildren[i];

        // 첫 번째 채널 외에는 딜레이 후 생성 (Rate Limit 방지)
        if (i > 0) {
            await delay(CHANNEL_CREATE_DELAY_MS);
        }

        try {
            const createdChild = await runDiscordAction(() =>
                guild.channels.create(sourceChild.name, {
                    ...buildChildCreatePayload(sourceChild, getChannelPosition(sourceChild)),
                    parent: createdCategory.id,
                    reason: 'Cloning child channel under cloned category'
                })
            );

            if (createdChild) {
                createdChildren.push(createdChild);
            }
        } catch (error) {
            console.error('[CategoryCopy] 자식 채널 복제 실패:', sourceChild.id, error.message);
        }
    } // <- 누락되었던 for 루프 닫는 괄호 추가

    return {
        category: createdCategory,
        children: createdChildren
    };
}

module.exports = {
    cloneCategoryChannel,
    cloneCategoryWithChildren
};