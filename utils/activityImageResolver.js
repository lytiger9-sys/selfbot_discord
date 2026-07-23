const { normalizeOptionalText } = require('./activitySettings');

const HTTP_PROTOCOLS = new Set(['http:', 'https:']);
const LEGACY_STABLE_IMAGE_PREFIXES = ['mp:', 'external/', 'youtube:', 'spotify:', 'twitch:'];
const STABLE_IMAGE_ID_PATTERN = /^[0-9]{17,19}$/;
const CHANNEL_MESSAGE_REFERENCE_PATTERN = /^\s*([0-9]{17,20})\s+([0-9]{17,20})\s*$/;

function createImageInputError(code, message, cause) {
    const error = new Error(message);
    error.code = code;

    if (cause) {
        error.cause = cause;
    }

    return error;
}

function isHttpUrl(value) {
    const text = normalizeOptionalText(value);

    if (!text) {
        return false;
    }

    try {
        const parsed = new URL(text);
        return HTTP_PROTOCOLS.has(parsed.protocol);
    } catch (error) {
        return false;
    }
}

function isLegacyStableImageReference(value) {
    const text = normalizeOptionalText(value);

    if (!text) {
        return false;
    }

    if (STABLE_IMAGE_ID_PATTERN.test(text)) {
        return true;
    }

    return LEGACY_STABLE_IMAGE_PREFIXES.some(prefix => text.startsWith(prefix));
}

function isChannelMessageReference(value) {
    const text = normalizeOptionalText(value);
    return Boolean(text && CHANNEL_MESSAGE_REFERENCE_PATTERN.test(text));
}

function parseChannelMessageReference(value) {
    const text = normalizeOptionalText(value);
    const match = text?.match(CHANNEL_MESSAGE_REFERENCE_PATTERN);

    if (!match) {
        return null;
    }

    return {
        channelId: match[1],
        messageId: match[2]
    };
}

function extractMessageImageUrl(message) {
    if (!message) {
        return null;
    }

    const attachments = Array.from(message.attachments?.values?.() || []);
    const imageAttachment = attachments.find(attachment => {
        const contentType = normalizeOptionalText(attachment?.contentType)?.toLowerCase();

        if (contentType?.startsWith('image/')) {
            return true;
        }

        const attachmentUrl = normalizeOptionalText(attachment?.url);
        return isHttpUrl(attachmentUrl);
    });

    if (imageAttachment?.url) {
        return normalizeOptionalText(imageAttachment.url);
    }

    for (const embed of message.embeds || []) {
        const imageUrl = normalizeOptionalText(embed?.image?.url);
        if (imageUrl) {
            return imageUrl;
        }

        const thumbnailUrl = normalizeOptionalText(embed?.thumbnail?.url);
        if (thumbnailUrl) {
            return thumbnailUrl;
        }
    }

    const content = normalizeOptionalText(message.content);
    if (content) {
        const urlMatch = content.match(/https?:\/\/\S+/i);
        if (urlMatch) {
            return urlMatch[0].replace(/[)>.,\]]+$/g, '');
        }
    }

    return null;
}

async function fetchReferencedMessageImageUrl(client, channelId, messageId) {
    if (!client?.channels?.fetch) {
        throw createImageInputError(
            'IMAGE_CLIENT_UNAVAILABLE',
            'The Discord client is not ready to fetch channel messages.'
        );
    }

    let channel;
    try {
        channel = await client.channels.fetch(channelId);
    } catch (error) {
        throw createImageInputError(
            'IMAGE_CHANNEL_NOT_FOUND',
            'The selected channel could not be fetched.',
            error
        );
    }

    if (!channel?.messages?.fetch) {
        throw createImageInputError(
            'IMAGE_CHANNEL_NOT_TEXT_BASED',
            'The selected channel does not support message lookup.'
        );
    }

    let message;
    try {
        message = await channel.messages.fetch(messageId);
    } catch (error) {
        throw createImageInputError(
            'IMAGE_MESSAGE_NOT_FOUND',
            'The selected message could not be fetched.',
            error
        );
    }

    const imageUrl = extractMessageImageUrl(message);
    if (!imageUrl) {
        throw createImageInputError(
            'IMAGE_MESSAGE_HAS_NO_IMAGE',
            'The selected message does not contain an image.'
        );
    }

    return imageUrl;
}

async function resolveActivityImageInput(client, imageValue) {
    const text = normalizeOptionalText(imageValue);

    if (!text) {
        return null;
    }

    if (isHttpUrl(text) || isLegacyStableImageReference(text)) {
        // HTTP URL은 그대로 resolved URL로 반환 (source_url도 동일하게 저장)
        return text;
    }

    const reference = parseChannelMessageReference(text);
    if (reference) {
        // 채널 메시지 참조일 경우, resolved URL 대신 채널+메시지 ID를 반환
        // presence 설정 시 매번 재조회해야 하므로 source URL로 저장
        // 이미지는 fetchReferencedMessageImageUrl로 실시간 조회가 필요하므로
        // rpcimage.js에서 별도로 호출
        return text;
    }

    throw createImageInputError(
        'IMAGE_INPUT_INVALID',
        'Image values must be a direct URL or a channel id plus message id.'
    );
}

/**
 * 채널 메시지 참조가 설정된 이미지의 실제 URL을 실시간으로 재조회합니다.
 * presence 설정 시마다 호출되어 만료된 attachment URL을 갱신합니다.
 */
async function resolveActivityImageSourceUrl(client, sourceUrl) {
    const text = normalizeOptionalText(sourceUrl);

    if (!text) {
        return null;
    }

    // HTTP URL은 그대로 반환
    if (isHttpUrl(text) || isLegacyStableImageReference(text)) {
        return text;
    }

    // 채널 메시지 참조는 실시간으로 URL 재조회
    const reference = parseChannelMessageReference(text);
    if (reference) {
        return fetchReferencedMessageImageUrl(client, reference.channelId, reference.messageId);
    }

    // 유효하지 않은 형식
    return null;
}

function formatActivityImageError(error, text) {
    switch (error?.code) {
        case 'IMAGE_INPUT_INVALID':
            return text.invalidImageUrl;
        case 'IMAGE_CLIENT_UNAVAILABLE':
            return text.imageResolutionUnavailable;
        case 'IMAGE_CHANNEL_NOT_FOUND':
        case 'IMAGE_CHANNEL_NOT_TEXT_BASED':
        case 'IMAGE_MESSAGE_NOT_FOUND':
        case 'IMAGE_MESSAGE_HAS_NO_IMAGE':
            return text.imageResolveFailed;
        default:
            return text.saveFailed;
    }
}

module.exports = {
    extractMessageImageUrl,
    fetchReferencedMessageImageUrl,
    formatActivityImageError,
    isChannelMessageReference,
    isHttpUrl,
    isLegacyStableImageReference,
    parseChannelMessageReference,
    resolveActivityImageInput,
    resolveActivityImageSourceUrl
};
