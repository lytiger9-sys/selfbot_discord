const { sendMessage, sendTemporaryMessage } = require('../../utils/commandUtils');
const { buildGuildInfoPayload, buildUserInfoPayload } = require('../../utils/infoPayload');

function normalizeTargetId(rawValue) {
    const value = String(rawValue || '').trim();
    if (!value) {
        return '';
    }

    const stripped = value.replace(/[<@#!>]/g, '');
    return stripped || value;
}

module.exports = {
    name: '!정보',
    description: '!정보 [유저 ID | 서버 ID] : 유저 ID면 계정 정보를, 서버 ID면 서버 정보와 아이콘/배너 이미지를 첨부해 보여줍니다.',
    async execute(message, args) {
        const targetId = normalizeTargetId(args[0]) || message.author.id;

        try {
            const user = await message.client.users.fetch(targetId).catch(() => null);
            if (user) {
                const member = message.guild
                    ? await message.guild.members.fetch(targetId).catch(() => message.guild.members.cache.get(targetId) || null)
                    : null;

                await sendMessage(
                    message.channel,
                    buildUserInfoPayload({
                        user,
                        member,
                        isSelf: user.id === message.author.id
                    })
                );
                return;
            }

            const guild = await message.client.guilds.fetch(targetId).catch(() => null);
            if (guild) {
                await sendMessage(
                    message.channel,
                    buildGuildInfoPayload({ guild })
                );
                return;
            }

            await sendTemporaryMessage(
                message.channel,
                '해당 ID의 유저 또는 서버 정보를 찾지 못했습니다.',
                2500
            );
        } catch (error) {
            await sendTemporaryMessage(
                message.channel,
                '정보를 불러오는 도중 오류가 발생했습니다.',
                2500
            );
        }
    }
};
