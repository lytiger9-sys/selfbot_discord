const { RichPresence } = require('discord.js-selfbot-v13');
const { normalizeOptionalText } = require('./activitySettings');

const STABLE_IMAGE_PREFIXES = ['mp:', 'external/', 'youtube:', 'spotify:', 'twitch:'];
const STABLE_IMAGE_ID_PATTERN = /^[0-9]{17,19}$/;
const HTTP_PROTOCOLS = new Set(['http:', 'https:']);

const DEFAULT_APPLICATION_ID = normalizeOptionalText(process.env.CLIENT_ID);

function createImageResolutionError(code, message, cause) {
    const error = new Error(message);
    error.code = code;

    if (cause) {
        error.cause = cause;
    }

    return error;
}

function isStableRichPresenceImageReference(value) {
    const text = normalizeOptionalText(value);

    if (!text) {
        return false;
    }

    if (STABLE_IMAGE_ID_PATTERN.test(text)) {
        return true;
    }

    return STABLE_IMAGE_PREFIXES.some(prefix => text.startsWith(prefix));
}

function isHttpImageUrl(value) {
    const text = normalizeOptionalText(value);

    if (!text) {
        return false;
    }

    try {
        const url = new URL(text);
        return HTTP_PROTOCOLS.has(url.protocol);
    } catch (error) {
        return false;
    }
}

function resolveApplicationId(client, applicationId = DEFAULT_APPLICATION_ID) {
    const candidate = normalizeOptionalText(applicationId)
        || normalizeOptionalText(client?.application?.id)
        || normalizeOptionalText(client?.applicationId);

    if (!candidate || !STABLE_IMAGE_ID_PATTERN.test(candidate)) {
        throw createImageResolutionError(
            'IMAGE_APPLICATION_ID_MISSING',
            'A valid application id is required to resolve rich presence images.'
        );
    }

    return candidate;
}

async function resolveRichPresenceImage(client, imageValue, applicationId = DEFAULT_APPLICATION_ID) {
    const value = normalizeOptionalText(imageValue);

    if (!value) {
        return null;
    }

    if (isStableRichPresenceImageReference(value)) {
        return value;
    }

    if (!isHttpImageUrl(value)) {
        throw createImageResolutionError(
            'IMAGE_INVALID',
            'Image values must be an http(s) URL or a stable rich presence asset reference.'
        );
    }

    if (!client?.token || !client.api) {
        throw createImageResolutionError(
            'IMAGE_CLIENT_UNAVAILABLE',
            'The Discord client is not ready to resolve rich presence images.'
        );
    }

    const resolvedApplicationId = resolveApplicationId(client, applicationId);

    try {
        const [asset] = await RichPresence.getExternal(client, resolvedApplicationId, value);
        const resolvedPath = asset?.external_asset_path;

        if (!resolvedPath) {
            throw createImageResolutionError(
                'IMAGE_RESOLUTION_FAILED',
                'Discord did not return a stable image asset path.'
            );
        }

        return resolvedPath;
    } catch (error) {
        if (error?.code && String(error.code).startsWith('IMAGE_')) {
            throw error;
        }

        throw createImageResolutionError(
            'IMAGE_RESOLUTION_FAILED',
            error?.message || 'Failed to resolve rich presence image.',
            error
        );
    }
}

async function prepareRichPresenceImage(client, imageValue, applicationId = DEFAULT_APPLICATION_ID) {
    return resolveRichPresenceImage(client, imageValue, applicationId);
}

function formatRichPresenceImageError(error, text) {
    switch (error?.code) {
        case 'IMAGE_INVALID':
            return text.invalidImageUrl;
        case 'IMAGE_CLIENT_UNAVAILABLE':
        case 'IMAGE_APPLICATION_ID_MISSING':
            return text.imageResolutionUnavailable;
        case 'IMAGE_RESOLUTION_FAILED':
            return text.imageResolveFailed;
        default:
            return text.saveFailed;
    }
}

module.exports = {
    DEFAULT_APPLICATION_ID,
    formatRichPresenceImageError,
    isStableRichPresenceImageReference,
    prepareRichPresenceImage,
    resolveApplicationId,
    resolveRichPresenceImage
};
