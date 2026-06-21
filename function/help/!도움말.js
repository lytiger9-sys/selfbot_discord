const { buildTextCard, splitDiscordMessage } = require('../../utils/premiumText');
const { sendMessage, sendTemporaryMessage } = require('../../utils/commandUtils');
const {
    buildAllDetailedSections,
    buildSummarySections,
    buildDetailedSectionsForGroup,
    getHelpTopicLabel,
    resolveHelpTopic
} = require('../../utils/helpCatalog');

function getCommandsCollection(message) {
    return [...message.client.commands.values()];
}

module.exports = {
    name: '!도움말',
    description: '아무 인자 없이 쓰면 전체 명령어를 보여주고, `분야`는 분야 요약, 실제 분야명은 상세 명령어를 보여줍니다.',
    async execute(message, args, rawArgs) {
        const topicInput = String(rawArgs || '').trim();
        const commands = getCommandsCollection(message);

        if (!topicInput) {
            const detailedText = buildTextCard({
                accent: 'HELP',
                title: '전체 명령어 상세 목록',
                subtitle: '분야별 요약은 `!도움말 분야`로 확인할 수 있습니다.',
                sections: buildAllDetailedSections(commands, message.author.id),
                footer: '짧은 요약은 `!도움말 분야`'
            });

            for (const chunk of splitDiscordMessage(detailedText)) {
                await sendMessage(message.channel, chunk);
            }
            return;
        }

        if (String(topicInput).trim() === '분야') {
            const summaryText = buildTextCard({
                accent: 'HELP',
                title: '명령어 분야',
                subtitle: '실제 분야명을 적으면 해당 분야의 상세 명령어를 볼 수 있습니다.',
                sections: buildSummarySections(commands, message.author.id),
                footer: '전체 상세 목록은 `!도움말`'
            });

            for (const chunk of splitDiscordMessage(summaryText)) {
                await sendMessage(message.channel, chunk);
            }
            return;
        }

        const topicKey = resolveHelpTopic(topicInput);
        if (!topicKey) {
            await sendTemporaryMessage(
                message.channel,
                '해당 분야를 찾지 못했습니다. `!도움말 분야`로 분야 목록을 다시 확인해 주세요.',
                2500
            );
            return;
        }

        if (topicKey === 'all') {
            const detailedText = buildTextCard({
                accent: 'HELP',
                title: '전체 명령어 상세',
                subtitle: '분야별로 모두 펼쳐서 보여줍니다. 개별 분야는 `!도움말 실제 분야명`으로 확인할 수 있습니다.',
                sections: buildAllDetailedSections(commands, message.author.id),
                footer: '짧은 요약은 `!도움말 분야`'
            });

            for (const chunk of splitDiscordMessage(detailedText)) {
                await sendMessage(message.channel, chunk);
            }
            return;
        }

        const detailSections = buildDetailedSectionsForGroup(commands, message.author.id, topicKey);
        const detailText = buildTextCard({
            accent: 'HELP',
            title: `${getHelpTopicLabel(topicKey)} 상세`,
            subtitle: `${getHelpTopicLabel(topicKey)} 분야의 명령어 설명입니다.`,
            sections: detailSections,
            footer: '전체 상세 목록은 `!help`'
        });

        for (const chunk of splitDiscordMessage(detailText)) {
            await sendMessage(message.channel, chunk);
        }
    }
};
