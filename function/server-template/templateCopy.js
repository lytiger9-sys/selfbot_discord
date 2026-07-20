const pool = require('../../db');
const { MessageMentions: { USERS_PATTERN } } = require('discord.js');
const { extractTemplateFromGuild } = require('../../utils/templateUtils');
const { sendTemporaryMessage } = require('../../utils/commandUtils');

function normalizeGuildId(rawValue) {
    const value = String(rawValue || '').trim();
    if (!value) return '';

    return value.replace(/[<@#!>]/g, '');
}

module.exports = {
    name: '!템플릿 복사',
    description: '`!템플릿 복사` : 현재 서버의 구조를 템플릿으로 저장합니다.\n`!템플릿 복사 [서버ID]` : 인자로 준 서버 ID의 구조를 템플릿으로 저장합니다. 단, 본인이 해당 서버의 멤버여야 합니다.',
    async execute(message, args) {
        if (!message.guild) {
            return sendTemporaryMessage(message.channel, '❌ 서버 안에서만 사용할 수 있는 명령어입니다.', 3000);
        }

        let targetGuild = message.guild;
        const targetId = normalizeGuildId(args[0]);

        if (targetId) {
            if (/^\d{17,20}$/.test(targetId) === false) {
                return sendTemporaryMessage(message.channel, '❌ 올바른 서버 ID 형식이 아닙니다.', 3000);
            }

            const cached = message.client.guilds.cache.get(targetId);
            if (cached) {
                targetGuild = cached;
            } else {
                try {
                    targetGuild = await message.client.guilds.fetch(targetId);
                } catch (error) {
                    return sendTemporaryMessage(message.channel, '❌ 해당 서버를 찾을 수 없거나, 본인이 멤버가 아닙니다 (셀프봇은 본인이 멤버인 서버만 조회 가능).', 3000);
                }
            }

            if (!targetGuild.channels || typeof targetGuild.channels.fetch !== 'function') {
                return sendTemporaryMessage(message.channel, '❌ 해당 서버의 채널 정보를 가져올 수 없습니다.', 3000);
            }

            try { await targetGuild.members.fetchMe().catch(() => null); } catch (error) { /* noop */ }
            try { await targetGuild.channels.fetch(); } catch (error) {
                return sendTemporaryMessage(message.channel, '❌ 서버 채널 정보를 동기화하는 데 실패했습니다.', 3000);
            }
        }

        const template = extractTemplateFromGuild(targetGuild);

        await pool.execute(
            `INSERT INTO guild_templates (owner_id, source_guild_id, source_guild_name, template_data)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
             source_guild_id = VALUES(source_guild_id),
             source_guild_name = VALUES(source_guild_name),
             template_data = VALUES(template_data)`,
            [
                message.author.id,
                template.sourceGuildId,
                template.sourceGuildName,
                JSON.stringify(template)
            ]
        );

        const sourceLabel = targetId ? `지정한 서버(${targetGuild.name})` : `현재 서버(${targetGuild.name})`;
        await sendTemporaryMessage(
            message.channel,
            `✅ ${sourceLabel}의 구조를 템플릿으로 저장했습니다.`,
            3000
        );
    }
};
