const { sendTemporaryMessage } = require('../../utils/commandUtils');

const MAX_MESSAGES = 30;

function normalizeChannelId(rawValue) {
    const value = String(rawValue || '').trim();
    return value.replace(/[<#>]/g, '');
}

function isValidChannelId(value) {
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
    if (args.length < 2) {
        return { error: '사용법: `!복사 채널id 메시지개수`' };
    }

    const channelId = normalizeChannelId(args[0]);
    if (!isValidChannelId(channelId)) {
        return { error: '올바른 채널 ID를 입력해 주세요.' };
    }

    const messageCount = parseInt(args[1], 10);
    if (isNaN(messageCount) || messageCount < 1) {
        return { error: '메시지 개수는 1 이상의 숫자여야 합니다.' };
    }

    if (messageCount > MAX_MESSAGES) {
        return { error: `메시지 개수는 최대 ${MAX_MESSAGES}개까지 가능합니다.` };
    }

    return { channelId, messageCount };
}

async function copyChannelSettings(sourceChannel, targetChannel) {
    const payload = {
        name: sourceChannel.name,
        topic: sourceChannel.topic || undefined,
        nsfw: sourceChannel.nsfw,
        position: getChannelPosition(targetChannel),
        permissionOverwrites: serializePermissionOverwrites(sourceChannel),
        rateLimitPerUser: sourceChannel.rateLimitPerUser || 0,
        reason: 'Copying channel settings'
    };

    if (sourceChannel.type === 'GUILD_VOICE' || sourceChannel.type === 'GUILD_STAGE_VOICE') {
        payload.bitrate = typeof sourceChannel.bitrate === 'number' ? sourceChannel.bitrate : undefined;
        payload.userLimit = typeof sourceChannel.userLimit === 'number' ? sourceChannel.userLimit : 0;
    }

    await targetChannel.edit(payload);
}

async function fetchMessages(channel, count) {
    const messages = [];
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

    // 첨부파일 처리
    if (originalMessage.attachments?.size > 0) {
        for (const attachment of originalMessage.attachments.values()) {
            if (attachment.contentType?.startsWith('image/')) {
                // 이미지는 URL로 첨부
                options.attachments.push(attachment.url);
            } else {
                // 기타 파일은 파일로 첨부
                try {
                    const response = await fetch(attachment.url);
                    const buffer = await response.buffer();
                    options.files.push({ attachment: buffer, name: attachment.name });
                } catch (error) {
                    console.error('[CopyChannel] 첨부파일 다운로드 실패:', error.message);
                    options.attachments.push(attachment.url);
                }
            }
        }
    }

    try {
        await channel.send(options);
    } catch (error) {
        console.error('[CopyChannel] 메시지 전송 실패:', error.message);
    }
}

async function copyMessages(sourceChannel, targetChannel, count) {
    const messages = await fetchMessages(sourceChannel, count);
    const reversed = messages.reverse();

    for (let i = 0; i < reversed.length; i++) {
        if (i > 0) {
            // Rate Limit 방지
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        await sendCopiedMessage(targetChannel, reversed[i]);
    }

    return reversed.length;
}

module.exports = {
    name: '!복사 채널',
    description: '`!복사 채널 메시지개수`: 해당 채널의 권한, 설정을 복사하고 메시지를 가져옵니다. (최대 30개)',
    async execute(message, args) {
        if (!message.guild) {
            return sendTemporaryMessage(message.channel, '❌ 서버 안에서만 사용할 수 있습니다.', 3000);
        }

        const parsed = parseArgs(args);
        if (parsed.error) {
            return sendTemporaryMessage(message.channel, `❌ ${parsed.error}`, 3000);
        }

        const { channelId, messageCount } = parsed;

        // 현재 채널 확인
        const targetChannel = message.channel;
        if (!targetChannel.isText()) {
            return sendTemporaryMessage(message.channel, '❌ 텍스트 채널에서만 사용할 수 있습니다.', 3000);
        }

        // 소스 채널 가져오기
        let sourceChannel;
        try {
            const cached = message.client.channels.cache.get(channelId);
            if (cached) {
                sourceChannel = cached;
            } else {
                sourceChannel = await message.client.channels.fetch(channelId);
            }
        } catch (error) {
            return sendTemporaryMessage(message.channel, '❌ 해당 채널을 찾을 수 없습니다.', 3000);
        }

        if (!sourceChannel) {
            return sendTemporaryMessage(message.channel, '❌ 해당 채널을 찾을 수 없습니다.', 3000);
        }

        // 같은 서버인지 확인
        if (sourceChannel.guild?.id !== message.guild.id) {
            return sendTemporaryMessage(message.channel, '❌ 같은 서버의 채널만 복사할 수 있습니다.', 3000);
        }

        if (!sourceChannel.isText()) {
            return sendTemporaryMessage(message.channel, '❌ 텍스트 채널만 복사할 수 있습니다.', 3000);
        }

        try {
            await sendTemporaryMessage(message.channel, `⏳ 채널 설정 복사 중...`, 3000);

            // 1. 채널 설정 복사
            await copyChannelSettings(sourceChannel, targetChannel);

            // 2. 메시지 복사
            await sendTemporaryMessage(message.channel, `⏳ 메시지 ${messageCount}개 복사 중...`, 3000);
            const copiedCount = await copyMessages(sourceChannel, targetChannel, messageCount);

            await sendTemporaryMessage(
                message.channel,
                `✅ 완료!\n- 채널 설정 복사 완료\n- 메시지 ${copiedCount}개 복사 완료`,
                3000
            );
        } catch (error) {
            console.error('[CopyChannel]', error);
            await sendTemporaryMessage(message.channel, `❌ 복사 중 오류가 발생했습니다: ${error.message}`, 3000);
        }
    }
};
