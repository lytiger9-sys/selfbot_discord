const { buildTextCard, splitDiscordMessage } = require('../../utils/premiumText');
const { sendMessage } = require('../../utils/commandUtils');
const {
    buildAllDetailedSections
} = require('../../utils/helpCatalog');

module.exports = {
    name: '!help',
    description: '현재 이 계정에서 사용할 수 있는 모든 명령어를 분야별 상세 목록으로 보여줍니다. 요약은 `!도움말 분야`로 확인할 수 있습니다.',
    async execute(message) {
        const commands = [...message.client.commands.values()];
        const sections = buildAllDetailedSections(commands, message.author.id);

        const helpText = buildTextCard({
            accent: 'HELP',
            title: '전체 명령어 상세 목록',
            subtitle: '분야별 요약은 `!도움말 분야`로 확인할 수 있습니다.',
            sections,
            footer: '분야별로 더 좁혀 보려면 `!도움말 실제 분야명`'
        });

        for (const chunk of splitDiscordMessage(helpText)) {
            await sendMessage(message.channel, chunk);
        }
    }
};
