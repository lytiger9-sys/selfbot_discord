const { sendTemporaryMessage } = require('../../utils/commandUtils');
const { cloneCategoryWithChildren } = require('../../utils/categoryCopyUtils');

function normalizeCategoryId(rawValue) {
    const value = String(rawValue || '').trim();
    if (!value) {
        return '';
    }

    return value.replace(/[<#>]/g, '');
}

module.exports = {
    name: '!카테고리 복제',
    description: '!카테고리 복제 [카테고리ID] : 해당 카테고리의 권한과 순서를 그대로 복제해서 바로 아래에 새 카테고리를 만듭니다.',
    async execute(message, args) {
        if (!message.guild) {
            return sendTemporaryMessage(message.channel, '이 명령어는 서버 안에서만 사용할 수 있습니다.', 3000);
        }

        const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
        if (!member?.permissions?.has('MANAGE_CHANNELS') && !member?.permissions?.has('ADMINISTRATOR')) {
            return sendTemporaryMessage(message.channel, '현재 서버에서 채널을 관리할 권한이 없습니다.', 3000);
        }

        const categoryId = normalizeCategoryId(args[0]);
        if (!categoryId) {
            return sendTemporaryMessage(message.channel, '사용법: `!카테고리 복제 [카테고리ID]`', 3000);
        }

        const category = await message.guild.channels.fetch(categoryId).catch(() => null);
        if (!category || category.type !== 'GUILD_CATEGORY') {
            return sendTemporaryMessage(message.channel, '해당 ID는 카테고리가 아닙니다.', 3000);
        }

        try {
            const result = await cloneCategoryWithChildren(category);
            if (!result || !result.category) {
                return sendTemporaryMessage(message.channel, '카테고리를 복제하지 못했습니다.', 3000);
            }

            const childLines = Array.isArray(result.children) ? result.children : [];
            const childSummary = childLines.length
                ? `하위 채널 ${childLines.length}개도 함께 복제했습니다.`
                : '하위 채널이 없어 카테고리만 복제했습니다.';

            await sendTemporaryMessage(
                message.channel,
                `✅ 카테고리 \`${category.name}\`을(를) 복제했습니다.\n${childSummary}`,
                3000
            );
        } catch (error) {
            console.error('[CategoryCopy]', error);
            await sendTemporaryMessage(
                message.channel,
                '카테고리 복제 중 오류가 발생했습니다.',
                3000
            );
        }
    }
};
