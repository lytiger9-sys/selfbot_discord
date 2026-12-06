const { RichPresence } = require('discord.js-selfbot-v13');
const pool = require('../db');
const {
    resolveActivityImageSourceUrl,
    isChannelMessageReference
} = require('./activityImageResolver');

const {
    normalizeButtonPair,
    normalizeOptionalInteger,
    normalizeOptionalText
} = require('./activitySettings');

const DEFAULT_APPLICATION_ID = /^[0-9]{17,19}$/.test(String(process.env.CLIENT_ID || '').trim())
    ? String(process.env.CLIENT_ID).trim()
    : null;
const clientStates = new Map();
const clientStateAppliedAt = new Map();
const syncIntervals = new WeakMap();
const PRESENCE_REFRESH_WINDOW_MS = 2 * 60 * 1000;

function normalizeStoredButtons(...candidates) {
    const buttons = [];

    for (const candidate of candidates) {
        if (!candidate) {
            continue;
        }

        try {
            const button = normalizeButtonPair(candidate.label, candidate.url);
            if (button) {
                buttons.push(button);
            }
        } catch (error) {
            continue;
        }
    }

    return buttons.slice(0, 2);
}

function detectStreamingPlatformLabel(url) {
    const normalizedUrl = normalizeOptionalText(url);

    if (!normalizedUrl) {
        return 'Streaming';
    }

    try {
        const host = new URL(normalizedUrl).hostname.toLowerCase();

        if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
            return 'YouTube';
        }

        if (['twitch.tv', 'www.twitch.tv', 'm.twitch.tv'].includes(host)) {
            return 'Twitch';
        }
    } catch (error) {
        // Ignore invalid URL payloads here. Validation happens earlier.
    }

    return 'Streaming';
}

function normalizeProfileSettings(row = {}) {
    return {
        streaming: {
            title: normalizeOptionalText(row.streaming_text),
            details: normalizeOptionalText(row.streaming_details),
            url: normalizeOptionalText(row.streaming_url),
            elapsedSeconds: normalizeOptionalInteger(row.streaming_elapsed_seconds),
            startedAt: row.streaming_started_at ? new Date(row.streaming_started_at) : null,
            largeImageUrl: normalizeOptionalText(row.streaming_large_image_url),
            smallImageUrl: normalizeOptionalText(row.streaming_small_image_url),
            buttons: normalizeStoredButtons(
                { label: row.streaming_button_label, url: row.streaming_button_url },
                { label: row.streaming_button_label_2, url: row.streaming_button_url_2 }
            )
        },
        rpc: {
            title: normalizeOptionalText(row.rpc_text_1 || row.rpc_text),
            details: normalizeOptionalText(row.rpc_details_1),
            elapsedSeconds: normalizeOptionalInteger(row.rpc_elapsed_seconds_1),
            startedAt: row.rpc_started_at_1 ? new Date(row.rpc_started_at_1) : null,
            largeImageUrl: normalizeOptionalText(row.rpc_large_image_url),
            smallImageUrl: normalizeOptionalText(row.rpc_small_image_url),
            buttons: normalizeStoredButtons(
                { label: row.rpc_button_label_1, url: row.rpc_button_url_1 },
                { label: row.rpc_button_label_2, url: row.rpc_button_url_2 }
            )
        }
    };
}

function buildStreamingDescriptor(settings, index) {
    return {
        activityId: 'vc-streaming',
        type: 'STREAMING',
        index,
        name: detectStreamingPlatformLabel(settings.url),
        details: settings.title,
        state: settings.details,
        url: settings.url,
        elapsedSeconds: settings.elapsedSeconds,
        largeImageUrl: settings.largeImageUrl,
        smallImageUrl: settings.smallImageUrl,
        buttons: settings.buttons
    };
}

function buildRpcDescriptor(settings, index) {
    return {
        activityId: 'vc-rpc',
        type: 'PLAYING',
        index,
        name: settings.title,
        details: settings.details,
        state: null,
        elapsedSeconds: settings.elapsedSeconds,
        largeImageUrl: settings.largeImageUrl,
        smallImageUrl: settings.smallImageUrl,
        buttons: settings.buttons,
        url: null
    };
}

function applyActivityAssets(activity, activitySettings) {
    try {
        if (activitySettings.largeImageUrl) {
            activity.setAssetsLargeImage(activitySettings.largeImageUrl);
        }
    } catch (error) {
        // A malformed asset must not leave a partially valid assets object behind.
        if (activity.assets) delete activity.assets.largeImage;
        console.warn('[ProfileSync] large image ignored:', error.message);
    }

    try {
        if (activitySettings.smallImageUrl) {
            activity.setAssetsSmallImage(activitySettings.smallImageUrl);
        }
    } catch (error) {
        if (activity.assets) delete activity.assets.smallImage;
        console.warn('[ProfileSync] small image ignored:', error.message);
    }
}

