const { buildTextCard } = require('./premiumText');
const { formatDateTime } = require('./dateTime');

const NUMBER_FORMATTER = new Intl.NumberFormat('ko-KR');

function formatCount(value, fallback = '알 수 없음') {
    if (value === null || value === undefined || value === '') {
        return fallback;
    }

    const number = Number(value);
    if (Number.isNaN(number)) {
        return fallback;
    }

    return NUMBER_FORMATTER.format(number);
}

function getImageExtension(urlValue, fallback = 'png') {
    try {
        const pathname = new URL(urlValue).pathname;
        const match = pathname.match(/\.(gif|png|jpe?g|webp)$/i);
        return match ? match[1].toLowerCase() : fallback;
    } catch (error) {
        return fallback;
    }
}

function createFileAttachment(urlValue, baseName, fallbackExtension = 'png') {
    if (!urlValue) {
        return null;
    }

    const extension = getImageExtension(urlValue, fallbackExtension);
    return {
        attachment: urlValue,
        name: `${baseName}.${extension}`
    };
}

function toVerificationLevelLabel(level) {
    const labels = [
        'NONE',
        'LOW',
        'MEDIUM',
        'HIGH',
        'VERY_HIGH'
    ];

    return labels[level] || `LEVEL_${level ?? 0}`;
}

function buildUserInfoPayload({ user, member, isSelf = false }) {
    const avatarUrl = user.displayAvatarURL({ dynamic: true, size: 1024 });
    const files = [];
    const avatarFile = createFileAttachment(avatarUrl, `user-${user.id}-avatar`, 'png');
    if (avatarFile) {
        files.push(avatarFile);
    }

    const content = buildTextCard({
        accent: 'INFO',
        title: `${user.tag} 프로필`,
        subtitle: isSelf
            ? '현재 계정의 기본 정보를 표시합니다.'
            : '입력한 유저 ID의 기본 정보를 표시합니다.',
        sections: [
            {
                label: 'IDENTITY',
                lines: [
                    `사용자 ID: \`${user.id}\``,
                    `계정 유형: \`${user.bot ? 'BOT ACCOUNT' : 'USER ACCOUNT'}\``,
                    member?.displayName ? `서버 닉네임: \`${member.displayName}\`` : null
                ]
            },
            {
                label: 'TIMELINE',
                lines: [
                    `계정 생성일: \`${formatDateTime(user.createdAt)}\``,
                    member?.joinedAt
                        ? `서버 가입일: \`${formatDateTime(member.joinedAt)}\``
                        : '서버 가입일: `해당 서버 정보 없음`'
                ]
            },
            {
                label: 'VISUALS',
                lines: [
                    `프로필 사진: ${avatarUrl ? '첨부됨' : '없음'}`
                ]
            }
        ],
        footer: '프로필 이미지는 첨부 파일로 함께 전송됩니다.'
    });

    const payload = { content };
    if (files.length > 0) {
        payload.files = files;
    }

    return payload;
}

function buildGuildInfoPayload({ guild }) {
    const iconUrl = guild.iconURL({ dynamic: true, size: 1024 });
    const bannerFormat = guild.banner && String(guild.banner).startsWith('a_') ? 'gif' : 'png';
    const bannerUrl = guild.bannerURL({ size: 1024, format: bannerFormat });

    const files = [];
    const iconFile = createFileAttachment(iconUrl, `guild-${guild.id}-icon`, 'png');
    const bannerFile = createFileAttachment(bannerUrl, `guild-${guild.id}-banner`, bannerFormat);

    if (iconFile) {
        files.push(iconFile);
    }

    if (bannerFile) {
        files.push(bannerFile);
    }

    const content = buildTextCard({
        accent: 'INFO',
        title: `${guild.name} 서버 정보`,
        subtitle: '입력한 서버 ID의 기본 정보를 표시합니다.',
        sections: [
            {
                label: 'IDENTITY',
                lines: [
                    `서버 ID: \`${guild.id}\``,
                    `소유자 ID: \`${guild.ownerId || '알 수 없음'}\``,
                    `생성일: \`${formatDateTime(guild.createdAt)}\``
                ]
            },
            {
                label: 'STATUS',
                lines: [
                    `멤버 수: \`${formatCount(guild.memberCount)}\``,
                    `채널 수: \`${formatCount(guild.channels?.cache?.size)}\``,
                    `역할 수: \`${formatCount(guild.roles?.cache?.size)}\``,
                    `부스트 수: \`${formatCount(guild.premiumSubscriptionCount)}\``,
                    `검증 수준: \`${toVerificationLevelLabel(guild.verificationLevel)}\``
                ]
            },
            {
                label: 'VISUALS',
                lines: [
                    `서버 아이콘: ${iconUrl ? '첨부됨' : '없음'}`,
                    `서버 배너: ${bannerUrl ? '첨부됨' : '없음'}`
                ]
            }
        ],
        footer: '서버 아이콘과 배너는 첨부 파일로 함께 전송됩니다.'
    });

    const payload = { content };
    if (files.length > 0) {
        payload.files = files;
    }

    return payload;
}

module.exports = {
    buildGuildInfoPayload,
    buildUserInfoPayload
};
