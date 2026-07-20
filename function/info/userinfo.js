const { sendMessage, sendTemporaryMessage } = require('../../utils/commandUtils');
const { buildGuildInfoPayload, buildUserInfoPayload } = require('../../utils/infoPayload');

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function normalizeTargetId(rawValue) {
    const value = String(rawValue || '').trim();
    if (!value) {
        return '';
    }

    const stripped = value.replace(/[<@#!>]/g, '');
    return stripped || value;
}

function isValidSnowflake(value) {
    return /^\d{17,20}$/.test(value);
}

// REST API로 유저 정보 직접 조회 (셀프봇 라이브러리보다 안정적)
async function fetchUserViaRest(client, userId) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        try {
            const response = await client.api.get(`/users/${userId}`);
            return response;
        } catch (error) {
            // Rate Limit 체크
            if (error.status === 429) {
                const retryAfter = parseInt(error.headers?.['retry-after'] || '5', 10);
                console.log(`[UserInfo] Rate limited, waiting ${retryAfter}s...`);
                await sleep((retryAfter * 1000) + 500);
                continue;
            }

            // 404는 존재하지 않는 유저
            if (error.status === 404) {
                return null;
            }

            // 기타 에러 - 재시도
            if (attempt < MAX_RETRIES - 1) {
                await sleep(RETRY_DELAY_MS * (attempt + 1));
                continue;
            }

            return null;
        }
    }
    return null;
}

// REST API로 서버 정보 직접 조회
async function fetchGuildViaRest(client, guildId) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        try {
            const response = await client.api.get(`/guilds/${guildId}`);
            return { data: response };
        } catch (error) {
            if (error.status === 429) {
                const retryAfter = parseInt(error.headers?.['retry-after'] || '5', 10);
                await sleep((retryAfter * 1000) + 500);
                continue;
            }

            // 403은 서버 접근 권한 없음, 404는 존재하지 않음
            if (error.status === 403 || error.status === 404) {
                return { error: error.status };
            }

            if (attempt < MAX_RETRIES - 1) {
                await sleep(RETRY_DELAY_MS * (attempt + 1));
                continue;
            }

            return null;
        }
    }
    return null;
}

module.exports = {
    name: '!정보',
    description: '!정보 [유저 ID | 서버 ID] : 유저 ID로 유저 정보를, 서버 ID로 서버 정보를 보여줍니다. 별도 인자 없으면 본인의 정보를 보여줍니다.',
    async execute(message, args) {
        const targetId = normalizeTargetId(args[0]) || message.author.id;

        if (!isValidSnowflake(targetId)) {
            return sendTemporaryMessage(
                message.channel,
                '올바른 ID를 입력해 주세요.',
                2500
            );
        }

        // 1순위: 유저 조회 시도
        try {
            // 먼저 캐시 확인
            let user = message.client.users.cache.get(targetId);

            if (!user) {
                // REST API로 직접 조회 (재시도 로직 포함)
                const restUser = await fetchUserViaRest(message.client, targetId);
                if (restUser) {
                    // User 객체를 캐시에 추가
                    user = message.client.users.add(restUser) || message.client.users.cache.get(targetId);
                }
            }

            if (user) {
                // 길드 멤버 정보 조회
                let member = null;
                if (message.guild) {
                    member = message.guild.members.cache.get(targetId);
                    if (!member) {
                        try {
                            member = await message.guild.members.fetch(targetId);
                        } catch (e) {
                            // 멤버 정보 없으면 무시
                        }
                    }
                }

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

            // 2순위: 서버 조회 시도
            // 먼저 캐시 확인
            let guild = message.client.guilds.cache.get(targetId);

            if (!guild) {
                // REST API로 직접 조회
                const restGuild = await fetchGuildViaRest(message.client, targetId);
                if (restGuild?.data) {
                    await sendMessage(
                        message.channel,
                        buildGuildInfoPayloadRest(restGuild.data)
                    );
                    return;
                }

                // 길드 캐시에서 찾기 (본인이 멤버인 서버)
                try {
                    guild = await message.client.guilds.fetch(targetId);
                } catch (e) {
                    // 못 찾으면 계속
                }
            }

            if (guild) {
                await sendMessage(
                    message.channel,
                    buildGuildInfoPayload({ guild })
                );
                return;
            }

            // 모두 실패
            await sendTemporaryMessage(
                message.channel,
                '해당 ID의 유저 또는 서버를 찾을 수 없습니다.',
                2500
            );

        } catch (error) {
            console.error('[UserInfo] 오류:', error.message);
            await sendTemporaryMessage(
                message.channel,
                '정보를 가져오는 중 오류가 발생했습니다.',
                2500
            );
        }
    }
};

// REST 응답으로 서버 정보 페이로드 생성
function buildGuildInfoPayloadRest(data) {
    const { buildTextCard } = require('../../utils/premiumText');
    const { formatDateTime } = require('../../utils/dateTime');

    const iconHash = data.icon;
    const bannerHash = data.banner;

    let iconUrl = null;
    if (iconHash) {
        const ext = iconHash.startsWith('a_') ? 'gif' : 'png';
        iconUrl = `https://cdn.discordapp.com/icons/${data.id}/${iconHash}.${ext}?size=1024`;
    }

    let bannerUrl = null;
    if (bannerHash) {
        const ext = bannerHash.startsWith('a_') ? 'gif' : 'png';
        bannerUrl = `https://cdn.discordapp.com/banners/${data.id}/${bannerHash}.${ext}?size=1024`;
    }

    const files = [];
    if (iconUrl) {
        files.push({ attachment: iconUrl, name: `guild-${data.id}-icon.png` });
    }
    if (bannerUrl) {
        const ext = bannerHash.startsWith('a_') ? 'gif' : 'png';
        files.push({ attachment: bannerUrl, name: `guild-${data.id}-banner.${ext}` });
    }

    // Snowflake에서 생성일 계산
    let createdAtStr = '알 수 없음';
    try {
        const timestamp = (BigInt(data.id) >> 22n) + 1420070400000n;
        createdAtStr = formatDateTime(new Date(Number(timestamp)));
    } catch (e) {
        // 계산 실패 시 무시
    }

    const content = buildTextCard({
        accent: 'INFO',
        title: `${data.name} 서버 정보`,
        subtitle: '입력한 서버 ID로 조회한 정보입니다.',
        sections: [
            {
                label: 'IDENTITY',
                lines: [
                    `서버 ID: \`${data.id}\``,
                    `오너 ID: \`${data.owner_id || '정보 없음'}\``,
                    `생성일: \`${createdAtStr}\``
                ]
            },
            {
                label: 'STATUS',
                lines: [
                    `멤버 수: \`${data.approximate_member_count?.toLocaleString() || '알 수 없음'}\``,
                    `부스트 수: \`${data.premium_subscription_count || 0}\``,
                    `검증 레벨: \`${data.verification_level || 0}\``,
                    `비공개 채널: \`${data.large ? '예' : '아니오'}\``
                ]
            },
            {
                label: 'VISUALS',
                lines: [
                    `서버 아이콘: ${iconUrl ? '있음' : '없음'}`,
                    `서버 배너: ${bannerUrl ? '있음' : '없음'}`
                ]
            }
        ],
        footer: '서버 아이콘/배너 이미지는 브라우저에서 미리보기를 지원합니다.'
    });

    const payload = { content };
    if (files.length > 0) {
        payload.files = files;
    }

    return payload;
}