function applyActivityButtons(activity, buttons) {
    if (!Array.isArray(buttons) || buttons.length === 0) {
        return;
    }

    try {
        activity.setButtons(...buttons);
        // discord.js-selfbot-v13의 setButtons()는 레거시 형식인
        // buttons: string[] + metadata.button_urls를 생성한다.
        // 현재 Discord Gateway 송신 형식은 buttons: [{ label, url }]이다.
        activity.buttons = buttons.map(button => ({
            label: button.name,
            url: button.url
        }));
        delete activity.metadata;
    } catch (error) {
        // Remove every partially created button field; Discord rejects malformed metadata.
        delete activity.buttons;
        delete activity.metadata;
        console.warn('[ProfileSync] buttons ignored:', error.message);
    }
}

function applyElapsedTimestamp(activity, descriptor) {
    // startedAt이 있으면 그대로 사용 (실제 시작 시간이므로 누적 가능)
    if (descriptor.startedAt instanceof Date && !isNaN(descriptor.startedAt)) {
        activity.setStartTimestamp(descriptor.startedAt);
        return;
    }

    // 없으면 기존 방식 (elapsedSeconds 기반)
    if (!Number.isInteger(descriptor.elapsedSeconds) || descriptor.elapsedSeconds < 0) {
        return;
    }

    activity.setStartTimestamp(Date.now() - (descriptor.elapsedSeconds * 1000));
}

function assignActivityIdentity(activity, activityId, index) {
    activity.createdTimestamp = Date.now() + index;
    // id와 session_id는 수신 이벤트에서 사용하는 내부 필드이며,
    // 공식 Update Presence 송신 Activity에는 포함하지 않는다.
    activity.sessionId = null;
}

function createActivity(client, descriptor) {
    const activity = new RichPresence(client)
        .setName(descriptor.name)
        .setType(descriptor.type);

    assignActivityIdentity(activity, descriptor.activityId, descriptor.index);

    if (DEFAULT_APPLICATION_ID) {
        activity.setApplicationId(DEFAULT_APPLICATION_ID);
    }

    if (descriptor.url) {
        activity.setURL(descriptor.url);
    }

    if (descriptor.details) {
        activity.setDetails(descriptor.details);
    }

    if (descriptor.state) {
        activity.setState(descriptor.state);
    }

    applyElapsedTimestamp(activity, descriptor);
    applyActivityAssets(activity, descriptor);
    applyActivityButtons(activity, descriptor.buttons);

    return activity;
}

async function resolveImageUrls(client, settings) {
    const resolveOne = async (value, label) => {
        if (!value) return null;

        try {
            return await resolveActivityImageSourceUrl(client, value);
        } catch (error) {
            console.warn(`[ProfileSync] ${label} image could not be resolved:`, error.message);
            return null;
        }
    };

    const [largeImage, smallImage] = await Promise.all([
        resolveOne(settings.largeImageUrl, 'large'),
        resolveOne(settings.smallImageUrl, 'small')
    ]);
    return { largeImage, smallImage };
}

async function buildActivities(client, settings) {
    const descriptors = [];

    if (settings.streaming.title && settings.streaming.url) {
        // 스트리밍 이미지 URL 실시간 조회
        const { largeImage, smallImage } = await resolveImageUrls(client, settings.streaming);
        descriptors.push({
            ...buildStreamingDescriptor(settings.streaming, descriptors.length),
            startedAt: settings.streaming.startedAt,
            largeImageUrl: largeImage,
            smallImageUrl: smallImage
        });
    }

    if (settings.rpc.title) {
        // RPC 이미지 URL 실시간 조회
        const { largeImage, smallImage } = await resolveImageUrls(client, settings.rpc);
        descriptors.push({
            ...buildRpcDescriptor(settings.rpc, descriptors.length),
            startedAt: settings.rpc.startedAt,
            largeImageUrl: largeImage,
            smallImageUrl: smallImage
        });
    }

    return Promise.all(descriptors.map(descriptor => createActivityAsync(client, descriptor)));
}

