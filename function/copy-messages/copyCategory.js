const { sendTemporaryMessage } = require('../../utils/commandUtils');

const MAX_MESSAGES = 30;

function normalizeCategoryId(rawValue) {
    const value = String(rawValue || '').trim();
    return value.replace(/[<#>]/g, '');
}

function isValidCategoryId(value) {
    return /^\d{17,20}$/.test(value);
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

function parseArgs(args) {
    if (args.length < 1) {
        return { error: '사용법: `!복사 카테고리id 메시지개수`' };
    }

    const categoryId = normalizeCategoryId(args[0]);
    if (!isValidCategoryId(categoryId)) {
        return { error: '올바른 카테고리 ID를 입력해 주세요.' };
    }

    const messageCount = args[1] ? parseInt(args[1], 10) : 0;
    if (isNaN(messageCount) || messageCount < 0) {
        return { error: '메시지 개수는 0 이상의 숫자여야 합니다.' };
    }

    if (messageCount > MAX_MESSAGES) {
        return { error: `메시지 개수는 최대 ${MAX_MESSAGES}개까지 가능합니다.` };
    }

    return { categoryId, messageCount };
}

async function deleteChannelSafely(channel) {
    try {
        if (channel.isText()) {
            // 스레드가 있으면 먼저 삭제
            const threads = await channel.threads.fetch();
            for (const thread of threads.threads.values()) {
                await thread.delete('Copying category - removing existing channels').catch(() => {});
            }
        }
        await channel.delete('Copying category - removing existing channels');
        return true;
    } catch (error) {
        console.error('[CopyCategory] 채널 삭제 실패:', channel.id, error.message);
        return false;
    }
}

async function copyCategorySettings(sourceCategory, targetCategory) {
    const payload = {
        name: sourceCategory.name,
        position: getChannelPosition(targetCategory),
        permissionOverwrites: serializePermissionOverwrites(sourceCategory),
        reason: 'Copying category settings'
    };

    await targetCategory.edit(payload);
}

function buildChildChannelPayload(sourceChannel, parentId) {
    const payload = {
        type: sourceChannel.type,
        permissionOverwrites: serializePermissionOverwrites(sourceChannel),
        position: getChannelPosition(sourceChannel),
        parent: parentId,
        reason: 'Copying channel under cloned category'
    };

    if (sourceChannel.isText()) {
        if (sourceChannel.topic) payload.topic = sourceChannel.topic;
        if (sourceChannel.nsfw) payload.nsfw = sourceChannel.nsfw;
        if (typeof sourceChannel.rateLimitPerUser === 'number') {
            payload.rateLimitPerUser = sourceChannel.rateLimitPerUser;
        }
    } else if (sourceChannel.isVoice()) {
        if (typeof sourceChannel.bitrate === 'number') payload.bitrate = sourceChannel.bitrate;
        if (typeof sourceChannel.userLimit === 'number') payload.userLimit = sourceChannel.userLimit;
    }

    return payload;
}

async function fetchMessages(channel, count) {
    const messages = [];
    if (count === 0) return messages;

    let lastId = null;

    while (messages.length < count) {
        const options = { limit: Math.min(100, count - messages.length) };
        if (lastId) {
            options.before = lastId;
        }

        const fetched = await channel.messages.fetch(options);
        if (fetched.size === 0) break;

        for (const [id, message] of fetched) {
            messages.push(message);
            lastId = id;
        }

        if (fetched.size < options.limit) break;
    }

    return messages;
}

async function sendCopiedMessage(channel, originalMessage) {
    const options = {
        content: originalMessage.content || undefined,
        embeds: originalMessage.embeds?.map(e => e.toJSON()),
        attachments: [],
        files: [],
        allowedMentions: { parse: ['users', 'roles', 'everyone'] },
        thread: null
    };

    if (originalMessage.attachments?.size > 0) {
        for (const attachment of originalMessage.attachments.values()) {
            if (attachment.contentType?.startsWith('image/')) {
                options.attachments.push(attachment.url);
            } else {
                try {
                    const response = await fetch(attachment.url);
                    const buffer = await response.buffer();
                    options.files.push({ attachment: buffer, name: attachment.name });
                } catch (error) {
                    console.error('[CopyCategory] 첨부파일 다운로드 실패:', error.message);
                    options.attachments.push(attachment.url);
                }
            }
        }
    }

    try {
        await channel.send(options);
    } catch (error) {
        console.error('[CopyCategory] 메시지 전송 실패:', error.message);
    }
}

async function copyMessagesToChannel(sourceChannel, targetChannel, count) {
    if (count === 0) return 0;

    const messages = await fetchMessages(sourceChannel, count);
    const reversed = messages.reverse();

    for (let i = 0; i < reversed.length; i++) {
        if (i > 0) {
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        await sendCopiedMessage(targetChannel, reversed[i]);
    }

    return reversed.length;
}

async function copyAllChannels(sourceCategory, targetCategory, messageCount) {
    const guild = targetCategory.guild;

    // 소스 카테고리 하위 채널 가져오기
    const sourceChannels = [...guild.channels.cache.values()]
        .filter(ch => ch.parentId === sourceCategory.id)
        .sort((a, b) => getChannelPosition(a) - getChannelPosition(b));

    const createdChannels = [];

    for (let i = 0; i < sourceChannels.length; i++) {
        const sourceChannel = sourceChannels[i];

        // 채널 생성 딜레이
        if (i > 0) {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }

        try {
            const created = await guild.channels.create(
                sourceChannel.name,
                buildChildChannelPayload(sourceChannel, targetCategory.id)
            );
            createdChannels.push({ source: sourceChannel, created });
            console.log(`[CopyCategory] 채널 생성: ${sourceChannel.name} -> ${created.name}`);
        } catch (error) {
            console.error('[CopyCategory] 채널 생성 실패:', sourceChannel.name, error.message);
        }
    }

    // 메시지 복사 (채널 생성 후 순차적으로)
    let totalMessages = 0;
    for (let i = 0; i < createdChannels.length; i++) {
        const { source, created } = createdChannels[i];

        // 메시지 복사 딜레이
        if (i > 0) {
            await new Promise(resolve => setTimeout(resolve, 500));
        }

        if (messageCount > 0 && created.isText()) {
            const count = await copyMessagesToChannel(source, created, messageCount);
            totalMessages += count;
        }
    }

    return { channelCount: createdChannels.length, messageCount: totalMessages };
}

module.exports = {
    name: '!복사 카테고리',
    description: '`!복사 카테고리 메시지개수`: 이 카테고리 하위 채널을 삭제하고, 지정한 카테고리를 복사합니다. (최대 30개)',
    async execute(message, args) {
        if (!message.guild) {
            return sendTemporaryMessage(message.channel, '❌ 서버 안에서만 사용할 수 있습니다.', 3000);
        }

        if (!message.member?.permissions?.has('ADMINISTRATOR')) {
            return sendTemporaryMessage(message.channel, '❌ 관리자 권한이 필요합니다.', 3000);
        }

        const parsed = parseArgs(args);
        if (parsed.error) {
            return sendTemporaryMessage(message.channel, `❌ ${parsed.error}`, 3000);
        }

        const { categoryId, messageCount } = parsed;

        // 현재 채널이 속한 카테고리 확인
        const targetCategory = message.channel.parent;
        if (!targetCategory) {
            return sendTemporaryMessage(
                message.channel,
                '❌ 이 명령어는 카테고리 하위 채널에서만 사용할 수 있습니다.',
                3000
            );
        }

        // 소스 카테고리 가져오기
        let sourceCategory;
        try {
            const cached = message.client.channels.cache.get(categoryId);
            if (cached) {
                sourceCategory = cached;
            } else {
                sourceCategory = await message.client.channels.fetch(categoryId);
            }
        } catch (error) {
            return sendTemporaryMessage(message.channel, '❌ 해당 카테고리를 찾을 수 없습니다.', 3000);
        }

        if (!sourceCategory || sourceCategory.type !== 'GUILD_CATEGORY') {
            return sendTemporaryMessage(message.channel, '❌ 카테고리가 아닙니다.', 3000);
        }

        if (sourceCategory.guild?.id !== message.guild.id) {
            return sendTemporaryMessage(message.channel, '❌ 같은 서버의 카테고리만 복사할 수 있습니다.', 3000);
        }

        try {
            // 1. 소스 카테고리 하위 채널 수 확인
            const sourceChannels = [...message.guild.channels.cache.values()]
                .filter(ch => ch.parentId === sourceCategory.id);

            if (sourceChannels.length === 0) {
                return sendTemporaryMessage(message.channel, '❌ 소스 카테고리에 복사할 채널이 없습니다.', 3000);
            }

            await sendTemporaryMessage(
                message.channel,
                `⏳ 시작합니다...\n- 소스 카테고리: ${sourceCategory.name}\n- 채널 수: ${sourceChannels.length}개\n- 메시지 수: ${messageCount}개/채널`,
                5000
            );

            // 2. 대상 카테고리 하위 채널 삭제
            await sendTemporaryMessage(message.channel, '⏳ 기존 채널 삭제 중...', 3000);

            const targetChannels = [...message.guild.channels.cache.values()]
                .filter(ch => ch.parentId === targetCategory.id)
                .sort((a, b) => getChannelPosition(b) - getChannelPosition(a));

            for (const channel of targetChannels) {
                await deleteChannelSafely(channel);
                await new Promise(resolve => setTimeout(resolve, 500));
            }

            // 3. 카테고리 설정 복사
            await sendTemporaryMessage(message.channel, '⏳ 카테고리 설정 복사 중...', 3000);
            await copyCategorySettings(sourceCategory, targetCategory);

            // 4. 채널 및 메시지 복사
            await sendTemporaryMessage(message.channel, '⏳ 채널 생성 및 메시지 복사 중...', 3000);
            const result = await copyAllChannels(sourceCategory, targetCategory, messageCount);

            await sendTemporaryMessage(
                message.channel,
                `✅ 완료!\n- 카테고리 설정 복사 완료\n- 채널 ${result.channelCount}개 복사\n- 총 ${result.messageCount}개 메시지 복사`,
                3000
            );
        } catch (error) {
            console.error('[CopyCategory]', error);
            await sendTemporaryMessage(message.channel, `❌ 복사 중 오류가 발생했습니다: ${error.message}`, 3000);
        }
    }
};
