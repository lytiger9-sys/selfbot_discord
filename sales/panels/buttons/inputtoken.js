// sales/panels/buttons/inputtoken.js
const { MessageActionRow, TextInputComponent } = require('discord.js');
const pool = require('../../../db');
const { encrypt } = require('../../../cryptoUtils');
const { createPanelModal } = require('../../../utils/panelModal');
const { refreshLicensedUserClient } = require('../../../utils/licensedUserManager');

module.exports = {
    customId: 'input_token',
    modalCustomId: 'input_token_modal',
    requiresActiveLicense: true,

    async execute(interaction) {
        const modal = createPanelModal(interaction, {
            customId: 'input_token_modal',
            title: '토큰 입력',
            components: [
                new MessageActionRow().addComponents(
                    new TextInputComponent()
                        .setCustomId('discord_token')
                        .setLabel('디스코드 토큰')
                        .setStyle('PARAGRAPH')
                        .setPlaceholder('입력값은 암호화되어 저장됩니다.')
                        .setRequired(true)
                )
            ]
        });

        await interaction.showModal(modal);
    },

    async handleModalSubmit(interaction) {
        // 1) 먼저 모달 응답을 ack (3초 안에는 무조건 도착해야 함)
        await interaction.deferReply({ ephemeral: true });

        const rawToken = interaction.fields.getTextInputValue('discord_token').trim();
        const encryptedToken = encrypt(rawToken);

        try {
            // 2) DB 저장 (보통 빠름)
            await pool.execute(
                'INSERT INTO user_settings (user_id, token) VALUES (?, ?) ON DUPLICATE KEY UPDATE token = VALUES(token)',
                [interaction.user.id, encryptedToken]
            );
        } catch (error) {
            await interaction.editReply({ content: '토큰 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.' });
            return;
        }

        // 3) 무거운 작업은 ack 이후 백그라운드로
        const userId = interaction.user.id;
        refreshLicensedUserClient(userId)
            .catch(error => {
                console.error(`[inputtoken] refresh failed for ${userId}:`, error.message);
            });

        // 4) 사용자에게는 빠른 메시지만
        await interaction.editReply({
            content: '토큰을 암호화해 저장했습니다. 활성 라이센스가 있으면 유저 클라이언트가 자동으로 연결됩니다.'
        });
    }
};