function createActivityAsync(client, descriptor) {
    const activity = new RichPresence(client)
        .setName(descriptor.name)
        .setType(descriptor.type);

    assignActivityIdentity(activity, descriptor.activityId, descriptor.index);

    if (DEFAULT_APPLICATION_ID) {
        activity.setApplicationId(DEFAULT_APPLICATION_ID);
    }

    if (descriptor.url) {
        activity.setURL(descriptor.url);
    }

    if (descriptor.details) {
        activity.setDetails(descriptor.details);
    }

    if (descriptor.state) {
        activity.setState(descriptor.state);
    }

    applyElapsedTimestamp(activity, descriptor);
    applyActivityAssets(activity, descriptor);
    applyActivityButtons(activity, descriptor.buttons);

    return activity;
}

function buildSettingsSignature(settings) {
    return JSON.stringify({
        presenceVersion: 13,
        applicationId: DEFAULT_APPLICATION_ID,
        settings
    });
}

function serializeOfficialActivity(activity) {
    const source = activity.toJSON();
    const payload = {
        name: source.name,
        type: source.type,
        created_at: source.created_at,
        timestamps: source.timestamps,
        application_id: source.application_id,
        details: source.details,
        state: source.state,
        url: source.url,
        assets: source.assets,
        secrets: source.secrets,
        instance: source.instance,
        flags: source.flags,
        buttons: Array.isArray(activity.buttons)
            ? activity.buttons.map(button => ({
                label: button.label || button.name,
                url: button.url
            }))
            : []
    };

    return Object.fromEntries(
        Object.entries(payload).filter(([, value]) => {
            if (value === null || value === undefined) return false;
            if (Array.isArray(value) && value.length === 0) return false;
            return true;
        })
    );
}

function sendOfficialPresence(client, activities) {
    if (!client.ws?.broadcast) {
        throw new Error('Discord websocket is not available.');
    }

    const presence = client.presence;
    client.ws.broadcast({
        op: 3,
        d: {
            since: null,
            activities: activities.map(serializeOfficialActivity),
            status: presence?.status || 'online',
            afk: Boolean(presence?.afk)
        }
    });
}

async function applyStoredProfileSettings(client, { force = false } = {}) {
    if (!client.user?.id) return;

    const [rows] = await pool.execute(
        `SELECT
            streaming_text,
            streaming_details,
            streaming_url,
            streaming_elapsed_seconds,
            streaming_started_at,
            streaming_button_label,
            streaming_button_url,
            streaming_button_label_2,
            streaming_button_url_2,
            streaming_large_image_url,
            streaming_small_image_url,
            rpc_text,
            rpc_text_1,
            rpc_details_1,
            rpc_elapsed_seconds_1,
            rpc_started_at_1,
            rpc_button_label_1,
            rpc_button_url_1,
            rpc_button_label_2,
            rpc_button_url_2,
            rpc_large_image_url,
            rpc_small_image_url
         FROM user_settings
         WHERE user_id = ?`,
        [client.user.id]
    );

    const settings = normalizeProfileSettings(rows[0] || {});
    const signature = buildSettingsSignature(settings);
    const lastAppliedAt = clientStateAppliedAt.get(client.user.id) || 0;
    const recentlyApplied = (Date.now() - lastAppliedAt) < PRESENCE_REFRESH_WINDOW_MS;

    if (!force && recentlyApplied && clientStates.get(client.user.id) === signature) {
        return;
    }

    const activities = await buildActivities(client, settings);

    if (!activities.length) {
        sendOfficialPresence(client, []);
        clientStates.set(client.user.id, signature);
        clientStateAppliedAt.set(client.user.id, Date.now());
        return;
    }

    sendOfficialPresence(client, activities);
    clientStates.set(client.user.id, signature);
    clientStateAppliedAt.set(client.user.id, Date.now());
}

function startProfileSync(client) {
    if (syncIntervals.has(client)) {
        return syncIntervals.get(client);
    }

    const sync = () => applyStoredProfileSettings(client).catch(error => {
        console.error(`[ProfileSync] ${client.user?.id || 'unknown'} RPC/Presence 적용 실패:`, error);
    });

    const intervalId = setInterval(sync, 30 * 1000);
    syncIntervals.set(client, intervalId);
    sync();

    return intervalId;
}

function stopProfileSync(client) {
    const intervalId = syncIntervals.get(client);
    if (intervalId) {
        clearInterval(intervalId);
        syncIntervals.delete(client);
    }

    if (client.user?.id) {
        clientStates.delete(client.user.id);
        clientStateAppliedAt.delete(client.user.id);
    }
}

module.exports = {
    applyStoredProfileSettings,
    startProfileSync,
    stopProfileSync
};
